import uuid
import logging
from datetime import datetime
from typing import Dict, Any, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from models.legal_research import PromptVersion
from services.legal_research_prompts import MASTER_SYSTEM_PROMPT, MODE_PROMPTS

logger = logging.getLogger("lexdocx.services.prompt_manager")


class PromptManager:

    @classmethod
    async def get_active_prompt(cls, research_type: str, db: AsyncSession) -> Dict[str, Any]:
        """Loads active PromptVersion for the given research type, falling back to defaults."""
        q = select(PromptVersion).where(
            PromptVersion.research_type == research_type,
            PromptVersion.is_active == True
        )
        res = await db.execute(q)
        active_ver = res.scalar_one_or_none()

        if active_ver:
            return {
                "system_prompt": active_ver.system_prompt,
                "mode_prompts": active_ver.mode_prompts
            }

        # Fallback to local prompt files
        fallback_mode = MODE_PROMPTS.get(research_type, "")
        return {
            "system_prompt": MASTER_SYSTEM_PROMPT,
            "mode_prompts": {research_type: fallback_mode}
        }

    @classmethod
    async def activate_version(cls, version_id: uuid.UUID, admin_user: Any, db: AsyncSession) -> PromptVersion:
        """Deactivates current active version of the same type and activates the target version."""
        # 1. Fetch version
        q = select(PromptVersion).where(PromptVersion.id == version_id)
        res = await db.execute(q)
        target = res.scalar_one_or_none()
        if not target:
            raise ValueError("Prompt version not found")

        # 2. Deactivate others of same type
        stmt = (
            update(PromptVersion)
            .where(
                PromptVersion.research_type == target.research_type,
                PromptVersion.id != version_id
            )
            .values(is_active=False)
        )
        await db.execute(stmt)

        # 3. Activate target
        target.is_active = True
        target.activated_at = datetime.utcnow()
        await db.commit()
        return target

    @classmethod
    async def create_version(cls, data: Dict[str, Any], admin_user: Any, db: AsyncSession) -> PromptVersion:
        """Creates a new prompt version (is_active=False by default)."""
        new_version = PromptVersion(
            id=uuid.uuid4(),
            version_tag=data["version_tag"],
            research_type=data["research_type"],
            system_prompt=data["system_prompt"],
            mode_prompts=data["mode_prompts"],
            changelog=data["changelog"],
            is_active=False,
            created_by=admin_user.id,
            created_at=datetime.utcnow(),
            performance_notes=data.get("performance_notes")
        )
        db.add(new_version)
        await db.commit()
        return new_version
