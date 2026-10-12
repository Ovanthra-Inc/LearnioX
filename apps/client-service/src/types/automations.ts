export type AutonomyLevel =
  | "LEVEL_1_ASSISTED"
  | "LEVEL_2_HUMAN_APPROVED"
  | "LEVEL_3_POLICY_BOUNDED"
  | "LEVEL_4_MULTI_STEP"

export type AutomationCategory =
  | "CONTENT_AND_MEDIA"
  | "RETENTION_AND_CERTIFICATES"
  | "COMMUNITY_OPERATIONS"
  | "COURSE_AUTHORING"
  | "LIVE_CLASSROOM"
  | "FINANCIAL_OPERATIONS"
  | "ANALYTICS_AND_REPORTS"

export interface AutomationRecipe {
  id: string
  name: string
  category: AutomationCategory | string
  description: string
  autonomy_level: AutonomyLevel | string
  trigger_type: string
  risk_classification: "LOW" | "MEDIUM" | "HIGH" | string
  estimated_monthly_hours_saved: number
  is_enabled: boolean
  requires_approval: boolean
  config: Record<string, any>
  supported_actions: string[]
  updated_at?: string
}

export interface AutomationExecutionLog {
  id: string
  institution_id: string
  automation_id: string
  trigger_type: string
  status: "SUCCESS" | "PENDING_APPROVAL" | "FAILED" | string
  action_taken: string
  records_affected: number
  details: Record<string, any>
  duration_ms: number
  created_at: string
}

export interface AutomationStats {
  total_automations: number
  active_automations: number
  total_executions: number
  estimated_hours_saved_monthly: number
  pending_approvals: number
}

export interface AutomationTriggerResponse {
  execution_id: string
  automation_id: string
  status: string
  message: string
  action_taken: string
  records_affected: number
  duration_ms: number
  dry_run: boolean
  details: Record<string, any>
}
