import uuid
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from pydantic import BaseModel

from core.rbac import get_db, get_current_user, RoleChecker
from models.clm import ContractTemplate, VariableField, User, TemplateCategory, FieldType

router = APIRouter(prefix="/templates", tags=["Templates"])


# ─── PYDANTIC MODELS ───
class VariableFieldSchema(BaseModel):
    token_name: str
    display_label: str
    field_type: FieldType
    is_required: bool = True
    default_value: Optional[str] = None
    options_json: Optional[Dict[str, Any]] = None


class TemplateCreateSchema(BaseModel):
    name: str
    description: Optional[str] = None
    body_template: str  # Jinja2 template body
    category: TemplateCategory
    variables: List[VariableFieldSchema]


# ─── ROUTE HANDLERS ───

@router.get("/", response_model=List[Dict[str, Any]])
async def list_templates(
    current_user: User = Depends(RoleChecker(["ADMIN", "ASSOCIATE"])),
    db: AsyncSession = Depends(get_db)
):
    """
    Lists all available contract templates.
    Accessible to Admin and Associate.
    """
    query = select(ContractTemplate).options(selectinload(ContractTemplate.variables))
    result = await db.execute(query)
    templates = result.scalars().all()
    
    return [
        {
            "id": t.id,
            "name": t.name,
            "description": t.description,
            "category": t.category,
            "is_active": t.is_active,
            "variables": [
                {
                    "id": v.id,
                    "token_name": v.token_name,
                    "display_label": v.display_label,
                    "field_type": v.field_type,
                    "is_required": v.is_required,
                    "default_value": v.default_value,
                    "options_json": v.options_json
                } for v in t.variables
            ]
        } for t in templates
    ]


@router.get("/{id}/fields", response_model=List[Dict[str, Any]])
async def get_template_fields(
    id: uuid.UUID,
    current_user: User = Depends(RoleChecker(["ADMIN", "ASSOCIATE"])),
    db: AsyncSession = Depends(get_db)
):
    """
    Retrieves all VariableFields associated with the template.
    """
    query = select(ContractTemplate).where(ContractTemplate.id == id).options(selectinload(ContractTemplate.variables))
    result = await db.execute(query)
    template = result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
        
    return [
        {
            "id": v.id,
            "token_name": v.token_name,
            "display_label": v.display_label,
            "field_type": v.field_type.value,
            "is_required": v.is_required,
            "default_value": v.default_value,
            "options_json": v.options_json
        } for v in template.variables
    ]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_template(
    payload: TemplateCreateSchema,
    current_user: User = Depends(RoleChecker(["ADMIN"])),
    db: AsyncSession = Depends(get_db)
):
    """
    Creates a new contract template and registers its associated variable fields.
    Enforces RBAC: Admin only.
    """
    template_id = uuid.uuid4()
    
    new_template = ContractTemplate(
        id=template_id,
        name=payload.name,
        description=payload.description,
        body_template=payload.body_template,
        category=payload.category,
        created_by=current_user.id,
        is_active=True
    )
    db.add(new_template)
    
    # Save variables
    for var in payload.variables:
        new_var = VariableField(
            id=uuid.uuid4(),
            template_id=template_id,
            token_name=var.token_name,
            display_label=var.display_label,
            field_type=var.field_type,
            is_required=var.is_required,
            default_value=var.default_value,
            options_json=var.options_json
        )
        db.add(new_var)
        
    await db.commit()
    
    return {
        "id": template_id,
        "name": payload.name,
        "category": payload.category.value,
        "variables_count": len(payload.variables)
    }
