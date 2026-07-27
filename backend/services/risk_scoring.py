import uuid
import logging
from datetime import datetime

from sqlalchemy.future import select
from sqlalchemy import func

logger = logging.getLogger("lexdocx.risk_scoring")


async def compute_full_scorecard(project_id: uuid.UUID, db=None):
    """
    Pulls component scores from every other engine's already-persisted output
    (contract risk from DiscoveredRiskItem, regulatory from
    regulatory_engine.build_regulatory_summary, financial from
    FinancialRiskProfile, corporate from ShareAllotmentRecord flags), computes
    the weighted composite, and upserts a RiskScoreCard row for the project.
    """
    from models.clm import async_session
    from models.diligence import (
        DiligenceDocument, DiscoveredRiskItem, ShareAllotmentRecord, FinancialRiskProfile,
        RiskScoreCard, RiskClassification, AllotmentFlagType
    )
    from services.regulatory_engine import build_regulatory_summary

    async with async_session() as session:
        # ── CONTRACT RISK (30%) ──
        doc_ids_res = await session.execute(select(DiligenceDocument.id).where(DiligenceDocument.project_id == project_id))
        doc_ids = [row[0] for row in doc_ids_res.all()]

        critical_count = high_count = medium_count = low_count = 0
        if doc_ids:
            risks_res = await session.execute(select(DiscoveredRiskItem).where(DiscoveredRiskItem.document_id.in_(doc_ids)))
            risks = risks_res.scalars().all()
            for r in risks:
                sev = r.severity.value if hasattr(r.severity, "value") else str(r.severity)
                if sev == "Critical":
                    critical_count += 1
                elif sev == "Medium":
                    medium_count += 1
                else:
                    low_count += 1

        contract_risk = min(critical_count * 20 + high_count * 12 + medium_count * 5 + low_count * 2, 100)

        # ── REGULATORY RISK (25%) ──
        reg_summary = await build_regulatory_summary(project_id, db=None)
        regulatory_risk = reg_summary.get("score", 0.0)

        # add regulatory-derived counts into the overall severity tallies
        # (RegulatoryAlert severities map onto the same 4-level scale used elsewhere)
        from models.diligence import RegulatoryAlert
        reg_alerts_res = await session.execute(select(RegulatoryAlert).where(RegulatoryAlert.project_id == project_id))
        for a in reg_alerts_res.scalars().all():
            sev = a.severity.value if hasattr(a.severity, "value") else str(a.severity)
            if sev == "Critical":
                critical_count += 1
            elif sev == "High":
                high_count += 1
            elif sev == "Medium":
                medium_count += 1
            else:
                low_count += 1

        # ── FINANCIAL RISK (25%) ──
        fin_res = await session.execute(select(FinancialRiskProfile).where(FinancialRiskProfile.project_id == project_id))
        fin_profile = fin_res.scalar_one_or_none()
        financial_risk = (fin_profile.financial_risk_score if fin_profile and fin_profile.financial_risk_score is not None else 0.0)
        if fin_profile:
            for f in (fin_profile.red_flags or []):
                sev = f.get("severity")
                if sev == "Critical":
                    critical_count += 1
                elif sev == "High":
                    high_count += 1
                elif sev == "Medium":
                    medium_count += 1
                else:
                    low_count += 1

        # ── CORPORATE RISK (20%) ──
        allot_res = await session.execute(select(ShareAllotmentRecord).where(ShareAllotmentRecord.project_id == project_id))
        allotments = allot_res.scalars().all()
        irregular = sum(1 for a in allotments if a.flag_type == AllotmentFlagType.IrregularAllotment)
        missing_approval = sum(1 for a in allotments if a.flag_type == AllotmentFlagType.MissingApproval)
        related_party = sum(1 for a in allotments if a.flag_type == AllotmentFlagType.RelatedPartyAllotment)
        corporate_risk = min(irregular * 15 + missing_approval * 10 + related_party * 8, 100)
        if irregular or missing_approval:
            high_count += irregular + missing_approval
        if related_party:
            medium_count += related_party

        # ── WEIGHTED COMPOSITE ──
        overall_risk_score = (
            contract_risk * 0.30 +
            regulatory_risk * 0.25 +
            financial_risk * 0.25 +
            corporate_risk * 0.20
        )

        if overall_risk_score >= 75:
            classification = RiskClassification.CriticalRisk
        elif overall_risk_score >= 50:
            classification = RiskClassification.HighRisk
        elif overall_risk_score >= 25:
            classification = RiskClassification.ModerateRisk
        else:
            classification = RiskClassification.LowRisk

        legal_impact = regulatory_risk * 0.5 + contract_risk * 0.5
        financial_impact = financial_risk * 0.6 + corporate_risk * 0.4
        operational_impact = corporate_risk * 0.5 + regulatory_risk * 0.5

        # ── CONFIDENCE ──
        all_docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        all_docs = all_docs_res.scalars().all()

        expected_doc_types = 10
        category_keywords = {
            "moa_aoa": ["moa", "aoa", "memorandum", "articles"],
            "financials": ["balance sheet", "p&l", "financial statement", "annual report"],
            "contracts": ["agreement", "contract", "mou"],
            "board_resolutions": ["board resolution"],
            "register_of_members": ["register of members"],
            "auditor_report": ["auditor report", "audit report"],
            "litigation": ["litigation", "suit", "petition", "case"],
            "bank_statements": ["bank statement"],
            "tax_returns": ["tax return", "gstr", "itr"],
        }
        found_categories = set()
        for doc in all_docs:
            fname = (doc.filename or "").lower()
            for cat, kws in category_keywords.items():
                if any(k in fname for k in kws):
                    found_categories.add(cat)
        actual_doc_types = len(found_categories) if found_categories else min(len(all_docs), 1)
        data_completeness = min((actual_doc_types / expected_doc_types) * 100, 100.0)

        ocr_docs = [d for d in all_docs if (d.document_type or "") == "Scanned"]
        ocr_ratio = (len(ocr_docs) / len(all_docs)) if all_docs else 0.0
        overall_confidence = data_completeness * 0.7 + (1 - ocr_ratio * 0.3) * 100 * 0.3

        # ── PERSIST ──
        existing_res = await session.execute(select(RiskScoreCard).where(RiskScoreCard.project_id == project_id))
        existing = existing_res.scalar_one_or_none()

        fields = dict(
            contract_risk_score=contract_risk,
            regulatory_risk_score=regulatory_risk,
            financial_risk_score=financial_risk,
            corporate_risk_score=corporate_risk,
            overall_risk_score=overall_risk_score,
            risk_classification=classification,
            legal_impact_score=legal_impact,
            financial_impact_score=financial_impact,
            operational_impact_score=operational_impact,
            critical_count=critical_count,
            high_count=high_count,
            medium_count=medium_count,
            low_count=low_count,
            overall_confidence=round(overall_confidence, 2),
            data_completeness=round(data_completeness, 2),
            computed_at=datetime.utcnow(),
            computation_notes=(
                f"Computed from {len(all_docs)} document(s) across {actual_doc_types}/{expected_doc_types} "
                f"expected categories."
            ),
        )

        if existing:
            for k, v in fields.items():
                setattr(existing, k, v)
            scorecard = existing
        else:
            scorecard = RiskScoreCard(id=uuid.uuid4(), project_id=project_id, **fields)
            session.add(scorecard)

        await session.commit()
        res = await session.execute(select(RiskScoreCard).where(RiskScoreCard.project_id == project_id))
        return res.scalar_one()
