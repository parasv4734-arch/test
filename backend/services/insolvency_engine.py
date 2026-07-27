import uuid
import json
import logging
from datetime import datetime, timedelta

from sqlalchemy.future import select

from core.resilience import groq_retry
from core.config import GROQ_API_KEY
from groq import AsyncGroq

logger = logging.getLogger("lexdocx.insolvency_engine")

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


@groq_retry(max_attempts=4, base_delay=2.0)
async def extract_insolvency_profile(project_id: uuid.UUID, db=None):
    """
    Scans project documents whose filenames suggest CIRP/insolvency content
    (falls back to all documents), extracts insolvency-specific data via Groq,
    and upserts an InsolvencyAnalysis row for the project.
    """
    from models.clm import async_session
    from models.diligence import DiligenceDocument, InsolvencyAnalysis, ResolutionPlanStatus
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()
        if not documents:
            return None

        keywords = ["cirp", "nclt", "insolvency", "resolution professional", "liquidation", "moratorium", "claim"]
        relevant_docs = [d for d in documents if any(k in (d.filename or "").lower() for k in keywords)] or documents

        combined_text_parts = []
        for doc in relevant_docs[:6]:
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text_parts.append(f"=== DOCUMENT: {doc.filename} ===\n{md_text[:8000]}")
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for insolvency extraction: {e}")

        if not combined_text_parts:
            return None

        combined_text = "\n\n".join(combined_text_parts)[:24000]

        system_prompt = (
            "You are an IBC insolvency specialist. Extract all insolvency-related data "
            "from the provided documents. Return ONLY valid JSON:\n"
            "{\n"
            '  "corporate_debtor_name": str,\n'
            '  "cin": str or null,\n'
            '  "cirp_commencement_date": "YYYY-MM-DD or null",\n'
            '  "nclt_bench": str or null,\n'
            '  "cp_number": str or null,\n'
            '  "resolution_professional": str or null,\n'
            '  "rp_registration_number": str or null,\n'
            '  "total_claims_admitted": float or null,\n'
            '  "financial_creditors": [{"name": str, "claim_amount": float, '
            '"security_interest": str or null, "debt_default_date": str or null}],\n'
            '  "operational_creditors": [{"name": str, "claim_amount": float}],\n'
            '  "related_party_creditors": [{"name": str, "claim_amount": float, "relationship": str}],\n'
            '  "total_assets": float or null,\n'
            '  "total_liabilities": float or null,\n'
            '  "resolution_plan_status": "NotSubmitted|UnderReview|Approved|Liquidation or null"\n'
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

        try:
            plan_status = ResolutionPlanStatus(parsed.get("resolution_plan_status")) if parsed.get("resolution_plan_status") else None
        except Exception:
            plan_status = None

        existing_res = await session.execute(select(InsolvencyAnalysis).where(InsolvencyAnalysis.project_id == project_id))
        existing = existing_res.scalar_one_or_none()

        fields = dict(
            corporate_debtor_name=parsed.get("corporate_debtor_name") or "Unknown",
            cin=parsed.get("cin"),
            cirp_commencement_date=_parse_date(parsed.get("cirp_commencement_date")),
            nclt_bench=parsed.get("nclt_bench"),
            cp_number=parsed.get("cp_number"),
            resolution_professional=parsed.get("resolution_professional"),
            rp_registration_number=parsed.get("rp_registration_number"),
            total_claims_admitted=parsed.get("total_claims_admitted"),
            financial_creditors=parsed.get("financial_creditors") or [],
            operational_creditors=parsed.get("operational_creditors") or [],
            related_party_creditors=parsed.get("related_party_creditors") or [],
            total_assets=parsed.get("total_assets"),
            total_liabilities=parsed.get("total_liabilities"),
            resolution_plan_status=plan_status,
            extracted_at=datetime.utcnow(),
        )

        if existing:
            for k, v in fields.items():
                setattr(existing, k, v)
            analysis = existing
        else:
            analysis = InsolvencyAnalysis(id=uuid.uuid4(), project_id=project_id, **fields)
            session.add(analysis)

        await session.commit()
        res = await session.execute(select(InsolvencyAnalysis).where(InsolvencyAnalysis.project_id == project_id))
        return res.scalar_one()


@groq_retry(max_attempts=4, base_delay=2.0)
async def detect_avoidance_transactions(project_id: uuid.UUID, db=None):
    """
    Uses InsolvencyAnalysis.cirp_commencement_date (must run
    extract_insolvency_profile first) to scope the lookback window, scans
    document text for payments/transfers/transactions, classifies them under
    IBC avoidance provisions (Sections 43/45/50/66) via Groq, computes the
    lookback window per transaction, and bulk-inserts AvoidanceTransaction rows.
    """
    from models.clm import async_session
    from models.diligence import (
        DiligenceDocument, InsolvencyAnalysis, AvoidanceTransaction,
        AvoidanceTransactionType, IBCSection, CounterpartyRelationship, FourLevelRisk
    )
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        analysis_res = await session.execute(select(InsolvencyAnalysis).where(InsolvencyAnalysis.project_id == project_id))
        analysis = analysis_res.scalar_one_or_none()
        if not analysis:
            logger.warning(f"No InsolvencyAnalysis for project {project_id}; run extract_insolvency_profile first.")
            return []

        cirp_date = analysis.cirp_commencement_date

        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()
        keywords = ["payment", "transfer", "transaction", "consideration", "disposal", "sale deed", "loan"]
        relevant_docs = [d for d in documents if any(k in (d.filename or "").lower() for k in keywords)] or documents

        combined_text_parts = []
        for doc in relevant_docs[:6]:
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text_parts.append(f"=== DOCUMENT: {doc.filename} ===\n{md_text[:8000]}")
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for avoidance transaction scan: {e}")

        if not combined_text_parts:
            return []

        combined_text = "\n\n".join(combined_text_parts)[:24000]
        cirp_date_str = cirp_date.isoformat() if cirp_date else "unknown (not yet established)"

        system_prompt = (
            f"You are an IBC avoidance transaction specialist. The CIRP commencement date "
            f"for this corporate debtor is {cirp_date_str}. Analyze transactions in the "
            "provided documents for avoidance under IBC 2016. Return ONLY valid JSON:\n"
            "{\n"
            '  "transactions": [\n'
            "    {\n"
            '      "transaction_type": "Preferential|Undervalued|Fraudulent|Extortionate",\n'
            '      "ibc_section": "Section43|Section45|Section66|Section50|Section49",\n'
            '      "transaction_date": "YYYY-MM-DD",\n'
            '      "amount": float,\n'
            '      "counterparty_name": str,\n'
            '      "counterparty_relationship": "RelatedParty|Director|Promoter|Associate|Unrelated",\n'
            '      "days_before_cirp": int or null,\n'
            '      "description": str,\n'
            '      "risk_level": "Low|Medium|High|Critical",\n'
            '      "legal_basis": str,\n'
            '      "page_reference": int or null\n'
            "    }\n"
            "  ]\n"
            "}\n"
            "Classification rules (apply strictly):\n"
            "PREFERENTIAL (Section 43): payment to a creditor within 12 months before CIRP "
            "(24 months if related party); creates a security interest favoring a creditor not "
            "originally entitled. Risk: Critical if related party and amount above Rs 1 crore.\n"
            "UNDERVALUED (Section 45): asset transfer below fair market value, within 12 months "
            "(24 if related party). Risk: High if consideration is below 50% of market value.\n"
            "FRAUDULENT (Section 66): transaction with intent to defraud creditors. No time limit "
            "— any period. Risk: Critical always.\n"
            "EXTORTIONATE CREDIT (Section 50): credit transaction at grossly unfair terms, within "
            "2 years of CIRP. Risk: High."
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
        transactions_data = parsed.get("transactions", [])

        # Replace prior records on re-run
        old_res = await session.execute(select(AvoidanceTransaction).where(AvoidanceTransaction.project_id == project_id))
        for old in old_res.scalars().all():
            await session.delete(old)
        await session.flush()

        saved = []
        for t in transactions_data:
            try:
                ttype = AvoidanceTransactionType(t.get("transaction_type"))
            except Exception:
                continue
            try:
                section = IBCSection(t.get("ibc_section"))
            except Exception:
                continue
            try:
                relationship = CounterpartyRelationship(t.get("counterparty_relationship") or "Unrelated")
            except Exception:
                relationship = CounterpartyRelationship.Unrelated
            try:
                risk = FourLevelRisk(t.get("risk_level") or "Medium")
            except Exception:
                risk = FourLevelRisk.Medium

            tx_date = _parse_date(t.get("transaction_date"))
            if not tx_date:
                continue

            is_related = relationship in (CounterpartyRelationship.RelatedParty, CounterpartyRelationship.Director, CounterpartyRelationship.Promoter)
            if section == IBCSection.Section43:
                lookback_days = 730 if is_related else 365
            elif section == IBCSection.Section45:
                lookback_days = 730 if is_related else 365
            elif section == IBCSection.Section50:
                lookback_days = 730
            else:
                lookback_days = 0  # Section 66/49: no fixed lookback

            within_window = True
            days_before = t.get("days_before_cirp")
            if cirp_date and lookback_days:
                days_before = (cirp_date - tx_date).days
                within_window = 0 <= days_before <= lookback_days
            elif lookback_days == 0:
                within_window = True  # Section 66 (fraudulent) has no time limit

            record = AvoidanceTransaction(
                id=uuid.uuid4(),
                project_id=project_id,
                transaction_type=ttype,
                ibc_section=section,
                transaction_date=tx_date,
                amount=t.get("amount") or 0.0,
                counterparty_name=t.get("counterparty_name") or "Unknown",
                counterparty_relationship=relationship,
                days_before_cirp=days_before,
                lookback_period_applicable=lookback_days // 30 if lookback_days else 0,
                within_lookback_window=within_window,
                description=t.get("description") or "",
                risk_level=risk,
                legal_basis=t.get("legal_basis") or "",
                page_reference=t.get("page_reference"),
                created_at=datetime.utcnow(),
            )
            session.add(record)
            saved.append(record)

        await session.commit()
        return saved
