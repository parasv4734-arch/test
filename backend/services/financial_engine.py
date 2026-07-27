import uuid
import json
import re
import logging
from datetime import datetime

from sqlalchemy.future import select

from core.resilience import groq_retry
from core.config import GROQ_API_KEY
from groq import AsyncGroq

logger = logging.getLogger("lexdocx.financial_engine")

groq_client = AsyncGroq(api_key=GROQ_API_KEY)
MODEL = "openai/gpt-oss-120b"


def _select_financial_documents(documents: list) -> list:
    keywords = ["balance sheet", "p&l", "profit and loss", "financial statement",
                "annual report", "auditor report", "audit report"]
    matched = [d for d in documents if any(k in (d.filename or "").lower() for k in keywords)]
    return matched if matched else documents


@groq_retry(max_attempts=4, base_delay=2.0)
async def extract_financials(project_id: uuid.UUID, db=None):
    """
    Reads financial-statement-type documents (falls back to all documents),
    extracts multi-year financial data via Groq, computes ratios locally
    (not via LLM, for determinism), and upserts a FinancialRiskProfile row.
    """
    from models.clm import async_session
    from models.diligence import DiligenceDocument, FinancialRiskProfile
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()
        if not documents:
            return None

        relevant_docs = _select_financial_documents(documents)

        combined_text_parts = []
        for doc in relevant_docs[:6]:
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text_parts.append(f"=== DOCUMENT: {doc.filename} ===\n{md_text[:8000]}")
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for financial extraction: {e}")

        if not combined_text_parts:
            return None

        combined_text = "\n\n".join(combined_text_parts)[:24000]

        system_prompt = (
            "You are a financial due diligence analyst. Extract multi-year financial data "
            "from the provided documents. Return ONLY valid JSON:\n"
            "{\n"
            '  "analysis_period_from": "YYYY-MM-DD or null",\n'
            '  "analysis_period_to": "YYYY-MM-DD or null",\n'
            '  "revenue_data": [{"year": int, "amount": float, "growth_pct": float or null}],\n'
            '  "ebitda_data": [{"year": int, "amount": float, "margin_pct": float or null}],\n'
            '  "pat_data": [{"year": int, "amount": float, "margin_pct": float or null}],\n'
            '  "total_debt": [{"year": int, "amount": float, "type": "Secured|Unsecured|Mixed"}],\n'
            '  "total_assets": [{"year": int, "amount": float}],\n'
            '  "current_assets": [{"year": int, "amount": float}],\n'
            '  "current_liabilities": [{"year": int, "amount": float}],\n'
            '  "contingent_liabilities": [{"description": str, "amount": float, '
            '"probability": "Low|Medium|High"}],\n'
            '  "related_party_transactions": [{"party_name": str, "relationship": str, '
            '"transaction_type": str, "amount": float, "year": int}]\n'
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

        def _parse_date(s):
            if not s:
                return None
            for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d"):
                try:
                    return datetime.strptime(str(s).strip(), fmt).date()
                except ValueError:
                    continue
            return None

        revenue_data = parsed.get("revenue_data") or []
        ebitda_data = parsed.get("ebitda_data") or []
        total_debt = parsed.get("total_debt") or []
        total_assets = parsed.get("total_assets") or []
        current_assets = parsed.get("current_assets") or []
        current_liabilities = parsed.get("current_liabilities") or []

        # ── Compute ratios deterministically (not left to the LLM) ──
        debt_to_equity = None
        current_ratio = None
        revenue_cagr = None
        ebitda_margin_avg = None

        try:
            sorted_debt = sorted(total_debt, key=lambda x: x.get("year", 0))
            sorted_assets = sorted(total_assets, key=lambda x: x.get("year", 0))
            if sorted_debt and sorted_assets:
                latest_debt = sorted_debt[-1].get("amount")
                latest_assets = sorted_assets[-1].get("amount")
                if latest_debt is not None and latest_assets is not None and (latest_assets - latest_debt) != 0:
                    equity = latest_assets - latest_debt
                    if equity > 0:
                        debt_to_equity = round(latest_debt / equity, 3)
        except Exception:
            pass

        try:
            sorted_ca = sorted(current_assets, key=lambda x: x.get("year", 0))
            sorted_cl = sorted(current_liabilities, key=lambda x: x.get("year", 0))
            if sorted_ca and sorted_cl:
                latest_ca = sorted_ca[-1].get("amount")
                latest_cl = sorted_cl[-1].get("amount")
                if latest_ca is not None and latest_cl:
                    current_ratio = round(latest_ca / latest_cl, 3)
        except Exception:
            pass

        try:
            sorted_rev = sorted(revenue_data, key=lambda x: x.get("year", 0))
            if len(sorted_rev) >= 3:
                first = sorted_rev[-3].get("amount")
                last = sorted_rev[-1].get("amount")
                if first and first > 0 and last is not None:
                    revenue_cagr = round((last / first) ** (1 / 2) - 1, 4)  # 2 periods across 3 years
        except Exception:
            pass

        try:
            margins = [e.get("margin_pct") for e in ebitda_data if e.get("margin_pct") is not None]
            if margins:
                ebitda_margin_avg = round(sum(margins) / len(margins), 2)
        except Exception:
            pass

        existing_res = await session.execute(select(FinancialRiskProfile).where(FinancialRiskProfile.project_id == project_id))
        existing = existing_res.scalar_one_or_none()

        fields = dict(
            analysis_period_from=_parse_date(parsed.get("analysis_period_from")),
            analysis_period_to=_parse_date(parsed.get("analysis_period_to")),
            revenue_data=revenue_data,
            ebitda_data=ebitda_data,
            pat_data=parsed.get("pat_data") or [],
            total_debt=total_debt,
            total_assets=total_assets,
            current_assets=current_assets,
            current_liabilities=current_liabilities,
            contingent_liabilities=parsed.get("contingent_liabilities") or [],
            related_party_transactions=parsed.get("related_party_transactions") or [],
            debt_to_equity=debt_to_equity,
            current_ratio=current_ratio,
            interest_coverage=None,
            revenue_cagr=revenue_cagr,
            ebitda_margin_avg=ebitda_margin_avg,
            extracted_at=datetime.utcnow(),
        )

        if existing:
            for k, v in fields.items():
                setattr(existing, k, v)
            profile = existing
        else:
            profile = FinancialRiskProfile(id=uuid.uuid4(), project_id=project_id, **fields)
            session.add(profile)

        await session.commit()
        res = await session.execute(select(FinancialRiskProfile).where(FinancialRiskProfile.project_id == project_id))
        return res.scalar_one()


async def detect_financial_red_flags(profile_id: uuid.UUID, db=None):
    """
    Deterministic (non-AI) red flag detection against a FinancialRiskProfile's
    already-extracted data, plus keyword scans of project document text for
    auditor resignation / going concern / qualified opinion language.
    Updates profile.red_flags and profile.financial_risk_score.
    """
    from models.clm import async_session
    from models.diligence import DiligenceDocument, FinancialRiskProfile
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        profile_res = await session.execute(select(FinancialRiskProfile).where(FinancialRiskProfile.id == profile_id))
        profile = profile_res.scalar_one_or_none()
        if not profile:
            return []

        flags = []

        def add_flag(flag_type, description, severity, year=None):
            flags.append({
                "flag_type": flag_type,
                "description": description,
                "severity": severity,
                "year_identified": year,
            })

        # c) DecliningRevenue
        if profile.revenue_cagr is not None:
            if profile.revenue_cagr < -0.10:
                add_flag("DecliningRevenue", f"Revenue CAGR of {profile.revenue_cagr:.1%} indicates a critical decline.", "Critical")
            elif profile.revenue_cagr < 0:
                add_flag("DecliningRevenue", f"Revenue CAGR of {profile.revenue_cagr:.1%} indicates a decline.", "High")

        # d) DebtSpike
        debt_sorted = sorted(profile.total_debt or [], key=lambda x: x.get("year", 0))
        for i in range(1, len(debt_sorted)):
            prev, cur = debt_sorted[i - 1], debt_sorted[i]
            if prev.get("amount") and cur.get("amount") and prev["amount"] > 0:
                pct_increase = (cur["amount"] - prev["amount"]) / prev["amount"]
                if pct_increase > 0.5:
                    add_flag("DebtSpike", f"Debt increased {pct_increase:.0%} year-over-year ({prev.get('year')} to {cur.get('year')}).", "High", cur.get("year"))
        if profile.debt_to_equity is not None:
            if profile.debt_to_equity > 5.0:
                add_flag("DebtSpike", f"Debt-to-equity ratio of {profile.debt_to_equity:.2f} is critically high.", "Critical")
            elif profile.debt_to_equity > 3.0:
                add_flag("DebtSpike", f"Debt-to-equity ratio of {profile.debt_to_equity:.2f} is high.", "High")

        # e) NegativeNetWorth
        assets_sorted = sorted(profile.total_assets or [], key=lambda x: x.get("year", 0))
        if debt_sorted and assets_sorted:
            latest_debt = debt_sorted[-1].get("amount")
            latest_assets = assets_sorted[-1].get("amount")
            if latest_debt is not None and latest_assets is not None and latest_assets < latest_debt:
                add_flag("NegativeNetWorth", f"Total assets ({latest_assets:,.0f}) are less than total debt ({latest_debt:,.0f}).", "Critical", debt_sorted[-1].get("year"))

        # f) Low liquidity
        if profile.current_ratio is not None:
            if profile.current_ratio < 0.5:
                add_flag("InventorySpike", f"Current ratio of {profile.current_ratio:.2f} indicates critical liquidity risk.", "Critical")
            elif profile.current_ratio < 1.0:
                add_flag("InventorySpike", f"Current ratio of {profile.current_ratio:.2f} indicates weak liquidity.", "High")

        # g) RelatedPartyExcess
        rpts = profile.related_party_transactions or []
        by_year_rpt = {}
        for t in rpts:
            y = t.get("year")
            by_year_rpt[y] = by_year_rpt.get(y, 0) + (t.get("amount") or 0)
        rev_by_year = {r.get("year"): r.get("amount") for r in (profile.revenue_data or [])}
        for y, rpt_total in by_year_rpt.items():
            rev = rev_by_year.get(y)
            if rev and rev > 0 and (rpt_total / rev) > 0.20:
                add_flag("RelatedPartyExcess", f"Related-party transactions totalled {rpt_total:,.0f} in {y}, over 20% of revenue.", "High", y)

        # i) UnusualTransaction
        for t in rpts:
            if (t.get("amount") or 0) > 100000000:  # > 10 crore
                add_flag("UnusualTransaction", f"Single related-party transaction with {t.get('party_name')} of {t.get('amount'):,.0f} exceeds Rs 10 crore.", "High", t.get("year"))

        # a/b/h) Keyword-scanned flags from the raw document text
        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == profile.project_id))
        documents = docs_res.scalars().all()
        combined_text = ""
        for doc in documents[:8]:
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text += md_text.lower() + "\n"
            except Exception:
                continue

        if re.search(r"resign(ed|ation) as auditor|change of auditor", combined_text):
            add_flag("AuditorResignation", "Document text references an auditor resignation or change of auditor.", "Critical")
        if re.search(r"going concern|material uncertainty|ability to continue as a going concern", combined_text):
            add_flag("GoingConcernWarning", "Document text contains a going concern qualification.", "Critical")
        if re.search(r"qualified opinion|adverse opinion|disclaimer of opinion|emphasis of matter", combined_text):
            add_flag("QualifiedAuditReport", "Document text references a qualified, adverse, or disclaimer audit opinion.", "High")

        # ── Compute financial_risk_score ──
        critical_flags = sum(1 for f in flags if f["severity"] == "Critical")
        high_flags = sum(1 for f in flags if f["severity"] == "High")
        medium_flags = sum(1 for f in flags if f["severity"] == "Medium")

        base = critical_flags * 25 + high_flags * 15 + medium_flags * 8
        if profile.current_ratio is not None and profile.current_ratio < 2:
            base += (100 - profile.current_ratio * 20)
        if profile.debt_to_equity is not None and profile.debt_to_equity > 2:
            base += profile.debt_to_equity * 5
        score = min(max(base, 0), 100)

        profile.red_flags = flags
        profile.financial_risk_score = score
        await session.commit()

        return flags
