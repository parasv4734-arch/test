import os
import re
import uuid
import logging
from datetime import datetime
from typing import AsyncGenerator, Optional, List, Dict, Any

from groq import AsyncGroq
from sqlalchemy import select
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

from models.legal_research import (
    ResearchSession, ResearchMessage, ResearchDocument, DocumentChunk, 
    ResearchOutput, MessageRole, MessageType, SessionStatus, OutputType
)
from services.legal_research_prompts import MASTER_SYSTEM_PROMPT, MODE_PROMPTS
from services.prompt_manager import PromptManager
from services.knowledge_base import KnowledgeBaseService

logger = logging.getLogger("lexdocx.legal_research_ai")

from core.config import GROQ_API_KEY
MODEL = "openai/gpt-oss-120b"

groq_client = AsyncGroq(api_key=GROQ_API_KEY)


class LegalResearchAIService:

    @staticmethod
    async def create_session(data: Any, user: Any, db: Any) -> ResearchSession:
        """Create session and insert initial system message."""
        session_id = uuid.uuid4()
        
        session = ResearchSession(
            id=session_id,
            matter_id=data.matter_id,
            title=data.title,
            research_type=data.research_type,
            jurisdiction=data.jurisdiction,
            jurisdiction_custom=data.jurisdiction_custom,
            status=SessionStatus.Active,
            created_by=user.id
        )
        db.add(session)
        
        # Build system message content dynamically from active PromptVersion
        research_type_val = data.research_type.value if hasattr(data.research_type, 'value') else str(data.research_type)
        prompt_data = await PromptManager.get_active_prompt(research_type_val, db)
        system_prompt_template = prompt_data["system_prompt"]
        mode_prompt = prompt_data["mode_prompts"].get(research_type_val, "")
        system_content = f"{system_prompt_template}\n\n{mode_prompt}"
        
        system_msg = ResearchMessage(
            id=uuid.uuid4(),
            session_id=session_id,
            role=MessageRole.System,
            content=system_content,
            message_type=MessageType.LegalAnalysis,
            sequence_number=0,
            token_count=None
        )
        db.add(system_msg)
        await db.commit()
        return session

    @classmethod
    async def stream_response(
        cls, session_id: uuid.UUID, user_query: str, message_type: MessageType,
        document_id: Optional[uuid.UUID] = None, user: Any = None, db: Any = None
    ) -> AsyncGenerator[str, None]:
        """Stream response from Groq, enrich with document context if provided, save messages and output."""
        # 1. Fetch prior messages
        msg_query = select(ResearchMessage).where(ResearchMessage.session_id == session_id).order_by(ResearchMessage.sequence_number)
        msg_result = await db.execute(msg_query)
        prior_messages = msg_result.scalars().all()
        
        max_seq = max((m.sequence_number for m in prior_messages), default=-1)
        
        # 2. Resolve document_id (if not provided, default to the latest Ready document in the session)
        if not document_id:
            from models.legal_research import ProcessingStatus
            doc_query = select(ResearchDocument).where(
                ResearchDocument.session_id == session_id,
                ResearchDocument.processing_status == ProcessingStatus.Ready
            ).order_by(ResearchDocument.created_at.desc()).limit(1)
            doc_result = await db.execute(doc_query)
            latest_doc = doc_result.scalar_one_or_none()
            if latest_doc:
                document_id = latest_doc.id

        # 3. Save User Message in database
        user_msg = ResearchMessage(
            id=uuid.uuid4(),
            session_id=session_id,
            role=MessageRole.User,
            content=user_query,
            message_type=message_type,
            attached_document_id=document_id,
            sequence_number=max_seq + 1,
            created_at=datetime.utcnow()
        )
        db.add(user_msg)
        await db.commit()
        
        # 4. Load Document context if document_id is provided
        doc_context = ""
        doc = None
        if document_id:
            from models.legal_research import ProcessingStatus
            doc_query = select(ResearchDocument).where(ResearchDocument.id == document_id)
            doc_result = await db.execute(doc_query)
            doc = doc_result.scalar_one_or_none()
            
            if doc and doc.processing_status == ProcessingStatus.Ready:
                chunks_query = select(DocumentChunk).where(DocumentChunk.document_id == document_id).order_by(DocumentChunk.chunk_index)
                chunks_result = await db.execute(chunks_query)
                chunks = chunks_result.scalars().all()
                
                if chunks:
                    if len(chunks) <= 6:
                        selected_chunks = chunks
                    else:
                        chunk_0 = chunks[0]
                        chunk_last = chunks[-1]
                        middle_chunks = chunks[1:-1]
                        
                        # Score by word overlap
                        query_words = set(re.findall(r'\w+', user_query.lower()))
                        scored_middle = []
                        for c in middle_chunks:
                            c_lower = c.content.lower()
                            score = sum(c_lower.count(w) for w in query_words)
                            scored_middle.append((score, c))
                            
                        scored_middle.sort(key=lambda x: (-x[0], x[1].chunk_index))
                        top_middle = [item[1] for item in scored_middle[:4]]
                        
                        all_selected = list(set([chunk_0] + top_middle + [chunk_last]))
                        all_selected.sort(key=lambda x: x.chunk_index)
                        selected_chunks = all_selected
                        
                    ocr_warning = ""
                    if doc.ocr_used and doc.ocr_confidence_score is not None and doc.ocr_confidence_score < 0.7:
                        ocr_warning = f"[OCR WARNING: Low confidence scan ({doc.ocr_confidence_score:.0%}). Manual review recommended before relying on this text.]\n"
                        
                    chunk_contents = "\n\n".join(
                        f"[CHUNK {c.chunk_index} (Page {c.page_start}-{c.page_end})]\n{c.content}" 
                        for c in selected_chunks
                    )
                    
                    doc_context = (
                        f"UPLOADED DOCUMENT: {doc.original_filename}\n"
                        f"{ocr_warning}"
                        f"--- DOCUMENT CONTENT ---\n"
                        f"{chunk_contents}\n"
                        f"--- END DOCUMENT ---"
                    )
                else:
                    # Fallback: chunks missing, read markdown file directly
                    logger.warning(f"No chunks found for document {document_id}, falling back to markdown file.")
                    if doc.markdown_path:
                        # markdown_path stored as web-relative /media/...; resolve to absolute OS path
                        workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
                        abs_md_path = os.path.join(workspace_root, doc.markdown_path.lstrip("/\\"))
                        if os.path.exists(abs_md_path):
                            with open(abs_md_path, "r", encoding="utf-8", errors="ignore") as mf:
                                md_text = mf.read()[:12000]
                            doc_context = (
                                f"UPLOADED DOCUMENT: {doc.original_filename}\n"
                                f"--- DOCUMENT CONTENT ---\n"
                                f"{md_text}\n"
                                f"--- END DOCUMENT ---"
                            )
                    
        final_query = f"{doc_context}\n\nUser Query: {user_query}" if doc_context else user_query
        
        # 4. Load active prompt + inject KB context into system message
        session_q = select(ResearchSession).where(ResearchSession.id == session_id)
        session_res = await db.execute(session_q)
        session = session_res.scalar_one_or_none()
        research_type_val = session.research_type.value if (session and hasattr(session.research_type, 'value')) else "CaseLaw"
        msg_type_val = message_type.value if hasattr(message_type, 'value') else str(message_type)

        # Base system prompt: admin-overridable framing tied to the session's research_type
        # (e.g. "this session concerns Insolvency/IBC matters"), via PromptManager.
        prompt_data = await PromptManager.get_active_prompt(research_type_val, db)
        base_system_prompt = prompt_data['system_prompt']

        # Structural template: tied to the message_type the user picked for THIS message
        # (Case Law / Statute / Argument Framework / Memo / etc pills in the chat bar).
        # This is what actually determines the shape of the answer, and previously was
        # never applied — the code only ever looked up session.research_type here, which
        # doesn't change per-message, and the dict keys didn't even match MessageType's
        # values, so mode-specific formatting silently never activated.
        mode_template = MODE_PROMPTS.get(msg_type_val, MODE_PROMPTS.get("Query", ""))

        # If a document is attached, layer in the document-analysis instructions on top
        # of whichever structural template was selected, rather than only ever using
        # session.research_type's mode_prompts entry (which frequently had no
        # DocumentAnalysis content at all for most research types).
        doc_supplement = f"\n\n{MODE_PROMPTS.get('DocumentAnalysis', '')}" if doc_context else ""

        base_system_prompt = f"{base_system_prompt}\n\n{mode_template}{doc_supplement}"

        kb_context = await KnowledgeBaseService.inject_into_session_context(
            session_id, user_query, db,
            doc_filename=doc.original_filename if doc else None
        )
        final_system_prompt = f"{kb_context}\n\n{base_system_prompt}" if kb_context else base_system_prompt
        
        # 5. Build API messages array (override system message with active prompt + KB context)
        api_messages = []
        has_system = False
        for m in prior_messages:
            role_val = m.role.value if hasattr(m.role, 'value') else str(m.role)
            role_str = role_val.lower()
            content = final_system_prompt if role_str == "system" else m.content
            if role_str == "system":
                has_system = True
            api_messages.append({"role": role_str, "content": content})
        
        if not has_system:
            api_messages.insert(0, {"role": "system", "content": final_system_prompt})
            
        api_messages.append({
            "role": "user",
            "content": final_query
        })
        
        # 5. Stream from Groq
        full_response = ""
        try:
            stream = await groq_client.chat.completions.create(
                model=MODEL,
                messages=api_messages,
                temperature=0.1,
                max_tokens=8192,
                stream=True
            )
            async for chunk in stream:
                token = chunk.choices[0].delta.content or ""
                if token:
                    full_response += token
                    yield token
        except Exception as api_err:
            logger.error(f"Groq API call failed: {str(api_err)}")
            full_response = f"An error occurred while calling the AI service: {str(api_err)}"
            yield full_response
            
        # 6. Save response as ResearchMessage
        assistant_msg = ResearchMessage(
            id=uuid.uuid4(),
            session_id=session_id,
            role=MessageRole.Assistant,
            content=full_response,
            message_type=message_type,
            sequence_number=max_seq + 2,
            created_at=datetime.utcnow()
        )
        db.add(assistant_msg)
        
        # Save ResearchOutput row
        msg_type_str = message_type.value if hasattr(message_type, 'value') else str(message_type)
        output_type_mapping = {
            "CaseLawResponse": OutputType.CaseSummary,
            "StatuteAnalysis": OutputType.StatuteNote,
            "ArgumentFramework": OutputType.ArgumentBrief,
            "CounterArguments": OutputType.ArgumentBrief,
            "Memo": OutputType.LegalMemo,
            "DraftPleading": OutputType.DraftPleading,
            "LegalAnalysis": OutputType.ResearchNote
        }
        out_type = output_type_mapping.get(msg_type_str, OutputType.ResearchNote)
        
        output = ResearchOutput(
            id=uuid.uuid4(),
            session_id=session_id,
            message_id=assistant_msg.id,
            output_type=out_type,
            title=f"Research Output for Query: {user_query[:50]}...",
            markdown_content=full_response,
            pdf_path=None,
            is_saved=False
        )
        db.add(output)
        await db.commit()

    @staticmethod
    def detect_citations(text: str) -> List[Dict[str, Any]]:
        """Extract citations from text and deduplicate."""
        unique_texts = set()
        citations = []
        
        scc_pattern = re.compile(r'\((\d{4})\)\s+(\d+)\s+SCC\s+(\d+)')
        air_pattern = re.compile(r'AIR\s+(\d{4})\s+(\w+)\s+(\d+)')
        scr_pattern = re.compile(r'\[(\d{4})\]\s+(\d+)\s+SCR\s+(\d+)')
        manu_pattern = re.compile(r'MANU/\w+/\d+/\d+')
        
        for pattern in [scc_pattern, air_pattern, scr_pattern, manu_pattern]:
            for match in pattern.finditer(text):
                cit_text = match.group(0)
                if cit_text not in unique_texts:
                    unique_texts.add(cit_text)
                    citations.append({"text": cit_text, "verified": False})
                    
        return citations

    @classmethod
    async def generate_output(cls, session_id: uuid.UUID, output_type: OutputType, user: Any, db: Any) -> ResearchOutput:
        """Non-streaming compiler for formal document generations."""
        msg_query = select(ResearchMessage).where(ResearchMessage.session_id == session_id).order_by(ResearchMessage.sequence_number)
        msg_result = await db.execute(msg_query)
        messages = msg_result.scalars().all()
        
        api_messages = []
        for m in messages:
            role_val = m.role.value if hasattr(m.role, 'value') else str(m.role)
            api_messages.append({
                "role": role_val.lower(),
                "content": m.content
            })
            
        output_type_str = output_type.value if hasattr(output_type, 'value') else str(output_type)
        compilation_instruction = (
            f"Based on our entire conversation above, please compile the findings into a final, formal {output_type_str}. "
            f"Make sure to adhere to the strict layout, formatting, and heading structures expected for a {output_type_str} "
            f"as specified in your system prompts. Provide only the compiled output document."
        )
        api_messages.append({
            "role": "user",
            "content": compilation_instruction
        })
        
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=api_messages,
            temperature=0.1,
            max_tokens=8192,
            stream=False
        )
        compiled_content = response.choices[0].message.content or ""
        
        max_seq = max((m.sequence_number for m in messages), default=-1)
        
        output_msg_mapping = {
            OutputType.LegalMemo: MessageType.Memo,
            OutputType.ArgumentBrief: MessageType.ArgumentFramework,
            OutputType.CaseSummary: MessageType.CaseLawResponse,
            OutputType.StatuteNote: MessageType.StatuteAnalysis,
            OutputType.DraftPleading: MessageType.DraftPleading,
            OutputType.ResearchNote: MessageType.LegalAnalysis
        }
        msg_type = output_msg_mapping.get(output_type, MessageType.LegalAnalysis)
        
        assistant_msg = ResearchMessage(
            id=uuid.uuid4(),
            session_id=session_id,
            role=MessageRole.Assistant,
            content=compiled_content,
            message_type=msg_type,
            sequence_number=max_seq + 1,
            created_at=datetime.utcnow()
        )
        db.add(assistant_msg)
        
        output = ResearchOutput(
            id=uuid.uuid4(),
            session_id=session_id,
            message_id=assistant_msg.id,
            output_type=output_type,
            title=f"Compiled {output_type_str}",
            markdown_content=compiled_content,
            pdf_path=None,
            is_saved=True
        )
        db.add(output)
        await db.commit()
        return output

    @staticmethod
    def convert_md_to_html(text: str) -> str:
        """Simple helper to convert Markdown bold/italics to HTML tags supported by ReportLab."""
        html = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        html = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', html)
        html = re.sub(r'\*(.*?)\*', r'<i>\1</i>', html)
        html = re.sub(r'_(.*?)_', r'<i>\1</i>', html)
        return html

    @classmethod
    async def generate_pdf(cls, output_id: uuid.UUID, db: Any) -> str:
        """ReportLab PDF compilation with firm letterhead and confidential structure."""
        query = select(ResearchOutput).where(ResearchOutput.id == output_id, ResearchOutput.is_saved == True)
        result = await db.execute(query)
        output = result.scalar_one_or_none()
        
        if not output:
            raise ValueError(f"ResearchOutput with id {output_id} not found.")
            
        workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        pdf_dir = os.path.join(workspace_root, "media", "research")
        os.makedirs(pdf_dir, exist_ok=True)
        pdf_path = os.path.join(pdf_dir, f"{output_id}.pdf")
        
        # Build PDF using ReportLab
        doc_pdf = SimpleDocTemplate(
            pdf_path,
            pagesize=letter,
            rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
        )
        
        story = []
        styles = getSampleStyleSheet()
        
        # Style Definitions
        letterhead_style = ParagraphStyle(
            'LetterheadTitle',
            fontName='Helvetica-Bold',
            fontSize=14,
            textColor=colors.HexColor('#031635'),
            spaceAfter=4,
            alignment=1
        )
        confidential_style = ParagraphStyle(
            'ConfidentialHeader',
            fontName='Helvetica-Bold',
            fontSize=10,
            textColor=colors.HexColor('#bd8a12'),
            spaceAfter=10,
            alignment=1
        )
        divider_style = ParagraphStyle(
            'DividerLine',
            fontName='Helvetica',
            fontSize=10,
            textColor=colors.HexColor('#bd8a12'),
            alignment=1,
            spaceAfter=15
        )
        title_style = ParagraphStyle(
            'ResearchTitle',
            parent=styles['Heading2'],
            fontName='Helvetica-Bold',
            fontSize=14,
            leading=18,
            textColor=colors.HexColor('#031635'),
            spaceAfter=12
        )
        heading_style = ParagraphStyle(
            'ResearchHeading',
            parent=styles['Heading3'],
            fontName='Helvetica-Bold',
            fontSize=12,
            leading=16,
            textColor=colors.HexColor('#031635'),
            spaceBefore=12,
            spaceAfter=6
        )
        body_style = ParagraphStyle(
            'ResearchBody',
            parent=styles['Normal'],
            fontName='Helvetica',
            fontSize=10,
            leading=14,
            spaceAfter=8
        )
        bullet_style = ParagraphStyle(
            'ResearchBullet',
            parent=styles['Normal'],
            fontName='Helvetica',
            fontSize=10,
            leading=14,
            leftIndent=20,
            spaceAfter=6
        )
        table_style = TableStyle([
            ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#031635')),
            ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('BOTTOMPADDING', (0,0), (-1,0), 6),
            ('GRID', (0,0), (-1,-1), 0.5, colors.grey),
            ('FONTNAME', (0,0), (-1,-1), 'Helvetica'),
            ('FONTSIZE', (0,0), (-1,-1), 9),
        ])
        
        # 1. Letterhead & Confidential Header
        story.append(Paragraph("LEXDOCX ENTERPRISE LEGAL ARCHITECTURE", letterhead_style))
        story.append(Paragraph("CONFIDENTIAL LEGAL RESEARCH REPORT", confidential_style))
        story.append(Paragraph("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━", divider_style))
        story.append(Spacer(1, 10))
        
        # 2. Add Content
        lines = output.markdown_content.split("\n")
        in_table = False
        table_rows = []
        
        for line in lines:
            line_strip = line.strip()
            if not line_strip:
                if in_table and table_rows:
                    t = Table(table_rows)
                    t.setStyle(table_style)
                    story.append(t)
                    story.append(Spacer(1, 10))
                    in_table = False
                    table_rows = []
                continue
                
            # Table logic
            if line_strip.startswith("|") and line_strip.endswith("|"):
                in_table = True
                cells = [c.strip() for c in line_strip.split("|")[1:-1]]
                if all(c.replace("-", "").strip() == "" for c in cells):
                    continue
                cell_paras = [Paragraph(cls.convert_md_to_html(c), body_style) for c in cells]
                table_rows.append(cell_paras)
                continue
            elif in_table:
                t = Table(table_rows)
                t.setStyle(table_style)
                story.append(t)
                story.append(Spacer(1, 10))
                in_table = False
                table_rows = []
                
            # Headers
            if line_strip.startswith("# "):
                text = line_strip[2:]
                story.append(Paragraph(cls.convert_md_to_html(text), title_style))
            elif line_strip.startswith("## ") or line_strip.startswith("### "):
                text = re.sub(r'^##+\s+', '', line_strip)
                story.append(Paragraph(cls.convert_md_to_html(text), heading_style))
            # Bullet/Numbered lists
            elif line_strip.startswith("- ") or line_strip.startswith("* "):
                text = line_strip[2:]
                story.append(Paragraph(f"&bull; {cls.convert_md_to_html(text)}", bullet_style))
            elif re.match(r'^\d+\.\s+', line_strip):
                match = re.match(r'^(\d+\.)\s+(.*)', line_strip)
                num = match.group(1)
                text = match.group(2)
                story.append(Paragraph(f"{num} {cls.convert_md_to_html(text)}", bullet_style))
            else:
                story.append(Paragraph(cls.convert_md_to_html(line_strip), body_style))
                
        if in_table and table_rows:
            t = Table(table_rows)
            t.setStyle(table_style)
            story.append(t)
            
        # Draw footer callback
        def draw_footer_callback(canvas, doc):
            canvas.saveState()
            canvas.setFont('Helvetica', 8)
            canvas.setFillColor(colors.HexColor('#787878'))
            canvas.drawString(54, 30, "AI Research — Verify citations before filing")
            canvas.drawRightString(doc.pagesize[0] - 54, 30, f"Page {doc.page}")
            canvas.restoreState()
            
        doc_pdf.build(story, onFirstPage=draw_footer_callback, onLaterPages=draw_footer_callback)
        
        output.pdf_path = f"/media/research/{output_id}.pdf"
        await db.commit()
        return pdf_path
