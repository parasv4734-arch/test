import asyncio
import os
import uuid
import unittest
from datetime import datetime, date

from sqlalchemy.future import select
from models.clm import async_session, User, Matter
from models.legal_research import (
    ResearchSession, ResearchMessage, ResearchDocument, DocumentChunk,
    ResearchOutput, TrainingFeedback, LegalKnowledgeBase, ResearchType,
    Jurisdiction, SessionStatus, MessageRole, MessageType, DocumentFormat,
    ProcessingStatus, OutputType, EntryType
)
from services.research_file_pipeline import ResearchFilePipeline
from services.legal_research_ai import LegalResearchAIService


class TestLegalResearch(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        self.session_id = uuid.uuid4()
        self.db = async_session()

        # Check/create a test user and case to associate with our research session
        result = await self.db.execute(select(User).limit(1))
        self.user = result.scalar_one_or_none()
        if not self.user:
            self.user = User(
                id="test-user-id",
                email="test_advocate@lexdocx.com",
                firstName="Jane",
                lastName="Doe",
                role="ADMIN",
                is_active=True
            )
            self.db.add(self.user)
            await self.db.commit()

        result = await self.db.execute(select(Matter).limit(1))
        self.matter = result.scalar_one_or_none()
        if not self.matter:
            self.matter = Matter(
                id="test-matter-id",
                caseNumber="CN-2026-9999",
                name="Test Legal Research Matter",
                practiceArea="IPLaw",
                status="Active",
                clientId="client-999"
            )
            self.db.add(self.matter)
            await self.db.commit()

    async def asyncTearDown(self):
        await self.db.close()

    def test_detect_format(self):
        # Create small test files
        workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        scratch_dir = os.path.join(workspace_root, "scratch")
        os.makedirs(scratch_dir, exist_ok=True)
        
        pdf_file = os.path.join(scratch_dir, "test_file.pdf")
        docx_file = os.path.join(scratch_dir, "test_file.docx")
        txt_file = os.path.join(scratch_dir, "test_file.txt")

        with open(pdf_file, "wb") as f:
            f.write(b"%PDF-1.4\nSome pdf content")
        with open(docx_file, "wb") as f:
            f.write(b"PK\x03\x04\nSome docx zip content")
        with open(txt_file, "wb") as f:
            f.write(b"Normal text file contents")

        self.assertEqual(ResearchFilePipeline.detect_format(pdf_file), "PDF")
        self.assertEqual(ResearchFilePipeline.detect_format(docx_file), "DOCX")
        self.assertEqual(ResearchFilePipeline.detect_format(txt_file), "TXT")

    def test_clean_markdown(self):
        raw_text = "Page 1 of 5\n- 12 -\nSection 138 of NI Act\n(2021) 12 SCC 345\n\n\n\nSome text-\nline"
        clean = ResearchFilePipeline.clean_markdown(raw_text)
        
        # Section marker bolded
        self.assertIn("**Section 138**", clean)
        # Citation normalized
        self.assertIn("**(2021) 12 SCC 345**", clean)
        # Lone hyphens across lines fixed
        self.assertIn("textline", clean)
        # Header/footer pages and page numbers removed
        self.assertNotIn("Page 1 of 5", clean)
        self.assertNotIn("- 12 -", clean)

    def test_citation_detection(self):
        sample_response = "As ruled in Maneka Gandhi v. Union of India (1978) 1 SCC 248 and AIR 2023 SC 456."
        citations = LegalResearchAIService.detect_citations(sample_response)
        self.assertEqual(len(citations), 2)
        citation_texts = [c["text"] for c in citations]
        self.assertIn("(1978) 1 SCC 248", citation_texts)
        self.assertIn("AIR 2023 SC 456", citation_texts)

    async def test_session_creation(self):
        class MockData:
            title = "Constitutional validity of Section 138"
            matter_id = self.matter.id
            research_type = ResearchType.CaseLaw
            jurisdiction = Jurisdiction.SupremeCourt
            jurisdiction_custom = None

        session = await LegalResearchAIService.create_session(MockData(), self.user, self.db)
        self.assertIsNotNone(session.id)
        
        # Verify message created
        result = await self.db.execute(
            select(ResearchMessage).where(ResearchMessage.session_id == session.id)
        )
        messages = result.scalars().all()
        self.assertEqual(len(messages), 1)
        self.assertEqual(messages[0].role, MessageRole.System)
        self.assertIn("LEXIS", messages[0].content)

        # Cleanup
        await self.db.delete(messages[0])
        await self.db.delete(session)
        await self.db.commit()


if __name__ == "__main__":
    unittest.main()
