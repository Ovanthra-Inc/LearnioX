from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query, status

from app.api.deps import (
    get_automation_service,
    get_current_active_user,
    require_permission,
)
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.automation import (
    AutomationDefinition,
    AutomationLogResponse,
    AutomationStatsResponse,
    AutomationTriggerRequest,
    AutomationTriggerResponse,
    AutomationUpdateRequest,
)
from app.services.automation_service import AutomationService

router = APIRouter(prefix="/institutions/{institution_id}/automations", tags=["Institution Automations"])


@router.get(
    "",
    summary="List Institution Operational Automations & Status",
    response_model=APIResponse[List[AutomationDefinition]],
)
async def list_institution_automations(
    institution_id: UUID,
    service: AutomationService = Depends(get_automation_service),
    _: bool = Depends(require_permission("institution:manage")),
):
    """
    Returns the complete operational automation catalog for the institution,
    combining platform defaults with custom institution overrides.
    """
    results = await service.list_automations(institution_id)
    return APIResponse.ok(data=results, message="Institution automations retrieved")


@router.get(
    "/stats",
    summary="Get Institution Automation Key Metrics",
    response_model=APIResponse[AutomationStatsResponse],
)
async def get_automation_stats(
    institution_id: UUID,
    service: AutomationService = Depends(get_automation_service),
    _: bool = Depends(require_permission("institution:manage")),
):
    """
    Returns high-level automation KPI metrics including total automations active,
    estimated monthly creator hours saved, and total executions.
    """
    stats = await service.get_stats(institution_id)
    return APIResponse.ok(data=stats, message="Automation stats retrieved")


@router.put(
    "/{automation_id}",
    summary="Configure Automation Recipe (Enable/Disable & Rules)",
    response_model=APIResponse[AutomationDefinition],
)
async def update_institution_automation(
    institution_id: UUID,
    automation_id: str,
    payload: AutomationUpdateRequest,
    service: AutomationService = Depends(get_automation_service),
    _: bool = Depends(require_permission("institution:manage")),
):
    """
    Updates the enabled status, autonomy level, or custom configuration parameters
    for a specific automation recipe in this institution.
    """
    updated = await service.update_automation(institution_id, automation_id, payload)
    return APIResponse.ok(data=updated, message=f"Automation '{automation_id}' updated successfully")


@router.post(
    "/{automation_id}/trigger",
    summary="Trigger or Simulate Automation Execution",
    response_model=APIResponse[AutomationTriggerResponse],
    status_code=status.HTTP_200_OK,
)
async def trigger_institution_automation(
    institution_id: UUID,
    automation_id: str,
    payload: AutomationTriggerRequest,
    current_user: User = Depends(get_current_active_user),
    service: AutomationService = Depends(get_automation_service),
    _: bool = Depends(require_permission("institution:manage")),
):
    """
    Manually triggers an automation workflow or generates a dry-run execution preview.
    Records the execution trace in the institution's audit log.
    """
    result = await service.trigger_automation(
        institution_id=institution_id,
        automation_id=automation_id,
        payload=payload,
        triggered_by_user_id=current_user.id,
    )
    return APIResponse.ok(data=result, message=result.message)


@router.get(
    "/logs",
    summary="List Automation Forensic Execution Audit Logs",
    response_model=APIResponse[List[AutomationLogResponse]],
)
async def list_automation_logs(
    institution_id: UUID,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service: AutomationService = Depends(get_automation_service),
    _: bool = Depends(require_permission("institution:manage")),
):
    """
    Retrieves the chronological audit log of all automation executions,
    including status, records affected, duration, and error traces.
    """
    logs = await service.list_execution_logs(institution_id, limit=limit, offset=offset)
    return APIResponse.ok(data=logs, message="Automation execution logs retrieved")
