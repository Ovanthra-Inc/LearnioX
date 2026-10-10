from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class SetupAgentRequest(BaseModel):
    prompt: str = Field(..., min_length=5, description="Natural language prompt from creator")
    institution_id: Optional[str] = Field(None, description="Optional UUID of active institution")
    execute_immediately: bool = Field(True, description="Execute plan immediately or return dry-run preview")


class AgentPlanStep(BaseModel):
    step_id: str
    action: str  # PROVISION_COURSE, PROVISION_COMMUNITY, SCHEDULE_LIVE, GENERATE_QUIZ
    target_service: str  # server-service, live-service, ai-service
    title: str
    description: str
    parameters: Dict[str, Any]
    status: str = "PENDING"  # PENDING, RUNNING, COMPLETED, FAILED, SKIPPED
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


class AgentExecutionPlan(BaseModel):
    title: str
    summary: str
    estimated_steps: int
    steps: List[AgentPlanStep]


class SetupAgentResponse(BaseModel):
    success: bool
    message: str
    plan: AgentExecutionPlan
    created_entities: Dict[str, Any] = Field(default_factory=dict)
    execution_duration_ms: Optional[float] = None


class ExecutePlanRequest(BaseModel):
    plan: AgentExecutionPlan
    institution_id: Optional[str] = None

