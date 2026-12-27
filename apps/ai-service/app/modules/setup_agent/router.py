import logging
from typing import Optional
from fastapi import APIRouter, Request, status
from app.schemas.response import APIResponse
from app.modules.setup_agent.schemas import (
    SetupAgentRequest,
    AgentExecutionPlan,
    SetupAgentResponse,
    ExecutePlanRequest,
)
from app.modules.setup_agent.orchestrator import SetupAgentOrchestrator

logger = logging.getLogger("ai-service.setup_agent")

router = APIRouter(prefix="/setup-agent", tags=["Institution AI Setup Agent"])
orchestrator = SetupAgentOrchestrator()


@router.post(
    "/plan",
    summary="Generate Turnkey Academy Setup Plan (Dry-Run Preview)",
    response_model=APIResponse[AgentExecutionPlan],
    status_code=status.HTTP_200_OK,
)
async def generate_setup_plan(request: SetupAgentRequest):
    """
    Analyzes natural language creator instructions and compiles a structured,
    dependency-ordered multi-service execution plan (Course CMS, Community, Live WebRTC, AI Quizzes).
    """
    logger.info(f"Generating setup plan for prompt: '{request.prompt[:60]}...'")
    plan = await orchestrator.generate_plan(
        prompt=request.prompt,
        institution_id=request.institution_id,
    )
    return APIResponse.ok(
        data=plan,
        message=f"Autonomous plan synthesized with {len(plan.steps)} steps",
    )


def _extract_auth_token(http_req: Request) -> str | None:
    auth_header = http_req.headers.get("authorization", "")
    token = auth_header.replace("Bearer ", "").strip() if auth_header else ""
    if not token:
        token = (http_req.cookies.get("access_token") or "").strip()
    return token or None


@router.post(
    "/execute",
    summary="Execute Turnkey Academy Plan (Saga Multi-Service Provisioning)",
    response_model=APIResponse[SetupAgentResponse],
    status_code=status.HTTP_200_OK,
)
async def execute_setup_plan(
    request: ExecutePlanRequest,
    http_req: Request,
):
    """
    Executes a validated plan step-by-step across server-service, live-service, and ai-service.
    """
    user_id = http_req.headers.get("x-user-id")
    request_id = http_req.headers.get("x-request-id")
    auth_token = _extract_auth_token(http_req)
    institution_id = http_req.headers.get("x-institution-id")

    logger.info(f"Executing setup plan '{request.plan.title}' with {len(request.plan.steps)} steps for user {user_id}")
    result = await orchestrator.execute_plan(
        plan=request.plan,
        creator_id=user_id,
        auth_token=auth_token,
        request_id=request_id,
        institution_id=institution_id,
    )
    return APIResponse.ok(
        data=result,
        message=result.message,
    )


@router.post(
    "/generate-and-execute",
    summary="Generate & Immediately Execute Academy Setup Plan",
    response_model=APIResponse[SetupAgentResponse],
    status_code=status.HTTP_200_OK,
)
async def generate_and_execute(
    request: SetupAgentRequest,
    http_req: Request,
):
    """
    End-to-end autonomous setup in a single invocation:
    Compiles plan from natural language and immediately provisions all resources.
    """
    user_id = http_req.headers.get("x-user-id")
    request_id = http_req.headers.get("x-request-id")
    auth_token = _extract_auth_token(http_req)
    institution_id = request.institution_id or http_req.headers.get("x-institution-id")

    logger.info(f"Autonomous setup invoked for prompt: '{request.prompt[:60]}...'")
    plan = await orchestrator.generate_plan(
        prompt=request.prompt,
        institution_id=institution_id,
    )

    result = await orchestrator.execute_plan(
        plan=plan,
        creator_id=user_id,
        auth_token=auth_token,
        request_id=request_id,
        institution_id=institution_id,
    )
    return APIResponse.ok(
        data=result,
        message=result.message,
    )
