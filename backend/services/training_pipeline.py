import os
import re
import json
import uuid
import logging
from datetime import datetime
from typing import List, Dict, Any, Optional

from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession
from groq import AsyncGroq

from models.legal_research import (
    TrainingDataset, TrainingPair, ResearchSession, ResearchMessage,
    ResearchOutput, TrainingFeedback, LegalKnowledgeBase, QualityLabel,
    DatasetStatus, ExportFormat, MessageRole, EntryType
)

logger = logging.getLogger("lexdocx.services.training_pipeline")

GROQ_API_KEY = "gsk_YOUR_GROQ_API_KEY_HERE"
MODEL = "llama-3.3-70b-versatile"
groq_client = AsyncGroq(api_key=GROQ_API_KEY)


class TrainingPipelineService:

    @classmethod
    async def generate_pairs_from_session(cls, session_id: uuid.UUID, dataset_id: uuid.UUID, db: AsyncSession) -> List[TrainingPair]:
        """Converts user-assistant message pairs of a session into TrainingPair instances."""
        # 1. Fetch dataset
        dq = select(TrainingDataset).where(TrainingDataset.id == dataset_id)
        dres = await db.execute(dq)
        dataset = dres.scalar_one_or_none()
        if not dataset:
            raise ValueError("Training dataset not found")

        # 2. Fetch session messages
        mq = select(ResearchMessage).where(ResearchMessage.session_id == session_id).order_by(ResearchMessage.sequence_number.asc())
        mres = await db.execute(mq)
        messages = list(mres.scalars().all())

        # Group into pairs (User query -> Assistant response)
        pairs_to_create = []
        for i in range(len(messages) - 1):
            user_msg = messages[i]
            assistant_msg = messages[i+1]

            if user_msg.role == MessageRole.User and assistant_msg.role == MessageRole.Assistant:
                instruction = user_msg.content
                response = assistant_msg.content
                attached_doc_id = user_msg.attached_document_id

                # Fetch ResearchOutput linked to assistant message
                oq = select(ResearchOutput).where(ResearchOutput.message_id == assistant_msg.id)
                ores = await db.execute(oq)
                output = ores.scalar_one_or_none()

                feedback = None
                if output:
                    fq = select(TrainingFeedback).where(TrainingFeedback.output_id == output.id)
                    fres = await db.execute(fq)
                    feedback = fres.scalar_one_or_none()

                # Determine Quality Label
                quality_label = QualityLabel.Silver
                if feedback:
                    if feedback.accuracy_rating >= 4 and feedback.citation_correct:
                        quality_label = QualityLabel.Gold
                    elif feedback.accuracy_rating <= 2:
                        quality_label = QualityLabel.Bronze
                    
                    if feedback.added_annotations:
                        # Use corrected version if available
                        response = feedback.added_annotations
                        quality_label = QualityLabel.Gold
                        
                    feedback.added_to_dataset = True

                # Build context block (attached document + injected KB if applicable)
                context_parts = []
                if attached_doc_id:
                    from models.legal_research import DocumentChunk
                    cq = select(DocumentChunk).where(DocumentChunk.document_id == attached_doc_id).order_by(DocumentChunk.chunk_index)
                    cres = await db.execute(cq)
                    chunks = cres.scalars().all()
                    if chunks:
                        # Cap it to avoid token explosion
                        doc_text = "\n".join([ch.content for ch in chunks])[:6000]
                        context_parts.append(f"ATTACHED DOCUMENT CONTEXT:\n{doc_text}")

                # Find injected KB context from the user message if it has a preceding context
                # (Normally the system prompt or message injection is tracked)
                context_str = "\n\n".join(context_parts) if context_parts else None

                pair = TrainingPair(
                    id=uuid.uuid4(),
                    dataset_id=dataset_id,
                    source_session_id=session_id,
                    source_output_id=output.id if output else None,
                    source_feedback_id=feedback.id if feedback else None,
                    instruction=instruction,
                    context=context_str,
                    response=response,
                    quality_label=quality_label,
                    is_approved=False
                )
                db.add(pair)
                pairs_to_create.append(pair)

        if pairs_to_create:
            dataset.total_pairs += len(pairs_to_create)
            await db.commit()

        return pairs_to_create

    @classmethod
    async def generate_pairs_from_kb(cls, dataset_id: uuid.UUID, area_of_law: str, db: AsyncSession) -> List[TrainingPair]:
        """Generates synthetic fine-tuning pairs using Groq from approved KB entries of a specific area."""
        # 1. Fetch dataset
        dq = select(TrainingDataset).where(TrainingDataset.id == dataset_id)
        dres = await db.execute(dq)
        dataset = dres.scalar_one_or_none()
        if not dataset:
            raise ValueError("Training dataset not found")

        # 2. Fetch approved KB entries
        kb_q = select(LegalKnowledgeBase).where(
            LegalKnowledgeBase.area_of_law == area_of_law,
            LegalKnowledgeBase.training_approved == True
        )
        kb_res = await db.execute(kb_q)
        kb_entries = list(kb_res.scalars().all())

        if not kb_entries:
            raise ValueError(f"No training approved KB entries found for area of law: {area_of_law}")

        pairs_created = []
        for entry in kb_entries:
            system_prompt = (
                "Generate 3 realistic legal research question-answer pairs based on this case law entry. "
                "Each pair should reflect how a practicing Indian lawyer would query this precedent. "
                "Return ONLY a valid JSON object matching this schema. Do not include markdown wraps like ```json in the output. "
                "{\n"
                "  \"pairs\": [\n"
                "    {\n"
                "      \"instruction\": \"realistic lawyer query\",\n"
                "      \"context\": \"relevant statutory context or null\",\n"
                "      \"response\": \"complete structured legal answer citing this case with full citation, ratio, and application following Indian legal format\"\n"
                "    }\n"
                "  ]\n"
                "}"
            )

            entry_dict = {
                "title": entry.title,
                "citation": entry.citation,
                "court": entry.court,
                "date_of_judgment": str(entry.date_of_judgment) if entry.date_of_judgment else None,
                "area_of_law": entry.area_of_law,
                "headnotes": entry.headnotes,
                "ratio_decidendi": entry.ratio_decidendi,
                "statutory_provisions": entry.statutory_provisions,
                "key_principles": entry.key_principles
            }

            try:
                response = await groq_client.chat.completions.create(
                    model=MODEL,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": json.dumps(entry_dict)}
                    ],
                    temperature=0.2,
                    max_tokens=4096,
                    stream=False
                )
                raw_res = response.choices[0].message.content or ""
                raw_res = re.sub(r"^```[a-zA-Z]*\s*", "", raw_res, flags=re.MULTILINE)
                raw_res = re.sub(r"\s*```$", "", raw_res, flags=re.MULTILINE).strip()

                generated = json.loads(raw_res)
                for p_data in generated.get("pairs", []):
                    pair = TrainingPair(
                        id=uuid.uuid4(),
                        dataset_id=dataset_id,
                        instruction=p_data["instruction"],
                        context=p_data.get("context"),
                        response=p_data["response"],
                        quality_label=QualityLabel.Silver,
                        is_approved=False
                    )
                    db.add(pair)
                    pairs_created.append(pair)
            except Exception as e:
                logger.error(f"Failed to generate synthetic pairs for KB entry {entry.id}: {str(e)}")

        if pairs_created:
            dataset.total_pairs += len(pairs_created)
            await db.commit()

        return pairs_created

    @classmethod
    async def review_pair(cls, pair_id: uuid.UUID, reviewer_user: Any, action: str, correction: Optional[str] = None, rejection_reason: Optional[str] = None, db: AsyncSession = None) -> TrainingPair:
        """Approve or reject a training pair with optional corrections."""
        q = select(TrainingPair).where(TrainingPair.id == pair_id)
        res = await db.execute(q)
        pair = res.scalar_one_or_none()
        if not pair:
            raise ValueError("Training pair not found")

        # Load dataset to increment approved pairs
        dq = select(TrainingDataset).where(TrainingDataset.id == pair.dataset_id)
        dres = await db.execute(dq)
        dataset = dres.scalar_one_or_none()

        if action == "approve":
            if correction:
                pair.response = correction
                pair.quality_label = QualityLabel.Gold
            
            # If not previously approved, increment approved_pairs
            if not pair.is_approved:
                pair.is_approved = True
                if dataset:
                    dataset.approved_pairs += 1
            
            pair.approved_by = reviewer_user.id
            pair.rejection_reason = None

        elif action == "reject":
            if pair.is_approved:
                pair.is_approved = False
                if dataset and dataset.approved_pairs > 0:
                    dataset.approved_pairs -= 1

            pair.approved_by = None
            pair.rejection_reason = rejection_reason

        await db.commit()
        return pair

    @classmethod
    async def export_dataset(cls, dataset_id: uuid.UUID, export_format: str, db: AsyncSession) -> str:
        """Exports approved training pairs to JSONL, Alpaca, or ShareGPT format and saves to local disk."""
        dq = select(TrainingDataset).where(TrainingDataset.id == dataset_id)
        dres = await db.execute(dq)
        dataset = dres.scalar_one_or_none()
        if not dataset:
            raise ValueError("Training dataset not found")

        pq = select(TrainingPair).where(
            TrainingPair.dataset_id == dataset_id,
            TrainingPair.is_approved == True
        )
        pres = await db.execute(pq)
        approved_pairs = list(pres.scalars().all())

        if not approved_pairs:
            raise ValueError("No approved pairs in this dataset to export")

        workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        export_dir = os.path.join(workspace_root, "media", "training", str(dataset_id))
        os.makedirs(export_dir, exist_ok=True)

        file_name = f"dataset_{export_format.lower()}_{uuid.uuid4().hex[:6]}.jsonl"
        file_path = os.path.join(export_dir, file_name)

        with open(file_path, "w", encoding="utf-8") as f:
            for pair in approved_pairs:
                if export_format == "Alpaca":
                    item = {
                        "instruction": pair.instruction,
                        "input": pair.context or "",
                        "output": pair.response
                    }
                    f.write(json.dumps(item, ensure_ascii=False) + "\n")

                elif export_format == "ShareGPT":
                    item = {
                        "conversations": [
                            {"from": "human", "value": pair.instruction},
                            {"from": "gpt", "value": pair.response}
                        ]
                    }
                    f.write(json.dumps(item, ensure_ascii=False) + "\n")

                else:  # JSONL default fine-tuning format
                    # Simple heuristic citation check
                    has_citations = bool(re.search(r'\((\d{4})\)\s+(\d+)\s+SCC\s+(\d+)', pair.response))
                    item = {
                        "instruction": pair.instruction,
                        "context": pair.context or "",
                        "response": pair.response,
                        "quality": pair.quality_label.value if hasattr(pair.quality_label, 'value') else str(pair.quality_label),
                        "metadata": {
                            "has_citations": has_citations
                        }
                    }
                    f.write(json.dumps(item, ensure_ascii=False) + "\n")

        # Update dataset stats
        dataset.status = DatasetStatus.Exported
        dataset.exported_at = datetime.utcnow()
        dataset.export_format = ExportFormat(export_format)
        # Store relative file path
        dataset.file_path = f"/media/training/{dataset_id}/{file_name}"
        await db.commit()

        return dataset.file_path

    @classmethod
    async def compute_quality_score(cls, entry_id: uuid.UUID, db: AsyncSession) -> float:
        """Computes and updates quality score for a knowledge base entry."""
        q = select(LegalKnowledgeBase).where(LegalKnowledgeBase.id == entry_id)
        res = await db.execute(q)
        entry = res.scalar_one_or_none()
        if not entry:
            raise ValueError("Knowledge base entry not found")

        score = 0.0
        # 1. Verification
        if entry.is_verified:
            score += 3.0
        # 2. Approved for training
        if entry.training_approved:
            score += 2.0
        # 3. Usage count contribution (capped at 1.0)
        score += min(entry.usage_count * 0.1, 1.0)

        # 4. Accuracy feedback ratings from outputs referencing this entry
        # Join LegalKnowledgeBase -> ResearchOutput (we check by checking title keyword in outputs markdown_content)
        # Let's query feedback linked to outputs containing the citation of this entry
        if entry.citation:
            oq = select(func.avg(TrainingFeedback.accuracy_rating)).select_from(TrainingFeedback).join(ResearchOutput).where(
                ResearchOutput.markdown_content.ilike(f"%{entry.citation}%")
            )
            ores = await db.execute(oq)
            avg_rating = ores.scalar()
            if avg_rating is not None:
                # Scale 1-5 rating to 0-2.0
                score += (avg_rating / 5.0) * 2.0

            # 5. Citation correctness in feedback
            cq = select(func.count(TrainingFeedback.id)).select_from(TrainingFeedback).join(ResearchOutput).where(
                ResearchOutput.markdown_content.ilike(f"%{entry.citation}%"),
                TrainingFeedback.citation_correct == True
            )
            cres = await db.execute(cq)
            corr_count = cres.scalar() or 0
            if corr_count > 0:
                score += 2.0

        score = min(score, 10.0)
        entry.quality_score = score
        await db.commit()
        return score
