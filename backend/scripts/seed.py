import asyncio
import bcrypt
import uuid
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload

from models.clm import (
    async_session, User, ContractTemplate, VariableField, 
    TemplateCategory, FieldType, ClauseLibrary, FallbackClause, RiskLevel
)
from core.config import ADMIN_EMAIL, ADMIN_PASSWORD

async def async_seed_data():
    print(f"Checking for admin user with email {ADMIN_EMAIL}...")
    async with async_session() as session:
        # Check if user already exists
        query = select(User).where(User.email == ADMIN_EMAIL)
        result = await session.execute(query)
        admin = result.scalar_one_or_none()
        
        if not admin:
            print("Admin not found. Creating admin user...")
            hashed = bcrypt.hashpw(ADMIN_PASSWORD.encode("utf-8"), bcrypt.gensalt(10)).decode("utf-8")
            admin = User(
                id="a1",  # Matches the seeded admin ID
                email=ADMIN_EMAIL,
                firstName="Marcus",
                lastName="Thorne",
                role="ADMIN",
                is_active=True,
                hashed_password=hashed
            )
            session.add(admin)
            await session.commit()
            print("Admin user seeded successfully!")
        else:
            print("Admin user already exists.")

        # Seed Contract Templates if none exist
        templates_query = select(ContractTemplate)
        templates_result = await session.execute(templates_query)
        existing_templates = templates_result.scalars().all()
        
        if not existing_templates:
            print("No templates found. Seeding default templates...")
            
            # 1. NDA Template
            nda_id = uuid.uuid4()
            nda_tpl = ContractTemplate(
                id=nda_id,
                name="Mutual Non-Disclosure Agreement (NDA)",
                description="Standard mutual NDA for initial commercial partnerships and joint venture discussions.",
                body_template="MUTUAL NON-DISCLOSURE AGREEMENT\n\nThis Mutual Non-Disclosure Agreement (\"Agreement\") is entered into on {{EFFECTIVE_DATE}} by and between LexDocx Legal Partners (\"Disclosing Party\") and {{COUNTERPARTY_NAME}} (\"Recipient\"), with its principal address at {{COUNTERPARTY_EMAIL}}.",
                category=TemplateCategory.NDA,
                created_by="a1",
                is_active=True
            )
            session.add(nda_tpl)
            
            nda_vars = [
                VariableField(
                    id=uuid.uuid4(),
                    template_id=nda_id,
                    token_name="COUNTERPARTY_NAME",
                    display_label="Counterparty Company Name",
                    field_type=FieldType.text,
                    is_required=True,
                    default_value=""
                ),
                VariableField(
                    id=uuid.uuid4(),
                    template_id=nda_id,
                    token_name="COUNTERPARTY_EMAIL",
                    display_label="Counterparty Business Email",
                    field_type=FieldType.text,
                    is_required=True,
                    default_value=""
                ),
                VariableField(
                    id=uuid.uuid4(),
                    template_id=nda_id,
                    token_name="EFFECTIVE_DATE",
                    display_label="Agreement Effective Date",
                    field_type=FieldType.date,
                    is_required=True,
                    default_value=""
                )
            ]
            for v in nda_vars:
                session.add(v)

            # 2. SLA Template
            sla_id = uuid.uuid4()
            sla_tpl = ContractTemplate(
                id=sla_id,
                name="Software Service Level Agreement (SLA)",
                description="Software-as-a-Service uptime guarantees, service levels, and customer support standards.",
                body_template="SERVICE LEVEL AGREEMENT\n\nThis Service Level Agreement (\"SLA\") defines the support and uptime commitments for SaaS platforms provided by LexDocx to {{COUNTERPARTY_NAME}}.\n\n1. Uptime SLA: Provider guarantees a {{UPTIME_PERCENT}}% monthly service uptime. In the event of breach, client shall be entitled to service credits.\n\n2. Term: The initial term of this SLA is {{TERM_MONTHS}} months.",
                category=TemplateCategory.SLA,
                created_by="a1",
                is_active=True
            )
            session.add(sla_tpl)
            
            sla_vars = [
                VariableField(
                    id=uuid.uuid4(),
                    template_id=sla_id,
                    token_name="COUNTERPARTY_NAME",
                    display_label="Client Legal Name",
                    field_type=FieldType.text,
                    is_required=True,
                    default_value=""
                ),
                VariableField(
                    id=uuid.uuid4(),
                    template_id=sla_id,
                    token_name="UPTIME_PERCENT",
                    display_label="Uptime SLA Percentage",
                    field_type=FieldType.number,
                    is_required=True,
                    default_value="99.9"
                ),
                VariableField(
                    id=uuid.uuid4(),
                    template_id=sla_id,
                    token_name="TERM_MONTHS",
                    display_label="Contract Term (Months)",
                    field_type=FieldType.number,
                    is_required=True,
                    default_value="12"
                )
            ]
            for v in sla_vars:
                session.add(v)

            await session.commit()
            print("Templates and Variable fields seeded successfully!")

        # Seed Clause Library if empty
        clauses_query = select(ClauseLibrary)
        clauses_result = await session.execute(clauses_query)
        existing_clauses = clauses_result.scalars().all()
        
        if not existing_clauses:
            print("No clauses found. Seeding default Clause Library...")
            
            # Clause 1: Indemnification
            clause1_id = uuid.uuid4()
            clause1 = ClauseLibrary(
                id=clause1_id,
                title="Indemnification",
                category="Liability",
                standard_language="Each Party shall defend, indemnify, and hold harmless the other Party and its affiliates, directors, officers, and employees from and against any third-party claims, liabilities, losses, damages, and expenses (including reasonable attorneys' fees) arising out of or relating to the indemnifying Party's material breach of this Agreement, gross negligence, or willful misconduct.",
                risk_level=RiskLevel.Low,
                is_active=True,
                created_by="a1"
            )
            session.add(clause1)
            
            fb1 = FallbackClause(
                id=uuid.uuid4(),
                parent_clause_id=clause1_id,
                fallback_language="Each Party shall indemnify and hold harmless the other Party only for direct damages resulting from gross negligence or willful misconduct, excluding any third-party intellectual property claims or data breaches.",
                risk_level=RiskLevel.Medium,
                rank=1,
                rationale="Limit scope of indemnification to direct proven damages and exclude third-party claims to reduce risk exposure.",
                approved_by="a1"
            )
            session.add(fb1)

            # Clause 2: Limitation of Liability
            clause2_id = uuid.uuid4()
            clause2 = ClauseLibrary(
                id=clause2_id,
                title="Limitation of Liability",
                category="Liability",
                standard_language="IN NO EVENT SHALL EITHER PARTY BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, PUNITIVE, OR CONSEQUENTIAL DAMAGES, OR ANY LOSS OF PROFITS, REVENUE, DATA, OR DATA USE. PROVIDER'S TOTAL AGGREGATE LIABILITY FOR ALL CLAIMS ARISING OUT OF THIS AGREEMENT SHALL NOT EXCEED THE TOTAL FEES PAID BY CLIENT IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM.",
                risk_level=RiskLevel.Low,
                is_active=True,
                created_by="a1"
            )
            session.add(clause2)
            
            fb2 = FallbackClause(
                id=uuid.uuid4(),
                parent_clause_id=clause2_id,
                fallback_language="IN NO EVENT SHALL EITHER PARTY BE LIABLE FOR CONSEQUENTIAL, SPECIAL, OR CONSEQUENTIAL DAMAGES. EACH PARTY'S LIABILITY IS CAPPED AT A FIXED AMOUNT OF $50,000.",
                risk_level=RiskLevel.Medium,
                rank=1,
                rationale="Sets a fixed monetary liability cap of $50,000, which protects the firm in contracts where 12-month fees are very high.",
                approved_by="a1"
            )
            session.add(fb2)

            await session.commit()
            print("Clause Library and Fallbacks seeded successfully!")
            
def seed_data():
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(async_seed_data())
    except RuntimeError:
        asyncio.run(async_seed_data())

if __name__ == "__main__":
    seed_data()
