import uuid
import json
import logging
from datetime import datetime

from sqlalchemy.future import select

from core.resilience import groq_retry
from core.config import GROQ_API_KEY
from groq import AsyncGroq

logger = logging.getLogger("lexdocx.regulatory_engine")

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


def _batch(items: list, size: int):
    for i in range(0, len(items), size):
        yield items[i:i + size]


@groq_retry(max_attempts=4, base_delay=2.0)
async def _scan_batch(entity_names: list, combined_text: str) -> list:
    system_prompt = (
        "You are a regulatory compliance expert for Indian corporate law. Scan the "
        "document text for regulatory actions, litigation, penalties, or compliance "
        "failures involving the named entities: " + ", ".join(entity_names) + ". "
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "alerts": [\n'
        "    {\n"
        '      "alert_source": "MCA|SEBI|NCLT|NCLAT|SupremeCourt|HighCourt|RBI|CCI|IBBI|ED|IT|GST|ROC",\n'
        '      "alert_type": "PendingLitigation|RegulatoryPenalty|InsolvencyProceeding|Investigation|'
        'ComplianceFailure|DirectorDisqualification|DefaultNotice|SuspensionOrder|CompoundingOrder|'
        'ContemptProceeding",\n'
        '      "entity_name": str,\n'
        '      "entity_type": "Company|Director|Promoter|RelatedEntity",\n'
        '      "case_number": str or null,\n'
        '      "order_date": "YYYY-MM-DD or null",\n'
        '      "description": str,\n'
        '      "penalty_amount": float or null,\n'
        '      "severity": "Low|Medium|High|Critical",\n'
        '      "status": "Active|Disposed|Appealed|Stayed|Closed",\n'
        '      "page_reference": int or null\n'
        "    }\n"
        "  ]\n"
        "}\n"
        "Severity rules:\n"
        "- Critical: active SEBI debarment, ED attachment, SFIO probe, ongoing CIRP, criminal conviction\n"
        "- High: penalty above Rs 10 lakh, director disqualification under Section 164(2) Companies Act, "
        "RBI cancellation of licence\n"
        "- Medium: compounding order, ROC show cause notice, GST demand, pending litigation\n"
        "- Low: minor compliance delays, filing delays, minor penalties\n"
        "If nothing relevant is found for these entities, return an empty alerts array — do not invent alerts."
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
    return parsed.get("alerts", [])


async def scan_documents_for_regulatory_alerts(project_id: uuid.UUID, db=None):
    """
    Loads the project's CorporateProfile to build an entity list (company + CIN +
    directors + promoter shareholders), scans all project document text for
    regulatory actions/litigation/penalties involving those entities in batches
    of 5, and bulk-inserts RegulatoryAlert rows (replacing prior alerts for this
    project on re-run).
    """
    from models.clm import async_session
    from models.diligence import (
        DiligenceDocument, CorporateProfile, RegulatoryAlert,
        AlertSource, AlertType, RegulatoryEntityType, FourLevelRisk, AlertStatus
    )
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        profile_res = await session.execute(select(CorporateProfile).where(CorporateProfile.project_id == project_id))
        profile = profile_res.scalar_one_or_none()

        entities = []
        if profile:
            if profile.company_name:
                entities.append(profile.company_name)
            for d in (profile.directors or []):
                if d.get("name"):
                    entities.append(d["name"])
            for s in (profile.shareholders or []):
                if s.get("category") == "Promoter" and s.get("name"):
                    entities.append(s["name"])
        entities = list(dict.fromkeys(entities))  # de-dupe, preserve order

        if not entities:
            logger.warning(f"No entities available to scan for project {project_id}; run extract_corporate_profile first.")
            return []

        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()

        combined_text_parts = []
        for doc in documents[:8]:
            try:
                md_text = await ensure_markdown_text(doc, session)
                combined_text_parts.append(f"=== DOCUMENT: {doc.filename} ===\n{md_text[:6000]}")
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for regulatory scan: {e}")
        combined_text = "\n\n".join(combined_text_parts)[:20000]

        if not combined_text:
            return []

        all_alerts_data = []
        for entity_batch in _batch(entities, 5):
            try:
                batch_alerts = await _scan_batch(entity_batch, combined_text)
                all_alerts_data.extend(batch_alerts)
            except Exception as e:
                logger.error(f"Regulatory scan batch failed for entities {entity_batch}: {e}")

        # Replace prior alerts for this project on re-run
        old_res = await session.execute(select(RegulatoryAlert).where(RegulatoryAlert.project_id == project_id))
        for old in old_res.scalars().all():
            await session.delete(old)
        await session.flush()

        saved_alerts = []
        for a in all_alerts_data:
            try:
                source = AlertSource(a.get("alert_source"))
            except Exception:
                source = AlertSource.Custom
            try:
                atype = AlertType(a.get("alert_type"))
            except Exception:
                continue  # skip alerts with unparseable required type
            try:
                etype = RegulatoryEntityType(a.get("entity_type") or "Company")
            except Exception:
                etype = RegulatoryEntityType.Company
            try:
                severity = FourLevelRisk(a.get("severity") or "Low")
            except Exception:
                severity = FourLevelRisk.Low
            try:
                status = AlertStatus(a.get("status") or "Active")
            except Exception:
                status = AlertStatus.Active

            alert = RegulatoryAlert(
                id=uuid.uuid4(),
                project_id=project_id,
                alert_source=source,
                alert_type=atype,
                entity_name=a.get("entity_name") or "Unknown",
                entity_type=etype,
                case_number=a.get("case_number"),
                order_date=_parse_date(a.get("order_date")),
                description=a.get("description") or "",
                penalty_amount=a.get("penalty_amount"),
                severity=severity,
                status=status,
                verified=False,
                created_at=datetime.utcnow(),
            )
            session.add(alert)
            saved_alerts.append(alert)

        await session.commit()
        return saved_alerts


async def build_regulatory_summary(project_id: uuid.UUID, db=None) -> dict:
    """
    Groups this project's RegulatoryAlert rows by source/severity/entity_type
    and computes a 0-100 regulatory_risk_score.
    """
    from models.clm import async_session
    from models.diligence import RegulatoryAlert

    async with async_session() as session:
        res = await session.execute(select(RegulatoryAlert).where(RegulatoryAlert.project_id == project_id))
        alerts = res.scalars().all()

        alerts_by_source: dict = {}
        director_flags = []
        company_flags = []
        critical_alerts = []

        base = 0.0
        for alert in alerts:
            sev = alert.severity.value if hasattr(alert.severity, "value") else str(alert.severity)
            src = alert.alert_source.value if hasattr(alert.alert_source, "value") else str(alert.alert_source)
            etype = alert.entity_type.value if hasattr(alert.entity_type, "value") else str(alert.entity_type)

            alerts_by_source.setdefault(src, []).append({
                "id": str(alert.id),
                "entity_name": alert.entity_name,
                "alert_type": alert.alert_type.value if hasattr(alert.alert_type, "value") else str(alert.alert_type),
                "severity": sev,
                "description": alert.description,
            })

            if etype == "Director":
                director_flags.append(alert.entity_name)
            elif etype == "Company":
                company_flags.append(alert.entity_name)

            if sev == "Critical":
                base += 25
                critical_alerts.append(alert)
            elif sev == "High":
                base += 15
            elif sev == "Medium":
                base += 8
            elif sev == "Low":
                base += 3

        score = min(base, 100.0)

        return {
            "alerts_by_source": alerts_by_source,
            "score": score,
            "critical_alerts": [
                {"id": str(a.id), "entity_name": a.entity_name, "description": a.description}
                for a in critical_alerts
            ],
            "director_flags": list(dict.fromkeys(director_flags)),
            "company_flags": list(dict.fromkeys(company_flags)),
            "total_alerts": len(alerts),
        }
