"use client"

import React, { useState } from "react"
import Link from "next/link"
import {
  Sparkles,
  Bot,
  Zap,
  BookOpen,
  MessageSquare,
  Radio,
  HelpCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  ArrowRight,
  RefreshCw,
  ExternalLink,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { apiClient } from "@/lib/api"
import { API_ENDPOINTS } from "@/lib/api/endpoints"

interface SetupAgentModalProps {
  isOpen: boolean
  onClose: () => void
  institutionId?: string
  institutionName?: string
}

interface PlanStep {
  step_id: string
  action: string
  target_service: string
  title: string
  description: string
  parameters: Record<string, any>
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "SKIPPED"
  result?: Record<string, any>
  error?: string
}

interface ExecutionPlan {
  title: string
  summary: string
  estimated_steps: number
  steps: PlanStep[]
}

const PRESET_PROMPTS = [
  "Launch a 6-week Rust Systems Programming cohort for $149",
  "Create an 8-week Fullstack AI Engineer Bootcamp for $199",
  "Setup a 4-week Python Data Science Mastery course with live sessions for $79",
  "Build an Autonomous DevOps & Cloud Architecture Coaching Academy for $120",
]

export function SetupAgentModal({
  isOpen,
  onClose,
  institutionId,
  institutionName,
}: SetupAgentModalProps) {
  const [prompt, setPrompt] = useState("")
  const [isExecutingImmediately, setIsExecutingImmediately] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [plan, setPlan] = useState<ExecutionPlan | null>(null)
  const [createdEntities, setCreatedEntities] = useState<Record<string, any> | null>(null)
  const [executionDuration, setExecutionDuration] = useState<number | null>(null)

  if (!isOpen) return null

  const handleSelectPreset = (preset: string) => {
    setPrompt(preset)
  }

  const handleRunAgent = async () => {
    if (!prompt.trim() || prompt.length < 5) {
      toast.error("Please enter a descriptive prompt for your academy.")
      return
    }

    setIsLoading(true)
    setPlan(null)
    setCreatedEntities(null)
    setExecutionDuration(null)

    try {
      if (isExecutingImmediately) {
        toast.info("Autonomous Agent analyzing requirements and provisioning academy...")
        const response = await apiClient.post(API_ENDPOINTS.SETUP_AGENT.GENERATE_AND_EXECUTE, {
          prompt,
          institution_id: institutionId,
          execute_immediately: true,
        }, institutionId ? { headers: { "X-Institution-ID": institutionId } } : undefined)

        const data = response?.data
        if (data?.plan) {
          setPlan(data.plan)
          setCreatedEntities(data.created_entities || {})
          setExecutionDuration(data.execution_duration_ms || null)
          toast.success("Academy stack provisioned successfully!")
        } else {
          toast.error("Unexpected response from setup agent.")
        }
      } else {
        toast.info("Synthesizing dry-run architecture plan...")
        const response = await apiClient.post(API_ENDPOINTS.SETUP_AGENT.PLAN, {
          prompt,
          institution_id: institutionId,
          execute_immediately: false,
        }, institutionId ? { headers: { "X-Institution-ID": institutionId } } : undefined)

        const planData = response?.data
        if (planData?.steps) {
          setPlan(planData)
          toast.success("Dry-run preview generated. Review steps before execution.")
        }
      }
    } catch (err: any) {
      console.error("Setup agent execution failed:", err)
      toast.error(err.response?.data?.message || "Failed to communicate with AI Setup Agent.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleExecuteCurrentPlan = async () => {
    if (!plan) return
    setIsLoading(true)
    try {
      toast.info("Executing reviewed plan...")
      const response = await apiClient.post(API_ENDPOINTS.SETUP_AGENT.EXECUTE, {
        plan,
        institution_id: institutionId,
      }, institutionId ? { headers: { "X-Institution-ID": institutionId } } : undefined)
      const data = response?.data
      if (data?.plan) {
        setPlan(data.plan)
        setCreatedEntities(data.created_entities || {})
        setExecutionDuration(data.execution_duration_ms || null)
        toast.success("Academy provisioned successfully!")
      }
    } catch (err: any) {
      console.error("Execution failed:", err)
      toast.error(err.response?.data?.message || "Plan execution failed.")
    } finally {
      setIsLoading(false)
    }
  }

  const getStepIcon = (action: string) => {
    switch (action) {
      case "PROVISION_COURSE":
        return <BookOpen className="size-4 text-emerald-400" />
      case "PROVISION_COMMUNITY":
        return <MessageSquare className="size-4 text-sky-400" />
      case "SCHEDULE_LIVE":
        return <Radio className="size-4 text-rose-400" />
      case "GENERATE_QUIZ":
        return <HelpCircle className="size-4 text-amber-400" />
      default:
        return <Zap className="size-4 text-purple-400" />
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-6 py-4 bg-card/60">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-md">
              <Bot className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-foreground">
                  Autonomous Academy Setup Agent
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/10 px-2 py-0.5 text-[10px] font-semibold text-purple-400 border border-purple-500/20">
                  <Sparkles className="size-2.5" /> AI Orchestrator
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Natural-language provisioning: Course CMS, Discord channels, Live WebRTC, and AI assessments.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Preset Prompts */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Quick Inspiration Templates
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_PROMPTS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className="rounded-lg border border-border/70 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:border-purple-500/50 hover:bg-purple-500/5 hover:text-purple-300 transition-all text-left cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* User Prompt Input */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-foreground">
              Describe the academy or course program you want to build
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Create a 10-week Fullstack Systems Bootcamp with weekly live office hours and entry assessment for $199"
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition-all resize-none font-sans"
            />
          </div>

          {/* Execution Mode Controls */}
          <div className="flex items-center justify-between border-y border-border/60 py-3">
            <div className="flex items-center gap-3">
              <input
                id="exec-immediate"
                type="checkbox"
                checked={isExecutingImmediately}
                onChange={(e) => setIsExecutingImmediately(e.target.checked)}
                className="size-4 rounded border-border text-purple-600 focus:ring-purple-500 bg-background cursor-pointer"
              />
              <label htmlFor="exec-immediate" className="text-xs text-foreground cursor-pointer select-none">
                <span className="font-semibold">Execute Immediately</span> (Provisions database, channels, and quizzes in 1 click)
              </label>
            </div>
            <button
              onClick={handleRunAgent}
              disabled={isLoading || prompt.trim().length < 5}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-lg hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 transition-all cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Synthesizing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" />
                  <span>{isExecutingImmediately ? "Launch Setup Agent" : "Generate Dry-Run Plan"}</span>
                </>
              )}
            </button>
          </div>

          {/* Execution Plan View */}
          {plan && (
            <div className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4 animate-in fade-in duration-300">
              <div className="flex items-center justify-between border-b border-border/50 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-foreground">{plan.title}</h4>
                  <p className="text-xs text-muted-foreground">{plan.summary}</p>
                </div>
                {executionDuration && (
                  <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/20">
                    Finished in {executionDuration}ms
                  </span>
                )}
              </div>

              {/* Step Sequence */}
              <div className="space-y-3">
                {plan.steps.map((step, idx) => (
                  <div
                    key={step.step_id || idx}
                    className="flex items-start gap-3 rounded-lg border border-border/60 bg-background/50 p-3"
                  >
                    <div className="mt-0.5">{getStepIcon(step.action)}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {step.title}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider",
                            step.status === "COMPLETED" && "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
                            step.status === "RUNNING" && "bg-purple-500/10 text-purple-400 border border-purple-500/20 animate-pulse",
                            step.status === "PENDING" && "bg-muted text-muted-foreground border border-border",
                            step.status === "FAILED" && "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          )}
                        >
                          {step.status}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
                      {step.result && (
                        <div className="mt-2 text-[11px] font-mono text-muted-foreground bg-muted/40 p-2 rounded border border-border/50">
                          {JSON.stringify(step.result)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Created Entities & Navigation Chips */}
              {createdEntities && Object.keys(createdEntities).length > 0 && (
                <div className="pt-3 border-t border-border/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-emerald-400" />
                    <span className="text-xs font-semibold text-emerald-400">
                      All Resources Provisioned Live
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {createdEntities.course_id && (
                      <Link
                        href={`/courses/${createdEntities.course_id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                      >
                        <span>View Course</span>
                        <ExternalLink className="size-3" />
                      </Link>
                    )}
                    <Link
                      href={institutionId ? `/institution/${institutionId}?tab=community` : "/community"}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-400 hover:bg-sky-500/20 transition-colors"
                    >
                      <span>Open Community</span>
                      <ExternalLink className="size-3" />
                    </Link>
                  </div>
                </div>
              )}

              {/* If Dry Run: Execute Plan Button */}
              {!isExecutingImmediately && !createdEntities && (
                <div className="pt-3 border-t border-border/60 flex justify-end">
                  <button
                    onClick={handleExecuteCurrentPlan}
                    disabled={isLoading}
                    className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 transition-colors cursor-pointer"
                  >
                    <span>Execute This Plan</span>
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border/80 px-6 py-3 bg-card/60 text-xs text-muted-foreground">
          <span>Target Workspace: <strong className="text-foreground">{institutionName || "Current Academy"}</strong></span>
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
