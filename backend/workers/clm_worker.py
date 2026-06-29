import os
import asyncio
import logging
import uuid
from typing import Dict, Any
from celery import Celery

CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://redis:6379/0")
celery_app = Celery("clm_tasks", broker=CELERY_BROKER_URL, backend=CELERY_BROKER_URL)

from models.clm import async_session
from services.ai_review import ContractAIService
from services.metadata_extractor import MetadataExtractionService
from services.esignature import ESignatureService
from services.notifications import NotificationService
from services.document_assembly import DocumentAssemblyService
from services.contract_workflow import ContractWorkflowService

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("clm_worker")

# Instantiate services
doc_assembly = DocumentAssemblyService()
workflow = ContractWorkflowService(doc_assembly_service=doc_assembly)
ai_service = ContractAIService(doc_assembly_service=doc_assembly)
metadata_service = MetadataExtractionService()
esign_service = ESignatureService()
notification_service = NotificationService(
    esignature_service=esign_service, 
    metadata_service=metadata_service
)

from core.active_tasks import active_reviews


async def task_analyze_draft(contract_id: uuid.UUID, markdown_path: str, is_counterparty: bool):
    """
    Background task to analyze contract markdown (either counterparty draft or current draft)
    and send approval notifications if counterparty.
    """
    logger.info(f"[Worker] Starting task_analyze_draft for contract {contract_id} (is_counterparty={is_counterparty})")
    try:
        if not os.path.exists(markdown_path):
            raise FileNotFoundError(f"Markdown file not found at {markdown_path}")
            
        with open(markdown_path, "r", encoding="utf-8") as f:
            markdown_text = f.read()

        async with async_session() as db:
            try:
                # Analyze draft using the new chunked markdown analysis method
                await ai_service.analyze_contract_markdown(contract_id, markdown_text, is_counterparty, db)
                
                # Notify partner if it is a counterparty draft
                if is_counterparty:
                    await notification_service.notify_approval_required(contract_id, db)
                    
                logger.info(f"[Worker] Completed task_analyze_draft for contract {contract_id} successfully")
            except Exception as e:
                logger.error(f"[Worker] Error in task_analyze_draft for contract {contract_id}: {str(e)}")
                raise e
    finally:
        active_reviews.discard(contract_id)



async def task_extract_metadata(contract_id: uuid.UUID):
    """
    Background task to parse executed contract PDF using Gemini
    and extract dates and value parameters.
    """
    logger.info(f"[Worker] Starting task_extract_metadata for contract {contract_id}")
    async with async_session() as db:
        try:
            await metadata_service.extract_and_store(contract_id, db)
            logger.info(f"[Worker] Completed task_extract_metadata for contract {contract_id} successfully")
        except Exception as e:
            logger.error(f"[Worker] Error in task_extract_metadata for contract {contract_id}: {str(e)}")
            raise e


async def task_finalize_execution(contract_id: uuid.UUID, signer_data: Dict[str, Any]):
    """
    Sequentially executes signature block rendering, audit ledger logging,
    integrity hashing, workflow updates, metadata extraction, and notifications.
    """
    logger.info(f"[Worker] Starting task_finalize_execution for contract {contract_id}")
    async with async_session() as db:
        try:
            # 1. Append signature block to final PDF
            logger.info("[Worker Step 1/6] Appending signature block...")
            await esign_service.append_signature_block(contract_id, signer_data, db)
            
            # 2. Generate signed audit ledger
            logger.info("[Worker Step 2/6] Generating audit ledger...")
            await esign_service.generate_audit_ledger(contract_id, db)
            
            # 3. Compute and store integrity hash
            logger.info("[Worker Step 3/6] Computing file integrity hash...")
            await doc_assembly.compute_and_store_hash(contract_id, db)
            
            # 4. Update workflow state to Executed
            logger.info("[Worker Step 4/6] Registering signature on workflow...")
            await workflow.record_signature(contract_id, signer_data, db)
            
            # 5. Extract metadata from executed PDF
            logger.info("[Worker Step 5/6] Extracting metadata parameters...")
            await metadata_service.extract_and_store(contract_id, db)
            
            # 6. Send executed copies and renewal alerts to all parties
            logger.info("[Worker Step 6/6] Dispatching final notification copies...")
            await notification_service.notify_contract_executed(contract_id, db)
            
            logger.info(f"[Worker] Completed task_finalize_execution for contract {contract_id} successfully")
        except Exception as e:
            logger.error(f"[Worker] Finalize execution failed at step: {str(e)}")
            # Stop sequence and raise
            raise e


# Helper to run a task in a separate background thread / task without blocking FastAPI request
def run_background_task(coro):
    """Fires a coroutine into the running event loop as a background task."""
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(coro)
        logger.info("Background task successfully scheduled.")
    except RuntimeError:
        # Fallback if no loop is running (e.g. CLI script testing)
        asyncio.run(coro)
