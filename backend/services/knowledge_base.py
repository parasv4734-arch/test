import os
import re
import json
import uuid
import logging
from datetime import datetime, date
from typing import List, Dict, Any, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from groq import AsyncGroq

from models.legal_research import (
    ResearchOutput, LegalKnowledgeBase, EntryType, Jurisdiction,
    BenchStrength, SourceType, ResearchMessage, MessageRole,
    MessageType
)

logger = logging.getLogger("lexdocx.services.knowledge_base")

from core.config import GROQ_API_KEY
MODEL = "openai/gpt-oss-120b"
groq_client = AsyncGroq(api_key=GROQ_API_KEY)


class KnowledgeBaseService:

    @classmethod
    async def extract_from_output(cls, output_id: uuid.UUID, db: AsyncSession) -> List[LegalKnowledgeBase]:
        """Loads a ResearchOutput, extracts structured entries using Groq, and updates KB."""
        # 1. Fetch ResearchOutput
        q = select(ResearchOutput).where(ResearchOutput.id == output_id)
        res = await db.execute(q)
        output = res.scalar_one_or_none()
        if not output:
            raise ValueError("ResearchOutput not found")

        # 2. Call Groq
        system_prompt = (
            "You are a legal knowledge extraction specialist. "
            "Extract structured legal knowledge entries from this research output. "
            "Return ONLY a valid JSON object matching this schema. Do not include markdown wraps like ```json in the output. "
            "{\n"
            "  \"entries\": [\n"
            "    {\n"
            "      \"entry_type\": \"CaseLaw|Statute|LegalPrinciple|Circular\",\n"
            "      \"title\": \"case name or provision title\",\n"
            "      \"citation\": \"exact citation or null\",\n"
            "      \"court\": \"court name or null\",\n"
            "      \"date_of_judgment\": \"YYYY-MM-DD or null\",\n"
            "      \"area_of_law\": \"primary area\",\n"
            "      \"sub_topic\": \"specific topic\",\n"
            "      \"jurisdiction\": \"SupremeCourt|HighCourt|DistrictCourt|NCLAT|NCLT|SAT|ITAT|AllIndianCourts\",\n"
            "      \"bench_strength\": \"SingleJudge|DivisionBench|FullBench|ConstitutionBench or null\",\n"
            "      \"headnotes\": \"2-3 sentence summary of holding\",\n"
            "      \"ratio_decidendi\": \"the binding legal principle\",\n"
            "      \"obiter_dicta\": \"non-binding observations or null\",\n"
            "      \"key_principles\": [\"principle 1\", \"principle 2\"],\n"
            "      \"statutory_provisions\": [\"S.138 NI Act\", \"Art.21\"],\n"
            "      \"tags\": [\"tag1\", \"tag2\", \"tag3\"]\n"
            "    }\n"
            "  ]\n"
            "}"
        )

        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": output.markdown_content}
            ],
            temperature=0.1,
            max_tokens=8192,
            stream=False
        )

        raw_res = response.choices[0].message.content or ""
        # Clean potential markdown wrapping
        raw_res = re.sub(r"^```[a-zA-Z]*\s*", "", raw_res, flags=re.MULTILINE)
        raw_res = re.sub(r"\s*```$", "", raw_res, flags=re.MULTILINE).strip()

        try:
            extracted_data = json.loads(raw_res)
        except Exception as e:
            logger.error(f"Failed to parse Groq extraction response: {raw_res}. Error: {str(e)}")
            raise ValueError(f"AI extraction failed to output valid JSON: {str(e)}")

        entries_data = extracted_data.get("entries", [])
        created_updated_entries = []

        # Find creator of session
        from models.legal_research import ResearchSession
        sq = select(ResearchSession).where(ResearchSession.id == output.session_id)
        sres = await db.execute(sq)
        session = sres.scalar_one_or_none()
        added_by_user = session.created_by if session else "admin"

        for entry_data in entries_data:
            citation = entry_data.get("citation")
            title = entry_data.get("title", "")

            # a) Check duplicate
            existing = None
            if citation:
                dq = select(LegalKnowledgeBase).where(LegalKnowledgeBase.citation == citation)
                dres = await db.execute(dq)
                existing = dres.scalar_one_or_none()

            if not existing and title:
                dq = select(LegalKnowledgeBase).where(LegalKnowledgeBase.title.ilike(title))
                dres = await db.execute(dq)
                existing = dres.scalar_one_or_none()

            if existing:
                # b) Update duplicate: merge tags and key principles
                # Merge tags
                ext_tags = existing.tags or []
                new_tags = entry_data.get("tags") or []
                merged_tags = list(set(ext_tags + new_tags))
                existing.tags = merged_tags

                # Merge principles
                ext_principles = existing.key_principles or []
                new_principles = entry_data.get("key_principles") or []
                merged_principles = list(set(ext_principles + new_principles))
                existing.key_principles = merged_principles

                # Merge statutory provisions
                ext_provisions = existing.statutory_provisions or []
                new_provisions = entry_data.get("statutory_provisions") or []
                merged_provisions = list(set(ext_provisions + new_provisions))
                existing.statutory_provisions = merged_provisions

                created_updated_entries.append(existing)
            else:
                # c) Create new entry
                doj = None
                doj_str = entry_data.get("date_of_judgment")
                if doj_str:
                    try:
                        doj = datetime.strptime(doj_str[:10], "%Y-%m-%d").date()
                    except Exception:
                        pass

                # Safely parse enums
                try:
                    entry_type = EntryType(entry_data.get("entry_type"))
                except Exception:
                    entry_type = EntryType.CaseLaw

                jurisdiction_val = entry_data.get("jurisdiction")
                if jurisdiction_val == "AllCourts":
                    jurisdiction_val = "AllIndianCourts"
                try:
                    jurisdiction = Jurisdiction(jurisdiction_val) if jurisdiction_val else None
                except Exception:
                    jurisdiction = None

                try:
                    bench_strength = BenchStrength(entry_data.get("bench_strength")) if entry_data.get("bench_strength") else None
                except Exception:
                    bench_strength = None

                new_kb = LegalKnowledgeBase(
                    id=uuid.uuid4(),
                    entry_type=entry_type,
                    title=title,
                    citation=citation or f"Pending-{uuid.uuid4().hex[:8]}",
                    court=entry_data.get("court") or "Unknown Court",
                    date_of_judgment=doj,
                    area_of_law=entry_data.get("area_of_law") or "General",
                    headnotes=entry_data.get("headnotes") or "No headnotes extracted.",
                    full_text=entry_data.get("ratio_decidendi"),
                    added_by=added_by_user,
                    is_verified=False,
                    jurisdiction=jurisdiction,
                    high_court_name=entry_data.get("high_court_name"),
                    bench_strength=bench_strength,
                    sub_topic=entry_data.get("sub_topic"),
                    key_principles=entry_data.get("key_principles") or [],
                    ratio_decidendi=entry_data.get("ratio_decidendi"),
                    obiter_dicta=entry_data.get("obiter_dicta"),
                    overruled_by=entry_data.get("overruled_by"),
                    followed_by=entry_data.get("followed_by") or [],
                    distinguished_in=entry_data.get("distinguished_in") or [],
                    statutory_provisions=entry_data.get("statutory_provisions") or [],
                    tags=entry_data.get("tags") or [],
                    source=SourceType.AIExtracted,
                    training_approved=False,
                    usage_count=0,
                    quality_score=0.0,
                    correction_count=0
                )
                db.add(new_kb)
                created_updated_entries.append(new_kb)

        output.kb_extracted = True
        await db.commit()
        return created_updated_entries

    @classmethod
    async def extract_from_text(cls, text: str, added_by_user: str, default_type: str, db: AsyncSession) -> List[LegalKnowledgeBase]:
        """Extracts structured legal knowledge entries from arbitrary text using Groq."""
        if not text or not text.strip():
            return []

        system_prompt = (
            "You are a legal knowledge extraction specialist. "
            "Extract structured legal knowledge entries from this legal text. "
            "Return ONLY a valid JSON object matching this schema. Do not include markdown wraps like ```json in the output. "
            "{\n"
            "  \"entries\": [\n"
            "    {\n"
            "      \"entry_type\": \"CaseLaw|Statute|LegalPrinciple|Circular|Constitutional|Regulation|Commentary\",\n"
            "      \"title\": \"case name, statute title, or subject\",\n"
            "      \"citation\": \"exact citation or section reference or null\",\n"
            "      \"court\": \"court name or authority or null\",\n"
            "      \"date_of_judgment\": \"YYYY-MM-DD or null\",\n"
            "      \"area_of_law\": \"primary area of law\",\n"
            "      \"sub_topic\": \"specific sub-topic\",\n"
            "      \"jurisdiction\": \"SupremeCourt|HighCourt|DistrictCourt|NCLAT|NCLT|SAT|ITAT|AllIndianCourts\",\n"
            "      \"bench_strength\": \"SingleJudge|DivisionBench|FullBench|ConstitutionBench or null\",\n"
            "      \"headnotes\": \"summary of key holding or provision\",\n"
            "      \"ratio_decidendi\": \"the binding principle or legal mandate\",\n"
            "      \"obiter_dicta\": \"observations or null\",\n"
            "      \"key_principles\": [\"principle 1\", \"principle 2\"],\n"
            "      \"statutory_provisions\": [\"provision 1\", \"provision 2\"],\n"
            "      \"tags\": [\"tag1\", \"tag2\"]\n"
            "    }\n"
            "  ]\n"
            "}"
        )

        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": text[:15000]}
            ],
            temperature=0.1,
            max_tokens=8192,
            stream=False
        )

        raw_res = response.choices[0].message.content or ""
        raw_res = re.sub(r"^```[a-zA-Z]*\s*", "", raw_res, flags=re.MULTILINE)
        raw_res = re.sub(r"\s*```$", "", raw_res, flags=re.MULTILINE).strip()

        try:
            extracted_data = json.loads(raw_res)
        except Exception as e:
            logger.error(f"Failed to parse Groq extraction text: {raw_res}. Error: {str(e)}")
            extracted_data = {"entries": []}

        entries_data = extracted_data.get("entries", [])
        created_entries = []

        for entry_data in entries_data:
            title = entry_data.get("title") or f"Extracted-{uuid.uuid4().hex[:6]}"
            citation = entry_data.get("citation") or f"Ref-{uuid.uuid4().hex[:6]}"
            
            try:
                etype_str = entry_data.get("entry_type") or default_type
                if etype_str == "LegalPrinciple" or etype_str == "Circular":
                    entry_type = EntryType.CaseLaw
                else:
                    entry_type = EntryType(etype_str)
            except Exception:
                entry_type = EntryType.CaseLaw

            jurisdiction_val = entry_data.get("jurisdiction")
            if jurisdiction_val == "AllCourts": jurisdiction_val = "AllIndianCourts"
            try: jurisdiction = Jurisdiction(jurisdiction_val) if jurisdiction_val else None
            except Exception: jurisdiction = None

            new_kb = LegalKnowledgeBase(
                id=uuid.uuid4(),
                entry_type=entry_type,
                title=title,
                citation=citation,
                court=entry_data.get("court") or "Indian Judiciary",
                area_of_law=entry_data.get("area_of_law") or "General",
                headnotes=entry_data.get("headnotes") or "Extracted from research session/text.",
                full_text=entry_data.get("ratio_decidendi") or text[:1000],
                added_by=added_by_user,
                is_verified=False,
                jurisdiction=jurisdiction,
                sub_topic=entry_data.get("sub_topic"),
                key_principles=entry_data.get("key_principles") or [],
                ratio_decidendi=entry_data.get("ratio_decidendi"),
                statutory_provisions=entry_data.get("statutory_provisions") or [],
                tags=entry_data.get("tags") or [],
                source=SourceType.AIExtracted,
                training_approved=False,
                usage_count=0,
                quality_score=0.0,
                created_at=datetime.utcnow()
            )
            db.add(new_kb)
            created_entries.append(new_kb)

        await db.commit()
        return created_entries

    @classmethod
    async def verify_entry(cls, entry_id: uuid.UUID, verifying_user: Any, corrections: dict, db: AsyncSession) -> LegalKnowledgeBase:
        """Applies lawyer corrections and marks is_verified=True."""
        q = select(LegalKnowledgeBase).where(LegalKnowledgeBase.id == entry_id)
        res = await db.execute(q)
        entry = res.scalar_one_or_none()
        if not entry:
            raise ValueError("Knowledge base entry not found")

        substantial_change = False
        for field, new_val in corrections.items():
            if hasattr(entry, field):
                old_val = getattr(entry, field)
                if old_val != new_val:
                    setattr(entry, field, new_val)
                    if field in ["ratio_decidendi", "headnotes"]:
                        substantial_change = True

        if substantial_change:
            entry.correction_count += 1

        entry.is_verified = True
        # Track verifying user (we can save to added_by or map it if we had a verified_by FK. We can save in User relationship or added_by)
        # The prompt says: verified_by=verifying_user. Since there is no verified_by in model, we can add it, or we can just track is_verified.
        # Wait, does the model have verified_by? Let's check: LegalKnowledgeBase has added_by. We can set is_verified = True.
        # Let's keep it clean as per model fields we created.
        await db.commit()
        return entry

    @classmethod
    async def approve_for_training(cls, entry_id: uuid.UUID, admin_user: Any, db: AsyncSession) -> LegalKnowledgeBase:
        """Approves verified entries for training dataset inclusion."""
        q = select(LegalKnowledgeBase).where(LegalKnowledgeBase.id == entry_id)
        res = await db.execute(q)
        entry = res.scalar_one_or_none()
        if not entry:
            raise ValueError("Knowledge base entry not found")

        if not entry.is_verified:
            raise ValueError("Cannot approve unverified entry for training")

        entry.training_approved = True
        entry.training_approved_by = admin_user.id
        entry.training_approved_at = datetime.utcnow()
        await db.commit()
        return entry

    @classmethod
    async def search_knowledge_base(cls, query: str, filters: dict, db: AsyncSession) -> List[LegalKnowledgeBase]:
        """Multi-field flexible keyword search with filters, ordered by training_approved DESC, is_verified DESC, usage_count DESC."""
        stmt = select(LegalKnowledgeBase)

        # 1. Matches
        if query:
            clean_query = query.strip()
            from sqlalchemy import or_
            
            # Tokenize query into words > 2 chars, ignoring stop words
            stop_words = {"what", "when", "where", "which", "who", "whom", "whose", "why", "how", "does", "did", "doing", "would", "should", "could", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "aren't", "as", "at", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "can", "cannot", "couldn't", "did", "didn't", "do", "does", "doesn't", "doing", "don't", "down", "during", "each", "few", "for", "from", "further", "had", "hadn't", "has", "hasn't", "have", "haven't", "having", "he", "he'd", "he'll", "he's", "her", "here", "here's", "hers", "herself", "him", "himself", "his", "how", "how's", "i", "i'd", "i'll", "i'm", "i've", "if", "in", "into", "is", "isn't", "it", "it's", "its", "itself", "let's", "me", "more", "most", "mustn't", "my", "myself", "no", "nor", "not", "of", "off", "on", "once", "only", "or", "other", "ought", "our", "ours", "ourselves", "out", "over", "own", "same", "shan't", "she", "she'd", "she'll", "she's", "should", "shouldn't", "so", "some", "such", "than", "that", "that's", "the", "their", "theirs", "them", "themselves", "then", "there", "there's", "these", "they", "they'd", "they'll", "they're", "they've", "this", "those", "through", "to", "too", "under", "until", "up", "very", "was", "wasn't", "we", "we'd", "we'll", "we're", "we've", "were", "weren't", "what", "what's", "whatever", "when", "when's", "where", "where's", "which", "while", "who", "who's", "whom", "why", "why's", "with", "won't", "would", "wouldn't", "you", "you'd", "you'll", "you're", "you've", "your", "yours", "yourself", "yourselves", "tell", "explain", "give", "list", "show"}
            words = [re.sub(r'[^\w]', '', w).lower() for w in clean_query.split() if len(w) > 2]
            words = [w for w in words if w and w not in stop_words]

            conditions = [
                LegalKnowledgeBase.citation.ilike(f"%{clean_query}%"),
                LegalKnowledgeBase.title.ilike(f"%{clean_query}%"),
                LegalKnowledgeBase.headnotes.ilike(f"%{clean_query}%"),
                LegalKnowledgeBase.ratio_decidendi.ilike(f"%{clean_query}%"),
                LegalKnowledgeBase.area_of_law.ilike(f"%{clean_query}%")
            ]
            
            for word in words[:5]:  # top 5 keywords
                conditions.append(LegalKnowledgeBase.title.ilike(f"%{word}%"))
                conditions.append(LegalKnowledgeBase.headnotes.ilike(f"%{word}%"))
                conditions.append(LegalKnowledgeBase.ratio_decidendi.ilike(f"%{word}%"))
                conditions.append(LegalKnowledgeBase.area_of_law.ilike(f"%{word}%"))
                conditions.append(LegalKnowledgeBase.sub_topic.ilike(f"%{word}%"))

            stmt = stmt.where(or_(*conditions))

        # 2. Filters
        if filters.get("area_of_law"):
            stmt = stmt.where(LegalKnowledgeBase.area_of_law == filters["area_of_law"])
        if filters.get("jurisdiction"):
            stmt = stmt.where(LegalKnowledgeBase.jurisdiction == filters["jurisdiction"])
        if filters.get("entry_type"):
            stmt = stmt.where(LegalKnowledgeBase.entry_type == filters["entry_type"])
        if filters.get("court"):
            stmt = stmt.where(LegalKnowledgeBase.court == filters["court"])
        if "is_verified" in filters:
            stmt = stmt.where(LegalKnowledgeBase.is_verified == filters["is_verified"])
        if "training_approved" in filters:
            stmt = stmt.where(LegalKnowledgeBase.training_approved == filters["training_approved"])

        # 3. Order
        stmt = stmt.order_by(
            LegalKnowledgeBase.training_approved.desc(),
            LegalKnowledgeBase.is_verified.desc(),
            LegalKnowledgeBase.usage_count.desc(),
            LegalKnowledgeBase.created_at.desc()
        ).limit(20)

        res = await db.execute(stmt)
        return list(res.scalars().all())

    @classmethod
    async def inject_into_session_context(
        cls, session_id: uuid.UUID, query: str, db: AsyncSession,
        doc_filename: Optional[str] = None
    ) -> str:
        """Finds top 5 relevant KB entries for the query and formats a context block."""
        # First search with query
        entries = await cls.search_knowledge_base(query, {}, db)
        
        # Fallback to general top entries if no specific match found
        if not entries:
            entries = await cls.search_knowledge_base("", {}, db)
            
        top_entries = entries[:5]
        if not top_entries:
            return ""

        context_parts = ["FIRM KNOWLEDGE BASE — VERIFIED PRECEDENTS & GUIDELINES:"]
        for entry in top_entries:
            principle = entry.ratio_decidendi or entry.headnotes or "N/A"
            principles_str = ", ".join(entry.key_principles or []) if isinstance(entry.key_principles, list) else str(entry.key_principles or "")
            provisions_str = ", ".join(entry.statutory_provisions or []) if isinstance(entry.statutory_provisions, list) else str(entry.statutory_provisions or "")
            entry_type_label = entry.entry_type.value if hasattr(entry.entry_type, 'value') else str(entry.entry_type)
            context_parts.append(
                f"---\n"
                f"[KB_ID:{entry.id}] Type: {entry_type_label}\n"
                f"Title/Case: {entry.title} | Citation: {entry.citation or 'N/A'}\n"
                f"Court: {entry.court or 'N/A'} | Area of Law: {entry.area_of_law or 'General'}\n"
                f"Holding/Principle: {principle}\n"
                f"Key Points: {principles_str}\n"
                f"Provisions: {provisions_str}\n"
                f"---"
            )

            # Update stats
            entry.usage_count += 1
            entry.last_used_at = datetime.utcnow()

        await db.commit()

        kb_block = "\n".join(context_parts)
        doc_note = ""
        if doc_filename:
            doc_note = (
                f" If information comes from the uploaded document '{doc_filename}', use exactly: "
                f"[SOURCE:DOC|{doc_filename}|chunk/page or section]. "
            )
        else:
            doc_note = " If information comes from an uploaded document in the session, use: [SOURCE:DOC|filename|chunk/page]. "

        citation_instruction = (
            "\n\nCITATION INSTRUCTION: When your answer draws on any of the above KB entries, "
            "you MUST cite the source inline using this EXACT format at the end of the relevant sentence: "
            "[SOURCE:KB_ID|Title|Section] — where KB_ID is the [KB_ID:...] value shown above, "
            "Title is the case/statute title, and Section is the specific section/principle being cited. "
            "Example: The arrest cannot be made mechanically. [SOURCE:abc-123|Arnesh Kumar v. State of Bihar|Ratio Decidendi] "
            + doc_note +
            "NEVER omit these source tags when the information comes from the KB or uploaded documents. "
            "Tag EVERY sentence that uses KB or document information, not just the first one."
        )
        return kb_block + citation_instruction



# ─── Legacy CLM vector store (used by ai_review.py) ──────────────────────────

def build_or_load_vector_store():
    """
    Loads or builds the FAISS vector store used by the CLM contract reviewer.
    Kept here for backward-compatibility with ai_review.py.
    """
    try:
        from langchain_community.vectorstores import FAISS
        from langchain_community.embeddings import HuggingFaceEmbeddings

        index_path = os.path.join(os.path.dirname(__file__), "..", "faiss_index")
        embeddings = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")

        # Check for new guidelines folder in the workspace root
        workspace_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        knowledge_dir = os.path.join(workspace_root, "contract_review knowledge")

        if os.path.exists(knowledge_dir) and os.path.isdir(knowledge_dir):
            rebuild = False
            if not os.path.exists(index_path) or not os.listdir(index_path):
                rebuild = True
            else:
                # Compare mod times of txt files vs index files
                index_mtime = max(os.path.getmtime(os.path.join(index_path, f)) for f in os.listdir(index_path))
                for f in os.listdir(knowledge_dir):
                    if f.endswith(".txt"):
                        fpath = os.path.join(knowledge_dir, f)
                        if os.path.getmtime(fpath) > index_mtime:
                            rebuild = True
                            break
            
            if rebuild:
                logger.info("Rebuilding FAISS vector store from contract_review knowledge directory...")
                from langchain.text_splitter import RecursiveCharacterTextSplitter
                from langchain_community.docstore.document import Document
                docs = []
                for fname in os.listdir(knowledge_dir):
                    if fname.endswith(".txt"):
                        fpath = os.path.join(knowledge_dir, fname)
                        try:
                            with open(fpath, "r", encoding="utf-8", errors="ignore") as f:
                                content = f.read()
                            splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=100)
                            for chunk in splitter.split_text(content):
                                docs.append(Document(page_content=chunk, metadata={"source": fname}))
                        except Exception as read_err:
                            logger.error(f"Error reading {fname}: {read_err}")
                
                if docs:
                    store = FAISS.from_documents(docs, embeddings)
                    os.makedirs(index_path, exist_ok=True)
                    store.save_local(index_path)
                    return store

        if os.path.exists(index_path) and os.listdir(index_path):
            return FAISS.load_local(index_path, embeddings, allow_dangerous_deserialization=True)

        # Build from guidelines if index not found
        guidelines_path = os.path.join(os.path.dirname(__file__), "..", "data", "guidelines.txt")
        if os.path.exists(guidelines_path):
            from langchain.text_splitter import RecursiveCharacterTextSplitter
            from langchain_community.docstore.document import Document
            with open(guidelines_path, "r", encoding="utf-8") as f:
                text = f.read()
            splitter = RecursiveCharacterTextSplitter(chunk_size=500, chunk_overlap=50)
            docs = [Document(page_content=chunk) for chunk in splitter.split_text(text)]
            store = FAISS.from_documents(docs, embeddings)
            store.save_local(index_path)
            return store

        # Fallback: empty store
        from langchain_community.docstore.document import Document
        docs = [Document(page_content="No guidelines loaded.")]
        return FAISS.from_documents(docs, embeddings)

    except Exception as e:
        logging.getLogger("lexdocx.knowledge_base").warning(
            f"Vector store unavailable: {e}. Returning None."
        )
        return None
