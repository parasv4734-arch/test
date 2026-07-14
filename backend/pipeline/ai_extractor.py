import os
import asyncio
import json
import logging
from uuid import UUID
from datetime import date, datetime
from typing import List, Dict, Any, Optional

from groq import AsyncGroq

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
MODEL = "llama-3.3-70b-versatile"

logger = logging.getLogger("lexdocx.pipeline.ai_extractor")


def chunks(lst: list, n: int):
    """Yield successive n-sized chunks from lst."""
    for i in range(0, len(lst), n):
        yield lst[i: i + n]


class AIExtractor:

    def __init__(self):
        self.groq_client = AsyncGroq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

    async def extract_cause_list(
        self,
        text: str,
        pre_parsed: List[Dict[str, Any]],
        court_code: str
    ) -> List[Dict[str, Any]]:
        """
        Uses Groq to fill in gaps in the pre-parsed cause list.
        Sends batches of up to 10 items that are missing case_number or parties.
        """
        if not self.groq_client:
            logger.warning("Groq client not initialised (missing GROQ_API_KEY). Returning pre-parsed items only.")
            return pre_parsed

        unparsed = [
            item for item in pre_parsed
            if not item.get("case_number") or (not item.get("petitioner") and not item.get("respondent"))
        ]
        already_parsed = [
            item for item in pre_parsed
            if item.get("case_number")
        ]

        if not unparsed:
            return already_parsed

        results = list(already_parsed)

        for batch in chunks(unparsed, 10):
            batch_text = "\n---\n".join(item.get("raw_text", "") for item in batch)
            try:
                response = await self.groq_client.chat.completions.create(
                    model=MODEL,
                    messages=[
                        {"role": "system", "content": """You are extracting structured data from Indian court cause lists.
Return ONLY valid JSON array. Each element:
{
  "court_number": integer or null,
  "judge": string or null,
  "bench": string or null,
  "item_number": integer or null,
  "case_number": string or null,
  "case_type": string or null,
  "year": integer or null,
  "petitioner": string or null,
  "respondent": string or null,
  "advocates": [string] or [],
  "next_date": "YYYY-MM-DD" or null,
  "stage": string or null,
  "purpose": string or null
}
Rules:
- case_type: extract WP(C), ARB.P, CRL.A, CS, etc.
- If parties unclear: use null, do not guess
- next_date: convert Indian date formats to YYYY-MM-DD
- Return exactly as many objects as items in input"""},
                        {"role": "user", "content": f"Extract from:\n{batch_text}"}
                    ],
                    response_format={"type": "json_object"},
                    temperature=0.0,
                    max_tokens=4096
                )
                parsed = json.loads(response.choices[0].message.content)
                # Handle both {"items": [...]} and [...] response shapes
                if isinstance(parsed, list):
                    results.extend(parsed)
                elif isinstance(parsed, dict):
                    items = parsed.get("items", parsed.get("data", []))
                    if isinstance(items, list):
                        results.extend(items)
                    else:
                        results.extend([parsed])
            except Exception as e:
                logger.error(f"AI extraction batch failed: {e}")
                results.extend(batch)  # Keep unparsed items rather than losing them

        return results

    async def summarize_order(self, order_text: str, case_number: str) -> Dict[str, Any]:
        """
        Uses Groq to produce a structured AI summary of a court order.
        """
        if not self.groq_client:
            logger.warning("Groq client not initialised. Skipping order summarization.")
            return {}

        try:
            response = await self.groq_client.chat.completions.create(
                model=MODEL,
                messages=[
                    {"role": "system", "content": """You are a senior advocate summarizing a court order.
Return ONLY valid JSON:
{
  "facts": "2-3 sentence background",
  "issues": ["issue 1", "issue 2"],
  "held": "what the court decided",
  "directions": ["direction 1", "direction 2"],
  "next_hearing": "YYYY-MM-DD or null",
  "deadlines": [{"description": "str", "date": "YYYY-MM-DD"}],
  "order_type": "Procedural|Interim|Final|Directions",
  "adjournment": true or false,
  "adjournment_reason": "str or null"
}"""},
                    {"role": "user", "content": f"Summarize this order for {case_number}:\n\n{order_text[:8000]}"}
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
                max_tokens=2048
            )
            return json.loads(response.choices[0].message.content)
        except Exception as e:
            logger.error(f"Order summarization failed for {case_number}: {e}")
            return {}

    async def generate_case_intelligence(
        self,
        case_id: UUID,
        db
    ):
        """
        Loads all Hearings and Orders for a case, computes metrics,
        and generates an AI narrative using Groq.
        Returns a CaseIntelligence instance (not yet committed).
        """
        from sqlalchemy import select
        from models.cause_list import Hearing, CourtOrder, CourtCase, CaseIntelligence
        from datetime import timedelta

        # Load hearings
        hearings_stmt = select(Hearing).where(Hearing.case_id == case_id).order_by(Hearing.hearing_date)
        hearing_res = await db.execute(hearings_stmt)
        hearings = hearing_res.scalars().all()

        # Load orders
        orders_stmt = select(CourtOrder).where(CourtOrder.case_id == case_id)
        orders_res = await db.execute(orders_stmt)
        orders = orders_res.scalars().all()

        # ── Compute metrics ────────────────────────────────────────
        total_hearings = len(hearings)
        total_orders = len(orders)

        hearing_dates = sorted([h.hearing_date for h in hearings if h.hearing_date])
        avg_days_between = None
        if len(hearing_dates) >= 2:
            diffs = [(hearing_dates[i+1] - hearing_dates[i]).days for i in range(len(hearing_dates)-1)]
            avg_days_between = sum(diffs) / len(diffs)

        adjournment_count = sum(1 for h in hearings if h.outcome and "adjourn" in h.outcome.lower())
        interim_order_count = sum(
            1 for o in orders if (o.ai_held and "interim" in o.ai_held.lower())
        )

        last_substantive = None
        for h in reversed(hearings):
            if h.outcome and "adjourn" not in h.outcome.lower():
                last_substantive = h.hearing_date
                break

        # Bench history: group consecutive hearings by judge
        bench_history = []
        if hearings:
            current_judge = hearings[0].judge
            current_bench = hearings[0].bench
            from_date = hearings[0].hearing_date
            for i, h in enumerate(hearings[1:], 1):
                if h.judge != current_judge:
                    bench_history.append({
                        "judge": current_judge,
                        "bench": current_bench,
                        "from_date": str(from_date),
                        "to_date": str(hearings[i-1].hearing_date)
                    })
                    current_judge = h.judge
                    current_bench = h.bench
                    from_date = h.hearing_date
            bench_history.append({
                "judge": current_judge,
                "bench": current_bench,
                "from_date": str(from_date),
                "to_date": str(hearings[-1].hearing_date)
            })

        stage_progression = [
            {"stage": h.stage, "date": str(h.hearing_date)}
            for h in hearings if h.stage
        ]

        # ── AI narrative ─────────────────────────────────────────
        ai_case_summary = None
        ai_current_position = None
        ai_key_directions = []
        ai_risk_assessment = None

        if self.groq_client and total_hearings > 0:
            history_summary = "\n".join([
                f"  - {str(h.hearing_date)}: Stage={h.stage}, Outcome={h.outcome or 'N/A'}"
                for h in hearings[-10:]  # Last 10 hearings
            ])
            orders_summary = "\n".join([
                f"  - {str(o.order_date)}: {o.ai_summary or 'No summary'}"
                for o in orders[-5:]  # Last 5 orders
            ])
            try:
                response = await self.groq_client.chat.completions.create(
                    model=MODEL,
                    messages=[
                        {"role": "system", "content": """You are an advocate analyzing case history.
Return JSON:
{
  "ai_case_summary": "3-4 sentence case overview",
  "ai_current_position": "current stage and what to expect",
  "ai_key_directions": ["direction 1", "direction 2"],
  "ai_risk_assessment": "legal risk assessment"
}"""},
                        {"role": "user", "content": f"""Analyze this case:
Total hearings: {total_hearings}
Adjournments: {adjournment_count}
Recent hearings:
{history_summary}
Recent orders:
{orders_summary}"""}
                    ],
                    response_format={"type": "json_object"},
                    temperature=0.2,
                    max_tokens=1024
                )
                data = json.loads(response.choices[0].message.content)
                ai_case_summary = data.get("ai_case_summary")
                ai_current_position = data.get("ai_current_position")
                ai_key_directions = data.get("ai_key_directions", [])
                ai_risk_assessment = data.get("ai_risk_assessment")
            except Exception as e:
                logger.error(f"CaseIntelligence AI generation failed for case {case_id}: {e}")

        return CaseIntelligence(
            case_id=case_id,
            total_hearings=total_hearings,
            avg_days_between_hearings=avg_days_between,
            total_orders=total_orders,
            adjournment_count=adjournment_count,
            interim_order_count=interim_order_count,
            last_substantive_hearing=last_substantive,
            bench_history=bench_history,
            stage_progression=stage_progression,
            ai_case_summary=ai_case_summary,
            ai_current_position=ai_current_position,
            ai_key_directions=ai_key_directions,
            ai_risk_assessment=ai_risk_assessment,
            computed_at=datetime.utcnow()
        )
