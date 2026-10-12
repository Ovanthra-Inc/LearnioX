from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AutomationDefinition(BaseModel):
    id: str
    name: str
    category: str
    description: str
    autonomy_level: str
    trigger_type: str
    risk_classification: str
    estimated_monthly_hours_saved: float
    is_enabled: bool = False
    requires_approval: bool = False
    config: Dict[str, Any] = Field(default_factory=dict)
    supported_actions: List[str] = Field(default_factory=list)
    updated_at: Optional[datetime] = None


class AutomationUpdateRequest(BaseModel):
    is_enabled: Optional[bool] = None
    autonomy_level: Optional[str] = None
    requires_approval: Optional[bool] = None
    config: Optional[Dict[str, Any]] = None


class AutomationTriggerRequest(BaseModel):
    payload: Optional[Dict[str, Any]] = Field(default_factory=dict)
    dry_run: bool = False


class AutomationTriggerResponse(BaseModel):
    execution_id: str
    automation_id: str
    status: str  # SUCCESS, PENDING_APPROVAL, FAILED
    message: str
    action_taken: str
    records_affected: int
    duration_ms: int
    dry_run: bool
    details: Dict[str, Any] = Field(default_factory=dict)


class AutomationLogResponse(BaseModel):
    id: str
    institution_id: str
    automation_id: str
    trigger_type: str
    status: str
    action_taken: str
    records_affected: int
    details: Dict[str, Any] = Field(default_factory=dict)
    duration_ms: int
    created_at: datetime


class AutomationStatsResponse(BaseModel):
    total_automations: int
    active_automations: int
    total_executions: int
    estimated_hours_saved_monthly: float
    pending_approvals: int
