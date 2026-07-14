import json
import re
import uuid
import logging
from datetime import datetime
from typing import AsyncGenerator, Dict, Any, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from groq import AsyncGroq

from core.config import GROQ_API_KEY
from models.contracts import (
    Contract, ContractTemplate, AIReviewResult, ClauseLibrary, 
    ClauseFallback, DraftingRiskLevel, VersionChangeType, ContractVersion
)

logger = logging.getLogger("lexdocx.services.contract_ai")
groq_client = AsyncGroq(api_key=GROQ_API_KEY)
MODEL = "llama-3.3-70b-versatile"

def parse_json_from_llm(raw_text: str) -> Dict[str, Any]:
    """Helper to extract and parse JSON from LLM markdown response."""
    cleaned = raw_text.strip()
    # Strip markdown backticks if present
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    elif cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    cleaned = cleaned.strip()

    # Find first '{' and last '}'
    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx != -1 and end_idx != -1:
        cleaned = cleaned[start_idx:end_idx + 1]

    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as e:
        logger.error(f"JSON decode error: {e}. Raw response: {raw_text}")
        # Return fallback structured dict to prevent failure
        return {}

async def draft_from_scratch(
    contract_type: str,
    parties: List[Dict[str, Any]],
    key_terms: Dict[str, Any],
    user,
    db: AsyncSession
) -> str:
    """Drafts a complete contract from scratch using Groq Llama 3.3 70B."""
    # Search guidelines from vector store
    retrieved_guidelines = ""
    try:
        from services.knowledge_base import build_or_load_vector_store
        store = build_or_load_vector_store()
        if store:
            docs = store.similarity_search(f"drafting guidelines key clauses standard terms for {contract_type}", k=2)
            retrieved_guidelines = "\n\n".join([f"Guideline (Source: {d.metadata.get('source')}):\n{d.page_content}" for d in docs])
    except Exception as err:
        logger.warning(f"Failed to retrieve drafting guidelines: {err}")

    system_prompt = f"""You are a senior Indian corporate lawyer drafting a {contract_type}.
Draft a complete, legally sound agreement under Indian law.

FORMAT RULES:
- Use numbered sections (1. Definitions, 2. Term, etc.)
- Use sub-sections (1.1, 1.2, 1.1.1)
- Bold all defined terms on first use: **'Agreement'**
- Use {{{{PARTY_A_NAME}}}} and {{{{PARTY_B_NAME}}}} as placeholders
- Include ALL standard sections for this contract type
- Every obligation: use 'shall'. Every right: use 'may'
- Governing law: Laws of India unless specified
- Dispute resolution: Arbitration under Arbitration and Conciliation Act 1996 unless specified

MANDATORY SECTIONS for every contract:
1. Definitions and Interpretation
2. Term and Commencement  
3. [Contract-specific operative clauses]
4. Representations and Warranties
5. Confidentiality
6. Intellectual Property
7. Limitation of Liability
8. Indemnification
9. Termination
10. Force Majeure
11. Dispute Resolution
12. Governing Law and Jurisdiction
13. Notices
14. General Provisions (Severability, Waiver, Entire Agreement, Amendment, Assignment)
15. Execution Block

Draft a complete agreement. Do not summarize or truncate."""

    if retrieved_guidelines:
        system_prompt += f"\n\nADDITIONAL DRAFTING STANDARDS (from reference manuals):\n{retrieved_guidelines}"

    user_prompt = f"""Draft a {contract_type} with these parameters:
Parties: {json.dumps(parties, indent=2)}
Key Terms: {json.dumps(key_terms, indent=2)}"""

    response = await groq_client.chat.completions.create(
        model=MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        temperature=0.3,
        max_tokens=4096
    )
    return response.choices[0].message.content or ""

async def review_contract(contract_id: uuid.UUID, db: AsyncSession) -> AIReviewResult:
    """Performs an AI risk and compliance review on a contract."""
    query = select(Contract).where(Contract.id == contract_id)
    result = await db.execute(query)
    contract = result.scalar_one_or_none()
    if not contract:
        raise ValueError(f"Contract {contract_id} not found")

    # Search guidelines from vector store
    retrieved_guidelines = ""
    try:
        from services.knowledge_base import build_or_load_vector_store
        store = build_or_load_vector_store()
        if store:
            docs = store.similarity_search("review guidelines risk flags key clauses checklist for contract", k=3)
            retrieved_guidelines = "\n\n".join([f"Review Guideline (Source: {d.metadata.get('source')}):\n{d.page_content}" for d in docs])
    except Exception as err:
        logger.warning(f"Failed to retrieve review guidelines: {err}")

    system_prompt = """You are a senior M&A and commercial contracts lawyer reviewing a contract for your client. Be thorough, precise, and flag every risk. Return ONLY valid JSON:
{
  "overall_risk": "Low|Medium|High|Critical",
  "executive_summary": "3-4 sentence summary for partner",
  "risk_items": [
    {
      "clause_title": "string",
      "risk_level": "Low|Medium|High|Critical",
      "issue": "string",
      "extracted_text": "exact quoted text",
      "recommendation": "string",
      "suggested_replacement": "string or null"
    }
  ],
  "missing_clauses": [
    {
      "clause_type": "string",
      "importance": "Critical|Recommended|Optional",
      "suggested_text": "string"
    }
  ],
  "compliance_flags": [
    {
      "law": "string",
      "issue": "string",
      "severity": "Low|Medium|High|Critical"
    }
  ],
  "favorable_clauses": ["string"]
}

Review rules:
- Flag one-sided limitation of liability caps
- Flag unlimited indemnity obligations
- Flag missing dispute resolution mechanisms
- Flag ambiguous termination triggers
- Flag missing governing law
- Flag IP assignment vs license distinction
- Flag automatic renewal without notice period
- Flag missing confidentiality carve-outs
- Flag non-compete duration > 2 years (Indian law)
- Compliance: Contract Act 1872, Specific Relief Act, IT Act 2000, DPDP Act 2023 for data clauses"""

    if retrieved_guidelines:
        system_prompt += f"\n\nADDITIONAL CORPORATE REVIEW STANDARDS:\n{retrieved_guidelines}"

    start_time = datetime.utcnow()
    response = await groq_client.chat.completions.create(
        model=MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Review this contract:\n\n{contract.body_markdown}"}
        ],
        temperature=0.2,
        response_format={"type": "json_object"},
        max_tokens=4096
    )
    duration = int((datetime.utcnow() - start_time).total_seconds())
    parsed_json = parse_json_from_llm(response.choices[0].message.content or "{}")

    # Map string risk level to Enum
    risk_map = {
        "low": DraftingRiskLevel.Low,
        "medium": DraftingRiskLevel.Medium,
        "high": DraftingRiskLevel.High,
        "critical": DraftingRiskLevel.Critical
    }
    overall_risk_str = parsed_json.get("overall_risk", "Low").lower()
    overall_risk = risk_map.get(overall_risk_str, DraftingRiskLevel.Low)

    review_res = AIReviewResult(
        id=uuid.uuid4(),
        contract_id=contract_id,
        version_number=contract.version_number,
        overall_risk=overall_risk,
        executive_summary=parsed_json.get("executive_summary", "No summary available."),
        risk_items=parsed_json.get("risk_items", []),
        missing_clauses=parsed_json.get("missing_clauses", []),
        compliance_flags=parsed_json.get("compliance_flags", []),
        favorable_clauses=parsed_json.get("favorable_clauses", []),
        review_duration_seconds=duration,
        model_used=MODEL,
        reviewed_at=datetime.utcnow()
    )
    db.add(review_res)
    await db.commit()
    return review_res

async def suggest_clause_replacement(
    contract_id: uuid.UUID,
    risk_item_index: int,
    db: AsyncSession
) -> Dict[str, Any]:
    """Generates standard, aggressive, and defensive options for a risk item."""
    # Load review
    q = select(AIReviewResult).where(AIReviewResult.contract_id == contract_id).order_by(AIReviewResult.reviewed_at.desc())
    res = await db.execute(q)
    review = res.scalars().first()
    if not review or risk_item_index >= len(review.risk_items):
        raise ValueError("Invalid review or risk item index")

    risk_item = review.risk_items[risk_item_index]
    clause_title = risk_item.get("clause_title", "")
    original_text = risk_item.get("extracted_text", "")

    # Look up in Clause Library
    clause_q = select(ClauseLibrary).where(ClauseLibrary.title.ilike(f"%{clause_title}%"))
    clause_res = await db.execute(clause_q)
    library_clause = clause_res.scalars().first()

    fallback_options = []
    if library_clause:
        fallback_options.append({
            "position": "Standard",
            "text": library_clause.standard_text,
            "risk_level": library_clause.risk_level.value
        })
        # Load fallbacks
        fallback_q = select(ClauseFallback).where(ClauseFallback.clause_id == library_clause.id)
        fallback_res = await db.execute(fallback_q)
        for fb in fallback_res.scalars().all():
            fallback_options.append({
                "position": fb.position.value,
                "text": fb.fallback_text,
                "risk_level": fb.risk_level.value
            })
    else:
        # Generate them using Groq if library does not contain matches
        system_prompt = """You are a senior legal drafting assistant. Suggest replacement options for a risky clause.
Return ONLY valid JSON:
{
  "suggested_text": "Standard balanced text replacement",
  "fallback_options": [
    {"position": "Aggressive", "text": "Aggressive buyer/discloser-favorable text", "risk_level": "High"},
    {"position": "Standard", "text": "Balanced standard text", "risk_level": "Low"},
    {"position": "Defensive", "text": "Defensive vendor/recipient-favorable text", "risk_level": "Low"}
  ],
  "explanation": "Why this replacement mitigates the risk"
}"""
        user_prompt = f"Risk Issue: {risk_item.get('issue')}\nOriginal Clause: {original_text}"
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.3,
            response_format={"type": "json_object"},
            max_tokens=2048
        )
        gpt_json = parse_json_from_llm(response.choices[0].message.content or "{}")
        return {
            "original_text": original_text,
            "suggested_text": gpt_json.get("suggested_text", ""),
            "fallback_options": gpt_json.get("fallback_options", []),
            "explanation": gpt_json.get("explanation", "")
        }

    # If library clause was found, explain and structure it
    std_text = library_clause.standard_text
    return {
        "original_text": original_text,
        "suggested_text": std_text,
        "fallback_options": fallback_options,
        "explanation": f"Using pre-approved firm standard template clause '{library_clause.title}' to replace custom language."
    }

async def redline_against_standard(contract_id: uuid.UUID, db: AsyncSession) -> Dict[str, Any]:
    """Compares the current draft against the firm's standard template of the same category."""
    query = select(Contract).where(Contract.id == contract_id)
    result = await db.execute(query)
    contract = result.scalar_one_or_none()
    if not contract:
        raise ValueError(f"Contract {contract_id} not found")

    # Load standard template for same category
    tpl_q = select(ContractTemplate).where(
        ContractTemplate.category == contract.category,
        ContractTemplate.is_firm_standard == True
    )
    tpl_res = await db.execute(tpl_q)
    standard_tpl = tpl_res.scalars().first()

    standard_text = standard_tpl.body_markdown if standard_tpl else "# Standard Template Missing\nNo firm standard template available for this category."

    system_prompt = """Compare these two contracts clause by clause. First is standard template, second is current draft.
Return ONLY valid JSON:
{
  "deviations": [
    {
      "section": "Clause title/section number",
      "standard_text": "standard text representation",
      "current_text": "current text representation",
      "deviation_type": "Missing|Modified|Added|Removed",
      "risk_impact": "Low|Medium|High",
      "recommendation": "what action to take"
    }
  ],
  "overall_deviation_score": 0.0
}"""

    response = await groq_client.chat.completions.create(
        model=MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"STANDARD TEMPLATE:\n{standard_text}\n\nCURRENT DRAFT:\n{contract.body_markdown}"}
        ],
        temperature=0.2,
        response_format={"type": "json_object"},
        max_tokens=4096
    )
    return parse_json_from_llm(response.choices[0].message.content or "{}")

async def generate_summary_sheet(contract_id: uuid.UUID, db: AsyncSession) -> Dict[str, Any]:
    """Extracts key commercial terms into a summary sheet JSON."""
    query = select(Contract).where(Contract.id == contract_id)
    result = await db.execute(query)
    contract = result.scalar_one_or_none()
    if not contract:
        raise ValueError(f"Contract {contract_id} not found")

    system_prompt = """Extract key commercial terms. Return ONLY valid JSON:
{
  "contract_type": "string",
  "parties": [{"name": "string", "role": "string", "entity_type": "string"}],
  "effective_date": "string or null",
  "expiry_date": "string or null",
  "auto_renewal": false,
  "notice_period_days": null,
  "contract_value": null,
  "payment_terms": "string or null",
  "key_obligations_party_a": ["string"],
  "key_obligations_party_b": ["string"],
  "termination_triggers": ["string"],
  "notice_for_termination": "string or null",
  "dispute_resolution": "string",
  "governing_law": "string",
  "key_deadlines": [{"description": "string", "date": "string"}],
  "unusual_clauses": ["string"]
}"""

    response = await groq_client.chat.completions.create(
        model=MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Extract terms from this contract:\n\n{contract.body_markdown}"}
        ],
        temperature=0.1,
        response_format={"type": "json_object"},
        max_tokens=4096
    )
    return parse_json_from_llm(response.choices[0].message.content or "{}")

async def stream_clause_suggestion(prompt: str, clause_type: str) -> AsyncGenerator[str, None]:
    """Streams a clause suggestion via SSE tokens."""
    system_prompt = f"""You are a contract drafting specialist.
Draft a {clause_type} clause for an Indian law contract.
Write only the clause text, no explanation.
Use proper legal drafting conventions."""

    response = await groq_client.chat.completions.create(
        model=MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Draft this clause: {prompt}"}
        ],
        temperature=0.4,
        stream=True,
        max_tokens=1024
    )

    async for chunk in response:
        token = chunk.choices[0].delta.content or ""
        if token:
            yield token

async def integrate_clauses_via_ai(body_markdown: str, clauses_list: list, contract_type: str) -> str:
    """Uses LLM to intelligently insert selected library clauses into the contract body based on type and context."""
    if not clauses_list:
        return body_markdown

    clauses_formatted = "\n\n".join([f"Clause Title: {c.title}\nStandard Text:\n{c.standard_text}" for c in clauses_list])

    system_prompt = f"""You are a senior corporate legal editor. Your job is to take a {contract_type} contract body and insert the provided library clauses into their most logical, standard positions within the document.
Do NOT modify or delete the existing clauses or text of the contract, except to insert these new clauses at appropriate sections, adjusting numbering as needed.
Do NOT append the clauses at the very end of the contract as a checklist unless that is the only logical position (e.g. Boilerplate / miscellaneous).
Ensure that the output maintains the flow and readability of the agreement.
Return the complete updated contract body as Markdown text. Do NOT include any conversational preamble, markdown wraps (like ```markdown), or explanations outside of the contract itself."""

    user_prompt = f"Contract Body:\n{body_markdown}\n\nLibrary Clauses to Integrate:\n{clauses_formatted}"

    try:
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.1,
            max_tokens=4096
        )
        result = response.choices[0].message.content or body_markdown
        # Clean potential markdown wraps
        result = re.sub(r"^```[a-zA-Z]*\s*", "", result, flags=re.MULTILINE)
        result = re.sub(r"\s*```$", "", result, flags=re.MULTILINE).strip()
        return result
    except Exception as e:
        logger.error(f"Error integrating clauses via AI: {e}")
        # Fallback to appending at the end
        body_markdown += "\n\n"
        for c in clauses_list:
            body_markdown += f"## {c.title}\n\n{c.standard_text}\n\n"
        return body_markdown
