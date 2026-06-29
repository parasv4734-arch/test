import uuid
from datetime import datetime, timedelta
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from models.clm import (
    Contract, SignatureRecord, ContractStatus, SignerRole, 
    User, CalendarEvent, CLMEventType
)
from core.exceptions import (
    InvalidStateTransitionError, ObjectNotFoundError, PermissionDeniedError
)
from core.rbac import create_jwt_token
from services.document_assembly import DocumentAssemblyService


class ContractWorkflowService:
    def __init__(self, doc_assembly_service: DocumentAssemblyService = None):
        self.doc_assembly_service = doc_assembly_service or DocumentAssemblyService()

    async def submit_for_approval(self, contract_id: uuid.UUID, requesting_user: User, db: AsyncSession):
        """
        Transitions contract status from Drafting to Pending_Partner_Approval.
        Freezes editing by locking the contract.
        Validates that the requesting user is the assigned associate.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # Validation: Assigned Associate check
        if contract.associate_id != requesting_user.id:
            raise PermissionDeniedError("Only the assigned Associate can submit this contract for approval.")

        # Validation: Current status check
        if contract.status != ContractStatus.Drafting:
            raise InvalidStateTransitionError(
                f"Cannot submit contract for approval. Expected status Drafting, got {contract.status.value}"
            )

        # Transition and Lock
        contract.status = ContractStatus.Pending_Partner_Approval
        contract.is_locked = True
        
        await db.commit()
        return contract

    async def approve_contract(self, contract_id: uuid.UUID, approving_user: User, db: AsyncSession):
        """
        Transitions contract status from Pending_Partner_Approval to Dispatched_For_Esign.
        Generates a 7-day expiration JWT token for client signature link and stores in esign_token.
        Validates that the approving user is an Admin.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()

        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # Validation: Admin check
        if approving_user.role != "ADMIN":
            raise PermissionDeniedError("Only Partners/Admins can approve contracts.")

        # Validation: Current status check
        if contract.status != ContractStatus.Pending_Partner_Approval:
            raise InvalidStateTransitionError(
                f"Cannot approve contract. Expected status Pending_Partner_Approval, got {contract.status.value}"
            )

        # Generate unique e-sign JWT token (7-day expiry)
        payload = {
            "contractId": str(contract.id),
            "counterpartyEmail": contract.counterparty_email,
            "role": SignerRole.Client.value,
            "type": "esign"
        }
        token = create_jwt_token(payload, expires_delta=timedelta(days=7))

        # Transition
        contract.status = ContractStatus.Dispatched_For_Esign
        contract.esign_token = token
        
        await db.commit()
        return contract

    async def record_signature(self, contract_id: uuid.UUID, signer_data: dict, db: AsyncSession):
        """
        Records a signature on the contract. If all required parties have signed,
        transitions the contract status to Executed, stamps executed_at,
        and computes the final document SHA-256 hash.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()

        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        if contract.status != ContractStatus.Dispatched_For_Esign:
            raise InvalidStateTransitionError(
                f"Cannot record signature. Contract is not in Dispatched_For_Esign state (current: {contract.status.value})"
            )

        # Create SignatureRecord
        signature = SignatureRecord(
            id=uuid.uuid4(),
            contract_id=contract_id,
            signer_name=signer_data["signer_name"],
            signer_email=signer_data["signer_email"],
            signer_role=SignerRole(signer_data["signer_role"]),
            ip_address=signer_data.get("ip_address"),
            signature_image_b64=signer_data.get("signature_image_b64"),
            audit_json=signer_data.get("audit_json", {})
        )
        db.add(signature)
        await db.flush()

        # Check if all required signers have signed
        # Required signers: 
        # 1. At least one Client (role = Client)
        sig_query = select(SignatureRecord).where(SignatureRecord.contract_id == contract_id)
        sig_result = await db.execute(sig_query)
        signatures = sig_result.scalars().all()

        has_client = any(s.signer_role == SignerRole.Client for s in signatures)

        if has_client:
            # Transition to Executed
            contract.status = ContractStatus.Executed
            contract.executed_at = datetime.utcnow()
            
            # Save final PDF
            await self.doc_assembly_service.compile_to_pdf(contract_id, db)

            # Append visual signature block
            try:
                from services.esignature import ESignatureService
                esign_service = ESignatureService()
                await esign_service.append_signature_block(contract_id, signer_data, db)
            except Exception as e:
                print(f"Failed to append visual signature block: {str(e)}")

            # Save final PDF and calculate hash
            await self.doc_assembly_service.compute_and_store_hash(contract_id, db)

        await db.commit()
        return contract

    async def suggest_changes(self, contract_id: uuid.UUID, suggested_changes: str, db: AsyncSession):
        """
        Transition contract to Reviewed status and record the client's suggested changes.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")
            
        if contract.status != ContractStatus.Dispatched_For_Esign:
            raise InvalidStateTransitionError("Contract is not open for signatures or changes.")
            
        contract.status = ContractStatus.Reviewed
        contract.suggested_changes = suggested_changes
        await db.commit()
        return contract

    async def agree_to_changes(self, contract_id: uuid.UUID, updated_body_template: str, db: AsyncSession):
        """
        Incorporate suggested changes, regenerate docx draft, and reset status to Dispatched_For_Esign.
        Generates and returns a new e-signature JWT token.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")
            
        if contract.status != ContractStatus.Reviewed:
            raise InvalidStateTransitionError("Contract is not in Reviewed status.")
            
        # Update body template override inside filled_variables_json
        variables = dict(contract.filled_variables_json or {})
        variables["_template_body_override"] = updated_body_template
        contract.filled_variables_json = variables
        
        # Regenerate draft
        await self.doc_assembly_service.generate_draft(contract_id, variables, db)
        
        # Reset suggested changes
        contract.suggested_changes = None
        
        # Generate new esign_token (re-issue e-signature invite)
        from datetime import timedelta
        from core.rbac import create_jwt_token
        payload = {
            "contractId": str(contract.id),
            "counterpartyEmail": contract.counterparty_email,
            "role": SignerRole.Client.value,
            "type": "esign"
        }
        token = create_jwt_token(payload, expires_delta=timedelta(days=7))
        contract.esign_token = token
        
        # Transition back to Dispatched_For_Esign
        contract.status = ContractStatus.Dispatched_For_Esign
        await db.commit()
        
        return contract, token

    async def disagree_to_changes(self, contract_id: uuid.UUID, db: AsyncSession):
        """
        Confirms disagreement with suggested changes. Keeps status in Reviewed.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")
            
        if contract.status != ContractStatus.Reviewed:
            raise InvalidStateTransitionError("Contract is not in Reviewed status.")
            
        return contract

    async def archive_contract(self, contract_id: uuid.UUID, admin_user: User, db: AsyncSession):
        """
        Archives an executed contract. Validates admin role.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
 
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")
 
        # Validation: Admin check
        if admin_user.role != "ADMIN":
            raise PermissionDeniedError("Only Admins can archive contracts.")
 
        # Validation: Current status check
        if contract.status != ContractStatus.Executed:
            raise InvalidStateTransitionError(
                f"Cannot archive contract. Expected status Executed, got {contract.status.value}"
            )
 
        # Transition
        contract.status = ContractStatus.Archived
        
        await db.commit()
        return contract
