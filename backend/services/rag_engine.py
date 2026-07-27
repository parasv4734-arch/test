import re
import uuid
import json
import logging
from collections import Counter
from datetime import datetime
from typing import AsyncGenerator

from sqlalchemy.future import select

from core.config import GROQ_API_KEY
from groq import AsyncGroq

logger = logging.getLogger("lexdocx.rag_engine")

groq_client = AsyncGroq(api_key=GROQ_API_KEY)
MODEL = "openai/gpt-oss-120b"

STOPWORDS = {
    "a", "an", "the", "is", "in", "of", "to", "and", "or", "for", "on", "with", "as", "by",
    "at", "from", "that", "this", "it", "be", "are", "was", "were", "will", "would", "can",
    "could", "has", "have", "had", "not", "but", "if", "so", "do", "does", "did", "what",
    "when", "where", "which", "who", "how", "why",
}


def _tokenize(text: str) -> list:
    words = re.findall(r"[a-zA-Z0-9']+", text.lower())
    return [w for w in words if w not in STOPWORDS]


LEGAL_BOOST_TERMS = [
    "change of control", "indemnity", "liability", "termination", "penalty", "covenant",
    "section 43", "section 138", "force majeure", "arbitration", "governing law", "jurisdiction",
]


async def build_chunk_index(project_id: uuid.UUID, db=None) -> None:
    """
    Chunks every Ready document in the project via DocumentChunker (in-memory,
    no persisted DocumentChunk table exists in this codebase for diligence
    documents), builds a per-chunk keyword frequency index, and bulk-inserts
    RAGChunkIndex rows. Replaces any prior index for the project on re-run —
    call this after every document reaches Complete status, or as step 1 of
    run_full_diligence_suite.
    """
    from models.clm import async_session
    from models.diligence import DiligenceDocument, RAGChunkIndex
    from services.document_chunker import DocumentChunker
    from services.diligence_ai import ensure_markdown_text

    async with async_session() as session:
        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()
        if not documents:
            return

        old_res = await session.execute(select(RAGChunkIndex).where(RAGChunkIndex.project_id == project_id))
        for old in old_res.scalars().all():
            await session.delete(old)
        await session.flush()

        for doc in documents:
            try:
                text = await ensure_markdown_text(doc, session)
            except Exception as e:
                logger.warning(f"Could not read {doc.filename} for RAG indexing: {e}")
                continue

            chunks = DocumentChunker.chunk_text(text, chunk_size=350, overlap=50)
            for c in chunks:
                words = _tokenize(c["text"])
                freq = dict(Counter(words).most_common(50))
                session.add(RAGChunkIndex(
                    id=uuid.uuid4(),
                    project_id=project_id,
                    document_id=doc.id,
                    chunk_index=c["index"],
                    chunk_text=c["text"],
                    page_number=c.get("page_hint"),
                    document_filename=doc.filename,
                    keyword_index=freq,
                    created_at=datetime.utcnow(),
                ))

        await session.commit()


async def retrieve_relevant_chunks(project_id: uuid.UUID, query: str, top_k: int = 8, db=None) -> list:
    """
    BM25-style term-frequency retrieval against RAGChunkIndex — no vector DB
    required, consistent with the keyword-based search already used elsewhere
    in this codebase (e.g. KnowledgeBaseService.search_knowledge_base).
    """
    from models.clm import async_session
    from models.diligence import RAGChunkIndex

    query_words = set(_tokenize(query))
    if not query_words:
        return []

    async with async_session() as session:
        res = await session.execute(select(RAGChunkIndex).where(RAGChunkIndex.project_id == project_id))
        all_chunks = res.scalars().all()

        query_lower = query.lower()
        scored = []
        for chunk in all_chunks:
            score = 0.0
            kw_index = chunk.keyword_index or {}
            for word in query_words:
                if word in kw_index:
                    tf = kw_index[word]
                    score += tf * (1 / len(query_words))

            if score > 0:
                chunk_text_lower = chunk.chunk_text.lower()
                for term in LEGAL_BOOST_TERMS:
                    if term in query_lower and term in chunk_text_lower:
                        score *= 1.5

            if score > 0:
                scored.append((score, chunk))

        scored.sort(key=lambda x: -x[0])
        top = scored[:top_k]

        return [
            {
                "chunk_id": str(c.id),
                "document_filename": c.document_filename,
                "page_number": c.page_number,
                "relevance_score": round(s, 3),
                "excerpt": c.chunk_text[:300],
            }
            for s, c in top
        ]


async def chat(conversation_id: uuid.UUID, user_query: str, user, db=None) -> AsyncGenerator[str, None]:
    """
    SSE-style generator: retrieves top-8 relevant chunks, builds a strict-citation
    system prompt, streams the Groq response token-by-token, then persists the
    user + assistant ChatMessage rows (with retrieved_chunks attached to the
    assistant message). Yields raw SSE 'data: ...\\n\\n' lines, matching the
    pattern used by /research/sessions/{id}/message in legal_research_ai.py.
    """
    from models.clm import async_session
    from models.diligence import ChatConversation, ChatMessage, DiligenceChatRole

    async with async_session() as session:
        conv_res = await session.execute(select(ChatConversation).where(ChatConversation.id == conversation_id))
        conversation = conv_res.scalar_one_or_none()
        if not conversation:
            yield f"data: {json.dumps({'type': 'error', 'content': 'Conversation not found'})}\n\n"
            return

        project_id = conversation.project_id

        msg_res = await session.execute(
            select(ChatMessage).where(ChatMessage.conversation_id == conversation_id).order_by(ChatMessage.sequence_number)
        )
        prior_messages = msg_res.scalars().all()
        max_seq = max((m.sequence_number for m in prior_messages), default=-1)

        # 1. Retrieve
        retrieved_chunks = await retrieve_relevant_chunks(project_id, user_query, top_k=8, db=None)

        # 2. Save user message
        user_msg = ChatMessage(
            id=uuid.uuid4(),
            conversation_id=conversation_id,
            role=DiligenceChatRole.User,
            content=user_query,
            retrieved_chunks=None,
            sequence_number=max_seq + 1,
            created_at=datetime.utcnow(),
        )
        session.add(user_msg)
        await session.commit()

        # 3. Build RAG context block
        if retrieved_chunks:
            evidence_lines = ["DOCUMENT EVIDENCE BASE:"]
            for idx, c in enumerate(retrieved_chunks, start=1):
                evidence_lines.append(
                    f"\n[{idx}] Source: {c['document_filename']} | Page: {c['page_number']}\n"
                    f"Relevance: {c['relevance_score']:.2f}\n---\n{c['excerpt']}\n---"
                )
            rag_context = "\n".join(evidence_lines)
        else:
            rag_context = "DOCUMENT EVIDENCE BASE: No relevant chunks were found for this query."

        system_prompt = (
            "You are a senior M&A due diligence counsel with expertise in Indian corporate "
            "and commercial law. You are answering questions about a specific company's "
            "documents.\n\n"
            "STRICT CITATION RULES:\n"
            "1. Every factual claim MUST cite its source document.\n"
            "2. Always provide: document name, clause/section, page number.\n"
            "3. If the answer spans multiple documents, cite each one.\n"
            "4. If information is NOT in the provided documents, say explicitly: "
            "'This information was not found in the uploaded documents.'\n"
            "5. Never infer or assume — only state what the documents say.\n"
            "6. Quote exact clause text when it is the key evidence.\n\n"
            "FORMAT EVERY ANSWER AS:\n\n"
            "[Direct Answer — 1-2 sentences]\n\n"
            "EVIDENCE:\n"
            "- [Finding 1]\n"
            "  Document: {filename}\n"
            "  Clause/Section: {clause reference}\n"
            "  Page: {page number}\n"
            "  Extract: '{exact quoted text}'\n\n"
            "RISK ASSESSMENT: [Low/Medium/High/Critical]\n"
            "RECOMMENDATION: [One actionable sentence]"
        )

        api_messages = [{"role": "system", "content": system_prompt}]
        for m in prior_messages[-10:]:
            role_str = "user" if m.role == DiligenceChatRole.User else "assistant"
            api_messages.append({"role": role_str, "content": m.content})
        api_messages.append({"role": "user", "content": f"{rag_context}\n\nQUESTION: {user_query}"})

        # 4. Stream
        full_response = ""
        try:
            stream = await groq_client.chat.completions.create(
                model=MODEL,
                messages=api_messages,
                temperature=0.1,
                max_tokens=4096,
                stream=True,
            )
            async for chunk in stream:
                token = chunk.choices[0].delta.content or ""
                if token:
                    full_response += token
                    yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
        except Exception as api_err:
            logger.error(f"Groq call failed in diligence chat: {api_err}")
            yield f"data: {json.dumps({'type': 'error', 'content': str(api_err)})}\n\n"
            full_response = full_response or "An error occurred while generating this response."

        yield f"data: {json.dumps({'type': 'sources', 'data': retrieved_chunks})}\n\n"

        # 5. Save assistant message
        assistant_msg = ChatMessage(
            id=uuid.uuid4(),
            conversation_id=conversation_id,
            role=DiligenceChatRole.Assistant,
            content=full_response,
            retrieved_chunks=retrieved_chunks,
            sequence_number=max_seq + 2,
            created_at=datetime.utcnow(),
        )
        session.add(assistant_msg)
        conversation.updated_at = datetime.utcnow()
        await session.commit()

        yield f"data: {json.dumps({'type': 'done', 'message_id': str(assistant_msg.id)})}\n\n"
