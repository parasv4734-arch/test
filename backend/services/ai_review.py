import os
import json
import re
import uuid
import asyncio
from datetime import datetime
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from groq import AsyncGroq
from services.multi_agent_reviewer import GROQ_API_KEY, MODEL_NAME



from models.clm import (
    Contract, ClauseLibrary, FallbackClause, ContractAIReview, 
    ContractTemplate, RiskLevel
)
from core.exceptions import ObjectNotFoundError
from services.document_assembly import DocumentAssemblyService
from services.knowledge_base import build_or_load_vector_store
from services.multi_agent_reviewer import MultiAgentContractReviewer




class ContractAIService:
    def __init__(self, doc_assembly_service: DocumentAssemblyService = None, model_name: str = "gemini-1.5-pro"):
        self.doc_assembly_service = doc_assembly_service or DocumentAssemblyService()
        self.model_name = model_name

    async def analyze_contract_markdown(
        self, contract_id: uuid.UUID, markdown_text: str, is_counterparty: bool, db: AsyncSession
    ) -> Dict[str, Any]:
        """
        Analyzes the contract markdown text chunk-by-chunk using a multi-agent reviewer.
        It converts the document to chunks, calls review_chunk for each sequentially
        (with a small sleep to avoid rate limits), filters and validates recommended fallback IDs,
        runs a final consolidation pass, and persists results to the ContractAIReview table.
        """
        # 1. Fetch Contract & Metadata
        contract_query = select(Contract).where(Contract.id == contract_id).options(
            selectinload(Contract.metadata_record)
        )
        contract_result = await db.execute(contract_query)
        contract = contract_result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        contract_value = float(contract.metadata_record.contract_value) if contract.metadata_record else 0.0

        # 2. Fetch Clause Library with Fallbacks
        clause_query = select(ClauseLibrary).where(ClauseLibrary.is_active == True).options(
            selectinload(ClauseLibrary.fallbacks)
        )
        clause_result = await db.execute(clause_query)
        clauses = clause_result.scalars().all()

        fallback_map = {} # Map fallback UUIDs to FallbackClause objects for fast validation
        for c in clauses:
            for f in c.fallbacks:
                fallback_map[str(f.id)] = f

        # 3. Load or build vector database
        try:
            vector_store = build_or_load_vector_store()
        except Exception as kb_err:
            print(f"[AI Service] Error loading vector store: {str(kb_err)}")
            raise kb_err

        # 4. Initialize Multi-Agent Reviewer
        reviewer = MultiAgentContractReviewer(vector_store)

        # 5. Retrieve guidelines once
        try:
            guidelines = await reviewer._retrieve_guidelines(markdown_text)
        except Exception as guide_err:
            print(f"[AI Service] Error retrieving guidelines: {str(guide_err)}")
            guidelines = ""

        # 6. Chunk markdown text
        from services.document_chunker import DocumentChunker
        chunks = DocumentChunker.chunk_text(markdown_text, chunk_size=400, overlap=50)
        
        all_flagged_clauses = []
        
        # 7. Process chunks sequentially to respect Groq rate limits
        for idx, chunk in enumerate(chunks):
            print(f"[AI Service] Analyzing chunk {idx+1}/{len(chunks)} ({chunk['word_count']} words)...")
            try:
                chunk_flagged = await reviewer.review_chunk(
                    chunk["text"], guidelines, is_counterparty, contract_value
                )
                all_flagged_clauses.extend(chunk_flagged)
            except Exception as chunk_err:
                print(f"[AI Service] Error reviewing chunk {idx+1}: {str(chunk_err)}")
            
            # Wait ~3.0 seconds between chunks to avoid TPM limits
            if idx < len(chunks) - 1:
                await asyncio.sleep(3.0)

        # 8. Call LLM to consolidate reviews
        try:
            response_dict = await reviewer.consolidate_reviews(
                all_flagged_clauses, is_counterparty, contract_value
            )
        except Exception as cons_err:
            print(f"[AI Service] Consolidation failed: {str(cons_err)}")
            # Simple fallback determination if consolidator fails
            has_high = any(fc.get("risk_level") == "High" for fc in all_flagged_clauses)
            has_med = any(fc.get("risk_level") == "Medium" for fc in all_flagged_clauses)
            fallback_risk = "High" if has_high else ("Medium" if has_med else "Low")
            response_dict = {
                "flagged_clauses": all_flagged_clauses,
                "overall_risk": fallback_risk,
                "summary": "AI Review consolidation failed. Individual flagged clauses are available."
            }

        # 9. Validate and sanitize response dict (prevent hallucinated IDs)
        flagged_clauses_validated = []
        for fc in response_dict.get("flagged_clauses", []):
            clause_title = fc.get("clause_title", "")
            recommended_id = fc.get("recommended_fallback_id")
            
            matched_fallback = None
            if recommended_id:
                if str(recommended_id) in fallback_map:
                    matched_fallback = fallback_map[str(recommended_id)]
            else:
                # Attempt to find a fallback match by comparing titles in the ClauseLibrary
                for c in clauses:
                    if c.title.lower().strip() == clause_title.lower().strip() and c.fallbacks:
                        matched_fallback = c.fallbacks[0]
                        break

            if matched_fallback:
                fc["recommended_fallback_id"] = str(matched_fallback.id)
                fc["recommended_fallback_text"] = matched_fallback.fallback_language
            else:
                fc["recommended_fallback_id"] = None
                if not fc.get("recommended_fallback_text"):
                    fc["recommended_fallback_text"] = None
            
            flagged_clauses_validated.append(fc)

        response_dict["flagged_clauses"] = flagged_clauses_validated
        overall_risk_val = response_dict.get("overall_risk", "Low")
        if overall_risk_val not in ["Low", "Medium", "High"]:
            overall_risk_val = "Low"

        # 10. Persist to ContractAIReview
        ai_review = ContractAIReview(
            id=uuid.uuid4(),
            contract_id=contract_id,
            review_json=response_dict,
            overall_risk=RiskLevel(overall_risk_val),
            reviewed_at=datetime.utcnow(),
            model_version="Llama-3.3-70b-versatile + Supervisor (Chunked)"
        )
        db.add(ai_review)
        await db.commit()

        return response_dict

    async def analyze_counterparty_draft(
        self, contract_id: uuid.UUID, uploaded_text: str, db: AsyncSession
    ) -> Dict[str, Any]:
        """
        Retrieves active standard clauses from ClauseLibrary, sends them along with
        the counterparty text to the multi-agent reviewing loop, validates recommended fallback IDs,
        persists the analysis to ContractAIReview, and returns the result.
        """
        # 1. Fetch Contract & Metadata
        contract_query = select(Contract).where(Contract.id == contract_id).options(
            selectinload(Contract.metadata_record)
        )
        contract_result = await db.execute(contract_query)
        contract = contract_result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        contract_value = float(contract.metadata_record.contract_value) if contract.metadata_record else 0.0

        # 2. Fetch Clause Library with Fallbacks
        clause_query = select(ClauseLibrary).where(ClauseLibrary.is_active == True).options(
            selectinload(ClauseLibrary.fallbacks)
        )
        clause_result = await db.execute(clause_query)
        clauses = clause_result.scalars().all()

        fallback_map = {} # Map fallback UUIDs to FallbackClause objects for fast validation
        for c in clauses:
            for f in c.fallbacks:
                fallback_map[str(f.id)] = f

        # 3. Load or build vector database
        try:
            vector_store = build_or_load_vector_store()
        except Exception as kb_err:
            print(f"[AI Service] Error loading vector store: {str(kb_err)}")
            raise kb_err

        # 4. Call Multi-Agent Groq Review Loop
        reviewer = MultiAgentContractReviewer(vector_store)
        try:
            response_dict = await reviewer.review(uploaded_text, contract_value)
        except Exception as review_err:
            print(f"[AI Service] Multi-Agent Review failed: {str(review_err)}")
            response_dict = {
                "flagged_clauses": [],
                "overall_risk": "Low",
                "summary": f"AI Review analysis failed: {str(review_err)}"
            }

        # 5. Validate and sanitize response dict (prevent hallucinated IDs)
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

        # 6. Persist to ContractAIReview
        ai_review = ContractAIReview(
            id=uuid.uuid4(),
            contract_id=contract_id,
            review_json=response_dict,
            overall_risk=RiskLevel(overall_risk_val),
            reviewed_at=datetime.utcnow(),
            model_version="Llama-3.3-70b-versatile + Supervisor"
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

    async def extract_variables_and_placeholders(
        self, markdown_text: str
    ) -> Dict[str, Any]:
        """
        Calls Llama-3 (Groq) to identify all specific variables/values in the uploaded draft
        and replace them with double curly brace placeholders {{variable_name}}.
        """
        client = AsyncGroq(api_key=GROQ_API_KEY)
        
        system_instruction = (
            "You are an expert contract processing AI. Your goal is to parse the contract draft "
            "and extract all specific values (names of companies/parties, dates, pricing/amounts, "
            "notice periods in days, emails, state/jurisdiction names, etc.) that function as contract variables. "
            "You will return a list of these variables with a snake_case key, a human-readable label, "
            "the extracted value, and a field type. You will also return the complete contract body "
            "with all occurrences of those variable values replaced by their double curly brace placeholders (e.g. {{client_name}}). "
            "CRITICAL: Do NOT summarize, truncate, or omit any text or clauses in the contract body. "
            "The body must contain the full draft text, exactly as provided, with only variables replaced."
        )

        prompt = f"""
Analyze the uploaded contract draft and extract its variables and body template:

Draft Text:
\"\"\"{markdown_text}\"\"\"

Instructions:
1. Extract variables representing specific party names, dates, amounts, notice days, jurisdictions, email addresses.
2. Formulate a clean snake_case key for each variable.
3. Keep the exact text of the contract, replacing the extracted values with their corresponding curly brace placeholders (e.g., {{{{commencement_date}}}}).
4. Output a JSON object matching this schema:
{{
  "variables": [
    {{
      "key": "variable_key_in_snake_case",
      "label": "User Friendly Label",
      "value": "Exact extracted value",
      "field_type": "text", "number", "date", or "select",
      "options": ["option1", "option2"] or null
    }}
  ],
  "body": "The entire contract draft text with placeholders substituted for the extracted values, keeping all other content identical."
}}
"""

        try:
            chat_completion = await client.chat.completions.create(
                messages=[
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": prompt}
                ],
                model=MODEL_NAME,
                temperature=0.1,
                response_format={"type": "json_object"}
            )
            response_text = chat_completion.choices[0].message.content
            return json.loads(response_text)
        except Exception as e:
            print(f"[AI Service] Variable extraction failed: {str(e)}")
            return {
                "variables": [],
                "body": markdown_text
            }

