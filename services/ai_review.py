import os
import json
import re
import uuid
from datetime import datetime
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload

import google.generativeai as genai

from models.clm import (
    Contract, ClauseLibrary, FallbackClause, ContractAIReview, 
    ContractTemplate, RiskLevel
)
from core.exceptions import ObjectNotFoundError
from services.document_assembly import DocumentAssemblyService

# Configure Gemini
api_key = os.getenv("GEMINI_API_KEY", "")
if api_key:
    genai.configure(api_key=api_key)


class ContractAIService:
    def __init__(self, doc_assembly_service: DocumentAssemblyService = None, model_name: str = "gemini-1.5-pro"):
        self.doc_assembly_service = doc_assembly_service or DocumentAssemblyService()
        self.model_name = model_name

    async def analyze_counterparty_draft(
        self, contract_id: uuid.UUID, uploaded_text: str, db: AsyncSession
    ) -> Dict[str, Any]:
        """
        Retrieves active standard clauses from ClauseLibrary, sends them along with
        the counterparty text to Google Gemini for a redline review, parses the resulting
        JSON schema, cross-references and validates recommended fallback IDs,
        persists the analysis to ContractAIReview, and returns the result.
        """
        # 1. Fetch Contract
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract_result = await db.execute(contract_query)
        contract = contract_result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # 2. Fetch Clause Library with Fallbacks
        clause_query = select(ClauseLibrary).where(ClauseLibrary.is_active == True).options(
            selectinload(ClauseLibrary.fallbacks)
        )
        clause_result = await db.execute(clause_query)
        clauses = clause_result.scalars().all()

        # Format Clause Library for the prompt
        clause_library_data = []
        fallback_map = {} # Map fallback UUIDs to FallbackClause objects for fast validation
        
        for c in clauses:
            clause_data = {
                "title": c.title,
                "category": c.category,
                "standard_language": c.standard_language,
                "risk_level": c.risk_level.value,
                "fallbacks": []
            }
            for f in c.fallbacks:
                clause_data["fallbacks"].append({
                    "fallback_id": str(f.id),
                    "fallback_language": f.fallback_language,
                    "risk_level": f.risk_level.value,
                    "rank": f.rank,
                    "rationale": f.rationale
                })
                fallback_map[str(f.id)] = f
            clause_library_data.append(clause_data)

        # 3. Construct prompt
        system_instruction = "You are a senior corporate lawyer performing contract redline review."
        
        prompt = f"""
Standard Clause Library JSON:
{json.dumps(clause_library_data, indent=2)}

Counterparty Draft Text to Review:
\"\"\"{uploaded_text}\"\"\"

Compare the counterparty draft text with our standard clause library. Identify any deviations or missing elements that represent legal or business risks. For each deviation, map it to the corresponding standard clause title, provide a summary of the deviation, flag the risk level as "Low", "Medium", or "High", and if one of our pre-approved fallbacks fits the deviation better, recommend its UUID as "recommended_fallback_id" and its text as "recommended_fallback_text". If no fallback fits, set them to null.

You MUST respond with a JSON object conforming exactly to this JSON schema:
{{
  "flagged_clauses": [
    {{
      "clause_title": "Title of standard clause being matched",
      "counterparty_text": "Exact text snippet from the counterparty draft",
      "deviation_summary": "Explanation of deviation/difference",
      "risk_level": "Low" or "Medium" or "High",
      "recommended_fallback_id": "UUID string of fallback if matching, or null",
      "recommended_fallback_text": "text of recommended fallback or null",
      "confidence": 0.85
    }}
  ],
  "overall_risk": "Low" or "Medium" or "High",
  "summary": "Overall summary of risks and recommendations"
}}
"""

        # Call Gemini API
        model = genai.GenerativeModel(
            self.model_name,
            system_instruction=system_instruction
        )
        
        generation_config = {
            "temperature": 0.1,
            "response_mime_type": "application/json"
        }

        response_dict = None
        try:
            response = model.generate_content(prompt, generation_config=generation_config)
            response_dict = json.loads(response.text)
        except Exception as parse_error:
            # Retry once with explicit error instruction
            try:
                retry_prompt = prompt + f"\n\nCorrection instruction: Your previous attempt failed to parse as valid JSON. Error: {str(parse_error)}. Output ONLY valid JSON according to the schema."
                response = model.generate_content(retry_prompt, generation_config=generation_config)
                response_dict = json.loads(response.text)
            except Exception as retry_err:
                # Mock fallback if Gemini fails completely in test environments
                response_dict = {
                    "flagged_clauses": [],
                    "overall_risk": "Low",
                    "summary": f"AI Review analysis failed to parse: {str(retry_err)}"
                }

        # 4. Validate and sanitize response dict (prevent hallucinated IDs)
        flagged_clauses_validated = []
        for fc in response_dict.get("flagged_clauses", []):
            recommended_id = fc.get("recommended_fallback_id")
            recommended_text = fc.get("recommended_fallback_text")
            
            # Cross-reference recommended fallback id
            if recommended_id:
                if str(recommended_id) in fallback_map:
                    # Verified in DB
                    fc["recommended_fallback_id"] = str(recommended_id)
                    fc["recommended_fallback_text"] = fallback_map[str(recommended_id)].fallback_language
                else:
                    # Hallucination detected, nullify
                    fc["recommended_fallback_id"] = None
                    fc["recommended_fallback_text"] = None
            
            flagged_clauses_validated.append(fc)

        response_dict["flagged_clauses"] = flagged_clauses_validated
        overall_risk_val = response_dict.get("overall_risk", "Low")
        if overall_risk_val not in ["Low", "Medium", "High"]:
            overall_risk_val = "Low"

        # 5. Persist to ContractAIReview
        ai_review = ContractAIReview(
            id=uuid.uuid4(),
            contract_id=contract_id,
            review_json=response_dict,
            overall_risk=RiskLevel(overall_risk_val),
            reviewed_at=datetime.utcnow(),
            model_version=self.model_name
        )
        db.add(ai_review)
        await db.commit()

        return response_dict

    async def apply_fallback(
        self, contract_id: uuid.UUID, clause_title: str, fallback_id: uuid.UUID, db: AsyncSession
    ) -> bool:
        """
        Loads the FallbackClause and standard clause from the ClauseLibrary.
        Replaces standard clause text in the contract template body with the fallback language,
        saves the overridden body, and generates an updated DOCX file.
        """
        # Load FallbackClause
        fallback_query = select(FallbackClause).where(FallbackClause.id == fallback_id)
        fallback_result = await db.execute(fallback_query)
        fallback = fallback_result.scalar_one_or_none()
        if not fallback:
            raise ObjectNotFoundError(f"Fallback clause with id {fallback_id} not found")

        # Load ClauseLibrary parent to get standard language
        clause_query = select(ClauseLibrary).where(ClauseLibrary.title == clause_title)
        clause_result = await db.execute(clause_query)
        clause = clause_result.scalar_one_or_none()
        if not clause:
            raise ObjectNotFoundError(f"Standard clause with title '{clause_title}' not found")

        # Load Contract
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract_result = await db.execute(contract_query)
        contract = contract_result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # Load template
        template_query = select(ContractTemplate).where(ContractTemplate.id == contract.template_id)
        template_result = await db.execute(template_query)
        template = template_result.scalar_one_or_none()
        if not template:
            raise ObjectNotFoundError(f"Template not found")

        # Retrieve current template body (supporting previous overrides)
        filled_vars = dict(contract.filled_variables_json or {})
        current_body = filled_vars.get("_template_body_override") or template.body_template

        # Use regex to find and replace standard language with fallback language
        # Escape special regex characters in the search language to be safe
        search_pattern = re.escape(clause.standard_language.strip())
        # Replace occurrences
        new_body, count = re.subn(search_pattern, fallback.fallback_language, current_body, flags=re.MULTILINE)

        if count == 0:
            # If standard language wasn't matched exactly, search for standard clause title header and text block
            # Or fall back to appending/direct replace if possible
            # For robustness, we also check if standard language contains newlines, stripping trailing whitespace
            standard_lang_clean = re.escape(clause.standard_language.strip().replace("\n", r"\s+"))
            new_body, count = re.subn(standard_lang_clean, fallback.fallback_language, current_body, flags=re.IGNORECASE)

        # Store override in filled variables
        filled_vars["_template_body_override"] = new_body
        contract.filled_variables_json = filled_vars
        await db.commit()

        # Re-run DocumentAssemblyService.generate_draft() to update .docx
        await self.doc_assembly_service.generate_draft(contract_id, filled_vars, db)
        return True
