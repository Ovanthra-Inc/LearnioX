from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, get_optional_user
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.analytics import (
    ExperimentAssignmentResponse,
    ExperimentResponse,
    RecordExposureRequest,
)
from app.services.experiment_service import ExperimentService

router = APIRouter(prefix="/experiments", tags=["A/B Testing & Experiments"])


def get_experiment_service(db: AsyncSession = Depends(get_db)) -> ExperimentService:
    return ExperimentService(db)


@router.get(
    "",
    response_model=APIResponse[List[ExperimentResponse]],
    summary="List Active Experiments",
)
async def list_active_experiments(
    service: ExperimentService = Depends(get_experiment_service),
):
    await service.initialize_default_experiments_if_needed()
    exps = await service.repo.list_active_experiments()
    data = [
        ExperimentResponse(
            id=e.id,
            key=e.key,
            name=e.name,
            description=e.description,
            status=e.status,
            traffic_percentage=e.traffic_percentage,
            target_metric=e.target_metric,
            variants=e.variants or [],
            created_at=e.created_at,
        )
        for e in exps
    ]
    return APIResponse.ok(data=data, message="Active experiments listed")


@router.get(
    "/{key}/assignment",
    response_model=APIResponse[ExperimentAssignmentResponse],
    summary="Get Deterministic Variant Assignment for User or Visitor",
)
async def get_experiment_assignment(
    key: str,
    anonymous_id: Optional[str] = Query(None, description="Client anonymous browser UUID"),
    current_user: Optional[User] = Depends(get_optional_user),
    service: ExperimentService = Depends(get_experiment_service),
):
    await service.initialize_default_experiments_if_needed()
    result = await service.get_variant_assignment(
        experiment_key=key,
        user_id=current_user.id if current_user else None,
        anonymous_id=anonymous_id,
    )
    return APIResponse.ok(data=result, message="Variant evaluated successfully")


@router.post(
    "/{key}/exposure",
    response_model=APIResponse[bool],
    summary="Record Experiment Exposure / Impression",
)
async def record_experiment_exposure(
    key: str,
    payload: RecordExposureRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    service: ExperimentService = Depends(get_experiment_service),
):
    await service.initialize_default_experiments_if_needed()
    recorded = await service.record_exposure(
        experiment_key=key,
        variant_id=payload.variant_id,
        user_id=current_user.id if current_user else None,
        anonymous_id=payload.anonymous_id,
        tenant_id=payload.tenant_id,
    )
    return APIResponse.ok(data=recorded, message="Exposure logged")
