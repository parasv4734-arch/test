import os
import uuid
import json
import logging
from datetime import datetime, date

from sqlalchemy.future import select

from core.resilience import groq_retry
from core.config import GROQ_API_KEY
from groq import AsyncGroq

logger = logging.getLogger("lexdocx.corporate_engine")

groq_client = AsyncGroq(api_key=GROQ_API_KEY)
MODEL = "openai/gpt-oss-120b"


def _parse_date(date_str):
    if not date_str or str(date_str).strip().lower() in ("null", "none", ""):
        return None
    date_str = str(date_str).strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(date_str, fmt).date()
        except ValueError:
            continue
    return None


def _select_corporate_documents(documents: list) -> list:
    """
    Prioritize documents most likely to contain corporate structure data:
    MOA/AOA, Register of Members, Annual Return, Board Resolutions.
    Falls back to all documents if none match by filename keywords.
    """
    keywords = ["moa", "aoa", "memorandum", "articles of association", "register of members",
                "annual return", "board resolution", "mgt", "shareholding"]
    matched = [d for d in documents if any(k in (d.filename or "").lower() for k in keywords)]
    return matched if matched else documents


@groq_retry(max_attempts=4, base_delay=2.0)
async def extract_corporate_profile(project_id: uuid.UUID, db=None):
    """
    Reads the project's markdown documents (prioritizing MOA/AOA, register of
    members, annual return, board resolutions), asks Groq to extract corporate
    structure data, and persists a CorporateProfile row (one per project,
    upserted if it already exists).
    """
    from models.clm import async_session
    from models.diligence import DiligenceDocument, CorporateProfile, ProfileExtractionSource, CompanyType
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()
        if not documents:
            logger.warning(f"No documents found for project {project_id}; cannot extract corporate profile.")
            return None

        priority_docs = _select_corporate_documents(documents)

        combined_text_parts = []
        for doc in priority_docs[:6]:  # cap to avoid oversized prompts
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text_parts.append(f"=== DOCUMENT: {doc.filename} ===\n{md_text[:8000]}")
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for corporate profile extraction: {e}")

        if not combined_text_parts:
            return None

        combined_text = "\n\n".join(combined_text_parts)[:24000]

        system_prompt = (
            "You are a corporate due diligence specialist. Extract corporate structure "
            "data from the provided documents. Return ONLY valid JSON, no markdown fences:\n"
            "{\n"
            '  "company_name": str,\n'
            '  "cin": str or null,\n'
            '  "pan": str or null,\n'
            '  "gstin": str or null,\n'
            '  "date_of_incorporation": "YYYY-MM-DD or null",\n'
            '  "registered_office": str or null,\n'
            '  "company_type": "PrivateLimited|PublicLimited|LLP|OPC|Section8|Foreign or null",\n'
            '  "authorized_capital": float or null,\n'
            '  "paid_up_capital": float or null,\n'
            '  "directors": [{"name": str, "din": str or null, "designation": str, '
            '"appointment_date": "YYYY-MM-DD or null", "is_active": bool}],\n'
            '  "shareholders": [{"name": str, "shares": int or null, "percentage": float or null, '
            '"category": "Promoter|Public|FII|Other"}],\n'
            '  "subsidiaries": [{"name": str, "cin": str or null, "holding_percentage": float or null}],\n'
            '  "holding_companies": [{"name": str, "cin": str or null, "percentage": float or null}],\n'
            '  "auditor": {"firm_name": str or null, "registration_no": str or null, "appointed_date": str or null}\n'
            "}"
        )

        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": combined_text}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=4096
        )
        parsed = json.loads(response.choices[0].message.content)

        company_type_val = parsed.get("company_type")
        try:
            company_type = CompanyType(company_type_val) if company_type_val else None
        except Exception:
            company_type = None

        # Upsert: one CorporateProfile per project
        existing_res = await session.execute(select(CorporateProfile).where(CorporateProfile.project_id == project_id))
        existing = existing_res.scalar_one_or_none()

        fields = dict(
            company_name=parsed.get("company_name") or "Unknown Company",
            cin=parsed.get("cin"),
            pan=parsed.get("pan"),
            gstin=parsed.get("gstin"),
            date_of_incorporation=_parse_date(parsed.get("date_of_incorporation")),
            registered_office=parsed.get("registered_office"),
            company_type=company_type,
            authorized_capital=parsed.get("authorized_capital"),
            paid_up_capital=parsed.get("paid_up_capital"),
            directors=parsed.get("directors") or [],
            shareholders=parsed.get("shareholders") or [],
            subsidiaries=parsed.get("subsidiaries") or [],
            holding_companies=parsed.get("holding_companies") or [],
            auditor=parsed.get("auditor"),
            extracted_at=datetime.utcnow(),
            extraction_source=ProfileExtractionSource.Document,
        )

        if existing:
            for k, v in fields.items():
                setattr(existing, k, v)
            profile = existing
        else:
            profile = CorporateProfile(id=uuid.uuid4(), project_id=project_id, **fields)
            session.add(profile)

        await session.commit()

        res = await session.execute(select(CorporateProfile).where(CorporateProfile.project_id == project_id))
        return res.scalar_one()


@groq_retry(max_attempts=4, base_delay=2.0)
async def detect_share_irregularities(project_id: uuid.UUID, db=None):
    """
    Loads the CorporateProfile (must run extract_corporate_profile first) plus
    document text mentioning allotment/board resolutions, asks Groq to identify
    each allotment event and flag irregularities, and bulk-inserts
    ShareAllotmentRecord rows (replacing any prior records for this project).
    """
    from models.clm import async_session
    from models.diligence import (
        DiligenceDocument, CorporateProfile, ShareAllotmentRecord,
        AllotteeCategory, ConsiderationType, AllotmentFlagType
    )
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        profile_res = await session.execute(select(CorporateProfile).where(CorporateProfile.project_id == project_id))
        profile = profile_res.scalar_one_or_none()

        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()

        keywords = ["allotment", "issue of shares", "board resolution", "share certificate"]
        relevant_docs = [d for d in documents if any(k in (d.filename or "").lower() for k in keywords)] or documents

        combined_text_parts = []
        if profile and profile.shareholders:
            combined_text_parts.append(f"KNOWN SHAREHOLDERS (from corporate profile): {json.dumps(profile.shareholders)}")
        for doc in relevant_docs[:6]:
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text_parts.append(f"=== DOCUMENT: {doc.filename} ===\n{md_text[:8000]}")
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for allotment extraction: {e}")

        if not combined_text_parts:
            return []

        combined_text = "\n\n".join(combined_text_parts)[:24000]

        system_prompt = (
            "You are an M&A lawyer reviewing share allotment records. Identify each "
            "allotment event and flag irregularities. Return ONLY valid JSON:\n"
            "{\n"
            '  "allotments": [\n'
            "    {\n"
            '      "allotment_date": "YYYY-MM-DD or null",\n'
            '      "allottee_name": str,\n'
            '      "allottee_category": "Promoter|Employee|FII|RelatedParty|Other",\n'
            '      "shares_allotted": int or null,\n'
            '      "consideration": float or null,\n'
            '      "consideration_type": "Cash|NonCash|SweatEquity|BonusIssue|RightsIssue",\n'
            '      "board_resolution_date": "YYYY-MM-DD or null",\n'
            '      "shareholder_approval_date": "YYYY-MM-DD or null",\n'
            '      "roc_filing_date": "YYYY-MM-DD or null",\n'
            '      "flag_type": "Regular|IrregularAllotment|MissingApproval|RelatedPartyAllotment|'
            'PriceDiscrepancy or null",\n'
            '      "flag_reason": str or null,\n'
            '      "page_reference": int or null\n'
            "    }\n"
            "  ]\n"
            "}\n"
            "Flag rules:\n"
            "- MissingApproval: no board resolution date found for the allotment\n"
            "- IrregularAllotment: allotment to a related party at a discount greater than 20%\n"
            "- PriceDiscrepancy: consideration inconsistent with fair value\n"
            "- RelatedPartyAllotment: allottee is a director, promoter, or associate"
        )

        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": combined_text}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=4096
        )
        parsed = json.loads(response.choices[0].message.content)
        allotments_data = parsed.get("allotments", [])

        # Replace prior records for this project (re-running should reflect latest state)
        old_res = await session.execute(select(ShareAllotmentRecord).where(ShareAllotmentRecord.project_id == project_id))
        for old in old_res.scalars().all():
            await session.delete(old)
        await session.flush()

        records = []
        for a in allotments_data:
            try:
                category = AllotteeCategory(a.get("allottee_category") or "Other")
            except Exception:
                category = AllotteeCategory.Other
            try:
                cons_type = ConsiderationType(a.get("consideration_type")) if a.get("consideration_type") else None
            except Exception:
                cons_type = None
            try:
                flag_type = AllotmentFlagType(a.get("flag_type")) if a.get("flag_type") else None
            except Exception:
                flag_type = None

            record = ShareAllotmentRecord(
                id=uuid.uuid4(),
                project_id=project_id,
                allotment_date=_parse_date(a.get("allotment_date")),
                allottee_name=a.get("allottee_name") or "Unknown",
                allottee_category=category,
                shares_allotted=a.get("shares_allotted"),
                consideration=a.get("consideration"),
                consideration_type=cons_type,
                board_resolution_date=_parse_date(a.get("board_resolution_date")),
                shareholder_approval_date=_parse_date(a.get("shareholder_approval_date")),
                roc_filing_date=_parse_date(a.get("roc_filing_date")),
                flag_type=flag_type,
                flag_reason=a.get("flag_reason"),
                page_reference=a.get("page_reference"),
            )
            session.add(record)
            records.append(record)

        await session.commit()
        return records
