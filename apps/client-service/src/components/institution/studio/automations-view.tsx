"use client"

import React, { useState } from "react"
import {
  Zap,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Settings2,
  ShieldCheck,
  Bot,
  Activity,
  ChevronRight,
  Filter,
  Check,
  Layers,
  Sparkles,
  Info,
  Loader2,
  ListOrdered,
  Cpu,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import {
  useStudioAutomations,
  useStudioAutomationStats,
  useStudioAutomationLogs,
  useUpdateAutomation,
  useTriggerAutomation,
} from "@/hooks/useStudio"
import { AutomationRecipe, AutomationExecutionLog } from "@/types/automations"

interface AutomationsViewProps {
  institutionId: string
  isOwnerOrAdmin: boolean
}

export function AutomationsView({ institutionId, isOwnerOrAdmin }: AutomationsViewProps) {
  const [activeCategory, setActiveCategory] = useState<string>("ALL")
  const [activeView, setActiveView] = useState<"catalog" | "logs">("catalog")
  const [testingAutomationId, setTestingAutomationId] = useState<string | null>(null)
  const [executionResult, setExecutionResult] = useState<any | null>(null)

  const { data: automations = [], isLoading: isLoadingAutomations } = useStudioAutomations(institutionId)
  const { data: stats, isLoading: isLoadingStats } = useStudioAutomationStats(institutionId)
  const { data: logs = [], isLoading: isLoadingLogs } = useStudioAutomationLogs(institutionId)

  const updateMutation = useUpdateAutomation(institutionId)
  const triggerMutation = useTriggerAutomation(institutionId)

  const categories = [
    { id: "ALL", label: "All Recipes" },
    { id: "CONTENT_AND_MEDIA", label: "Media & Transcription" },
    { id: "RETENTION_AND_CERTIFICATES", label: "Retention & Certs" },
    { id: "COMMUNITY_OPERATIONS", label: "Community & Onboarding" },
    { id: "COURSE_AUTHORING", label: "Course Authoring" },
    { id: "LIVE_CLASSROOM", label: "Live Classroom" },
    { id: "ANALYTICS_AND_REPORTS", label: "Executive Analytics" },
  ]

  const filteredAutomations = automations.filter((a) => {
    if (activeCategory === "ALL") return true
    return a.category === activeCategory
  })

  const handleToggle = async (recipe: AutomationRecipe) => {
    if (!isOwnerOrAdmin) {
      toast.error("Only institution admins or owners can configure automations")
      return
    }
    const nextState = !recipe.is_enabled
    try {
      await updateMutation.mutateAsync({
        automationId: recipe.id,
        payload: { is_enabled: nextState },
      })
      toast.success(`${recipe.name} is now ${nextState ? "Active" : "Paused"}`)
    } catch {
      toast.error("Failed to update automation status")
    }
  }

  const handleRunTest = async (recipe: AutomationRecipe, dryRun: boolean) => {
    if (!isOwnerOrAdmin) {
      toast.error("Only institution admins can execute test automations")
      return
    }
    setTestingAutomationId(recipe.id)
    try {
      const res = await triggerMutation.mutateAsync({
        automationId: recipe.id,
        dryRun,
      })
      setExecutionResult(res)
      toast.success(dryRun ? "Simulation preview generated" : "Automation executed successfully")
    } catch {
      toast.error("Execution failed. Check backend logs.")
    } finally {
      setTestingAutomationId(null)
    }
  }

  const getAutonomyBadge = (level: string) => {
    switch (level) {
      case "LEVEL_1_ASSISTED":
        return { label: "Level 1: Assisted", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" }
      case "LEVEL_2_HUMAN_APPROVED":
        return { label: "Level 2: Human-Approved", color: "bg-amber-500/10 text-amber-400 border-amber-500/20" }
      case "LEVEL_3_POLICY_BOUNDED":
        return { label: "Level 3: Policy-Bounded", color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" }
      case "LEVEL_4_MULTI_STEP":
        return { label: "Level 4: Multi-Step Saga", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" }
      default:
        return { label: level, color: "bg-secondary text-secondary-foreground" }
    }
  }

  return (
    <div className="space-y-6">
      {/* ─── Top Operational KPI Cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card/60 backdrop-blur-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
            <span>Active Automations</span>
            <Zap className="size-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-foreground">
              {stats ? `${stats.active_automations}/${stats.total_automations}` : "--"}
            </span>
            <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">Operational</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card/60 backdrop-blur-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
            <span>Est. Creator Hours Saved</span>
            <Clock className="size-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-foreground">
              {stats ? `${stats.estimated_hours_saved_monthly} hrs` : "--"}
            </span>
            <span className="text-[10px] text-muted-foreground font-medium">/ month</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card/60 backdrop-blur-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
            <span>Automated Executions</span>
            <Activity className="size-4 text-purple-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-foreground">
              {stats ? stats.total_executions : "--"}
            </span>
            <span className="text-[10px] text-purple-400 font-bold uppercase tracking-wider">Events Processed</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card/60 backdrop-blur-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
            <span>Pending Approvals</span>
            <AlertTriangle className="size-4 text-amber-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-foreground">
              {stats ? stats.pending_approvals : 0}
            </span>
            <span className="text-[10px] text-muted-foreground font-medium">Human in loop</span>
          </div>
        </div>
      </div>

      {/* ─── View Toggle & Filter Navigation ────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveView("catalog")}
            className={cn(
              "px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5",
              activeView === "catalog"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
            )}
          >
            <Cpu className="size-3.5" />
            <span>Automations Catalog ({automations.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView("logs")}
            className={cn(
              "px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5",
              activeView === "logs"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
            )}
          >
            <ListOrdered className="size-3.5" />
            <span>Execution Audit Log ({logs.length})</span>
          </button>
        </div>

        {activeView === "catalog" && (
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCategory(c.id)}
                className={cn(
                  "text-[11px] font-medium px-2.5 py-1 rounded-md whitespace-nowrap transition-colors cursor-pointer",
                  activeCategory === c.id
                    ? "bg-secondary text-foreground font-bold border border-border"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/40"
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ─── View 1: Automations Catalog ───────────────────────────────────── */}
      {activeView === "catalog" && (
        <div className="space-y-4">
          {isLoadingAutomations ? (
            <div className="p-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="size-4 animate-spin" />
              <span>Loading operational automations...</span>
            </div>
          ) : filteredAutomations.length === 0 ? (
            <div className="p-12 text-center border border-dashed border-border rounded-xl">
              <p className="text-xs text-muted-foreground">No automations found in this category.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredAutomations.map((recipe) => {
                const badge = getAutonomyBadge(recipe.autonomy_level)
                const isTesting = testingAutomationId === recipe.id

                return (
                  <div
                    key={recipe.id}
                    className={cn(
                      "p-5 rounded-xl border transition-all flex flex-col justify-between gap-4",
                      recipe.is_enabled
                        ? "border-border bg-card/70 hover:border-border/80 shadow-xs"
                        : "border-border/40 bg-card/30 opacity-75"
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-foreground">{recipe.name}</h3>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border", badge.color)}>
                              {badge.label}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 bg-secondary/60 rounded">
                              {recipe.trigger_type}
                            </span>
                            <span className="text-[10px] font-medium text-emerald-400">
                              +{recipe.estimated_monthly_hours_saved}h/mo saved
                            </span>
                          </div>
                        </div>

                        {/* Toggle Switch */}
                        <button
                          type="button"
                          onClick={() => handleToggle(recipe)}
                          disabled={!isOwnerOrAdmin || updateMutation.isPending}
                          className={cn(
                            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden",
                            recipe.is_enabled ? "bg-primary" : "bg-muted",
                            (!isOwnerOrAdmin || updateMutation.isPending) && "opacity-50 cursor-not-allowed"
                          )}
                        >
                          <span
                            className={cn(
                              "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-background shadow-lg ring-0 transition duration-200 ease-in-out",
                              recipe.is_enabled ? "translate-x-5" : "translate-x-0"
                            )}
                          />
                        </button>
                      </div>

                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {recipe.description}
                      </p>

                      {/* Supported Actions */}
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Action Pipeline:
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {recipe.supported_actions.map((act) => (
                            <span
                              key={act}
                              className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-secondary/80 text-foreground border border-border/40"
                            >
                              {act}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="pt-3 border-t border-border/50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <ShieldCheck className="size-3 text-emerald-400" />
                        <span>Risk: {recipe.risk_classification}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRunTest(recipe, true)}
                          disabled={isTesting}
                          className="px-2.5 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors cursor-pointer"
                        >
                          Dry-Run Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunTest(recipe, false)}
                          disabled={isTesting}
                          className="px-3 py-1 text-[11px] font-bold bg-primary/10 text-primary hover:bg-primary/20 rounded-md transition-colors cursor-pointer flex items-center gap-1"
                        >
                          {isTesting ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Play className="size-3 fill-current" />
                          )}
                          <span>Run Now</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── View 2: Forensic Execution Audit Log ─────────────────────────── */}
      {activeView === "logs" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card/60 backdrop-blur-xs overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">Forensic Execution Audit Trail</h3>
                <p className="text-xs text-muted-foreground">
                  Immutable chronological log of all background, event-driven, and manual workflow executions.
                </p>
              </div>
            </div>

            {isLoadingLogs ? (
              <div className="p-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                <span>Loading execution audit logs...</span>
              </div>
            ) : logs.length === 0 ? (
              <div className="p-12 text-center text-xs text-muted-foreground">
                No automation executions recorded yet. Trigger a recipe to see live audit logs.
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {logs.map((log) => (
                  <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-full font-bold text-[10px]",
                            log.status === "SUCCESS"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : log.status === "PENDING_APPROVAL"
                              ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                              : "bg-red-500/10 text-red-400 border border-red-500/20"
                          )}
                        >
                          {log.status}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">{log.trigger_type}</span>
                        <span className="font-bold text-foreground">{log.automation_id}</span>
                      </div>
                      <p className="text-muted-foreground">{log.action_taken}</p>
                    </div>

                    <div className="flex items-center gap-4 text-muted-foreground text-[11px] shrink-0">
                      <span>{log.records_affected} record(s)</span>
                      <span>{log.duration_ms}ms</span>
                      <span className="font-mono">{new Date(log.created_at).toLocaleTimeString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── Execution Result Modal / Toast Preview ───────────────────────── */}
      {executionResult && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-foreground">
                  {executionResult.dry_run ? "Dry-Run Simulation Output" : "Execution Result"}
                </h3>
              </div>
              <span className="font-mono text-[10px] text-muted-foreground">{executionResult.duration_ms}ms</span>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-medium text-foreground">{executionResult.action_taken}</p>
              <div className="p-3 rounded-lg bg-secondary/60 font-mono text-[11px] text-foreground overflow-x-auto space-y-1">
                <div>Execution ID: {executionResult.execution_id}</div>
                <div>Status: {executionResult.status}</div>
                <div>Records Affected: {executionResult.records_affected}</div>
                {executionResult.details && (
                  <div className="pt-1 text-muted-foreground">
                    {JSON.stringify(executionResult.details, null, 2)}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setExecutionResult(null)}
                className="px-4 py-1.5 text-xs font-bold bg-primary text-primary-foreground rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
