from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user, get_db, require_permission
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.module_installation import SetModuleEnabledRequest
from app.services.module_installation_service import (
    list_institution_modules,
    set_institution_module_enabled,
)

router = APIRouter(prefix="/institutions", tags=["Institution Modules"])


@router.get("/{institution_id}/modules")
async def get_modules(
    institution_id: UUID,
    _: bool = Depends(require_permission("institution.settings")),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[dict[str, Any]]]:
    modules = await list_institution_modules(db, institution_id)
    return APIResponse.ok(data=modules, message="Institution modules retrieved")


@router.put("/{institution_id}/modules/{module_id}")
async def update_module_activation(
    institution_id: UUID,
    module_id: str,
    body: SetModuleEnabledRequest,
    current_user: User = Depends(get_current_active_user),
    _: bool = Depends(require_permission("institution.settings")),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[dict[str, Any]]]:
    modules = await set_institution_module_enabled(
        db=db,
        institution_id=institution_id,
        module_id=module_id,
        enabled=body.enabled,
        actor_id=current_user.id,
    )
    return APIResponse.ok(data=modules, message="Module activation updated")
