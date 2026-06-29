import asyncio
import uuid
from sqlalchemy.future import select
from models.clm import async_session
from models.diligence import DiligenceProject, DiligenceChecklistItem, ChecklistCategory, ChecklistStatus

DEFAULT_CHECKLIST_ITEMS = [
    {
        "category": ChecklistCategory.Corporate,
        "item_label": "Review Articles of Incorporation, Bylaws, and Charter documents"
    },
    {
        "category": ChecklistCategory.Corporate,
        "item_label": "Inspect Board of Directors and Shareholder meeting minutes (past 5 years)"
    },
    {
        "category": ChecklistCategory.Financial,
        "item_label": "Analyze audited financial statements, tax returns, and general ledgers"
    },
    {
        "category": ChecklistCategory.Financial,
        "item_label": "Verify accounts receivable, debt schedules, and capital expenditure forecasts"
    },
    {
        "category": ChecklistCategory.Legal,
        "item_label": "Review material commercial contracts, vendor agreements, and joint venture deals"
    },
    {
        "category": ChecklistCategory.Legal,
        "item_label": "Evaluate pending, threatened, or past litigation, claims, and regulatory actions"
    },
    {
        "category": ChecklistCategory.Tax,
        "item_label": "Inspect federal, state, and local tax filings, audits, and transfer pricing documentation"
    },
    {
        "category": ChecklistCategory.IP,
        "item_label": "Verify patent portfolio, trademark filings, copyright registrations, and IP assignments"
    },
    {
        "category": ChecklistCategory.IP,
        "item_label": "Assess open-source software usage and proprietary code ownership compliance"
    },
    {
        "category": ChecklistCategory.Employment,
        "item_label": "Review executive compensation, employee benefit plans (ERISA), and labor union agreements"
    },
    {
        "category": ChecklistCategory.Environmental,
        "item_label": "Evaluate Phase I/II Environmental Site Assessments and environmental permit compliance"
    },
    {
        "category": ChecklistCategory.Regulatory,
        "item_label": "Validate compliance with FTC, SEC, antitrust laws, and import/export control regulations"
    }
]

async def seed_project_checklists():
    print("Starting M&A Due Diligence Checklist Seeding...")
    async with async_session() as session:
        # Load all diligence projects
        stmt = select(DiligenceProject)
        result = await session.execute(stmt)
        projects = result.scalars().all()
        
        if not projects:
            print("No Diligence Projects found to seed checklists for.")
            return

        for project in projects:
            # Check if project already has checklist items
            chk_stmt = select(DiligenceChecklistItem).where(DiligenceChecklistItem.project_id == project.id)
            chk_result = await session.execute(chk_stmt)
            existing_items = chk_result.scalars().all()
            
            if not existing_items:
                print(f"Seeding checklist items for project: {project.title} ({project.id})")
                for item in DEFAULT_CHECKLIST_ITEMS:
                    db_item = DiligenceChecklistItem(
                        id=uuid.uuid4(),
                        project_id=project.id,
                        category=item["category"],
                        item_label=item["item_label"],
                        status=ChecklistStatus.Pending,
                        assigned_to=None,
                        due_date=None,
                        notes=None
                    )
                    session.add(db_item)
                await session.commit()
                print(f"Seeded {len(DEFAULT_CHECKLIST_ITEMS)} checklist items successfully.")
            else:
                print(f"Checklist items already exist for project: {project.title} ({project.id}). Skipping.")

def run_seed():
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(seed_project_checklists())
    except RuntimeError:
        asyncio.run(seed_project_checklists())

if __name__ == "__main__":
    run_seed()
