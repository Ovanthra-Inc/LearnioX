"use client"

import React, { useEffect, useState } from "react"
import {
  Check,
  X,
  Zap,
  Sparkles,
  CreditCard,
  TrendingUp,
  AlertTriangle,
  ArrowUpRight,
  ShieldCheck,
  HardDrive,
  Cpu,
  Mic,
  Video,
  Users,
  Award,
  Globe,
  Loader2,
  RefreshCw,
  ExternalLink,
} from "lucide-react"
import {
  useInstitutionSubscription,
  usePlatformPlans,
  useCheckoutSubscription,
  useCancelSubscription,
} from "@/hooks/useSubscription"
import { PlatformPlanCode } from "@/types/subscription"
import { cn } from "@/lib/utils"
import { toast } from "sonner"

interface SubscriptionBillingViewProps {
  institutionId: string
  institutionName: string
  initialPlanCode?: string
}

const isPlatformPlanCode = (value?: string): value is PlatformPlanCode =>
  value === "STARTER" || value === "PRO" || value === "SCALE" || value === "ENTERPRISE"

export function SubscriptionBillingView({
  institutionId,
  institutionName,
  initialPlanCode,
}: SubscriptionBillingViewProps) {
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false)
  const [selectedCycle, setSelectedCycle] = useState<"MONTHLY" | "YEARLY">("YEARLY")
  const [selectedPlanCode, setSelectedPlanCode] = useState<PlatformPlanCode>(
    isPlatformPlanCode(initialPlanCode) ? initialPlanCode : "SCALE"
  )

  useEffect(() => {
    if (!isPlatformPlanCode(initialPlanCode)) return
    setSelectedPlanCode(initialPlanCode)
    setIsUpgradeModalOpen(true)
  }, [initialPlanCode])

  const {
    data: overview,
    isLoading: isLoadingOverview,
    refetch: refetchOverview,
  } = useInstitutionSubscription(institutionId)

  const { data: plans = [], isLoading: isLoadingPlans } = usePlatformPlans()

  const checkoutMutation = useCheckoutSubscription(institutionId)
  const cancelMutation = useCancelSubscription(institutionId)

  const currentPlan = overview?.plan
  const currentSub = overview?.subscription
  const metrics = overview?.metrics ?? []
  const features = overview?.features ?? {}

  const handleUpgrade = async (code: PlatformPlanCode) => {
    try {
      const res = await checkoutMutation.mutateAsync({
        plan_code: code,
        billing_cycle: selectedCycle,
        provider: "MOCK",
      })
      toast.success(res.message || `Successfully activated plan ${code}`)
      setIsUpgradeModalOpen(false)
      refetchOverview()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Upgrade failed")
    }
  }

  const handleCancel = async () => {
    if (!confirm("Are you sure you want to cancel your plan at the end of the current billing cycle?")) {
      return
    }
    try {
      await cancelMutation.mutateAsync({ immediate: false, reason: "Creator studio request" })
      toast.success("Subscription scheduled for cancellation at period end.")
      refetchOverview()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Cancellation failed")
    }
  }

  const formatStorage = (bytes: number) => {
    if (bytes >= 1099511627776) return `${(bytes / 1099511627776).toFixed(1)} TB`
    if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(1)} GB`
    if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
    return `${bytes} B`
  }

  if (isLoadingOverview) {
    return (
      <div className="flex h-64 items-center justify-center space-x-2 text-muted-foreground text-xs font-mono">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>Loading institution plan and usage quotas...</span>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 1. Header Banner & Current Active Plan */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
                Active Subscription Tier
              </span>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
                  currentPlan?.code === "SCALE"
                    ? "bg-primary/20 text-primary border border-primary/40"
                    : currentPlan?.code === "PRO"
                    ? "bg-indigo-500/20 text-indigo-400 border border-indigo-500/40"
                    : "bg-muted text-muted-foreground border border-border"
                )}
              >
                {currentPlan?.name ?? "Free Starter"}
              </span>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30 font-semibold">
                {currentSub?.status ?? "ACTIVE"}
              </span>
            </div>
            <h2 className="text-2xl font-black text-foreground tracking-tight">
              {currentPlan?.name} Plan
            </h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-xl">
              {currentPlan?.description}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsUpgradeModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-md rounded-lg cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Change / Upgrade Plan</span>
            </button>
            {currentSub && !currentSub.cancel_at_period_end && currentPlan?.code !== "STARTER" && (
              <button
                onClick={handleCancel}
                disabled={cancelMutation.isPending}
                className="px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-red-400 border border-border hover:border-red-500/30 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Pricing & Fee Summary Strip */}
        <div className="mt-6 pt-6 border-t border-border/40 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
          <div>
            <div className="text-muted-foreground text-[10px] uppercase">Plan Rate</div>
            <div className="text-base font-bold text-foreground mt-0.5">
              ${currentPlan?.monthly_price ?? 0}
              <span className="text-[10px] font-normal text-muted-foreground">/mo</span>
            </div>
          </div>
          <div>
            <div className="text-muted-foreground text-[10px] uppercase">Platform Fee</div>
            <div
              className={cn(
                "text-base font-bold mt-0.5",
                Number(currentPlan?.transaction_fee_percent) === 0
                  ? "text-emerald-400 font-extrabold"
                  : "text-amber-400"
              )}
            >
              {Number(currentPlan?.transaction_fee_percent) === 0 ? "0% (Zero Fee)" : `${currentPlan?.transaction_fee_percent}%`}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground text-[10px] uppercase">Billing Cycle</div>
            <div className="text-base font-bold text-foreground mt-0.5">
              {currentSub?.billing_cycle ?? "MONTHLY"}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground text-[10px] uppercase">Renewal / Period End</div>
            <div className="text-base font-bold text-foreground mt-0.5">
              {currentSub?.current_period_end
                ? new Date(currentSub.current_period_end).toLocaleDateString()
                : "Active (Continuous)"}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Usage Quotas & Resource Consumption Meters */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Current Billing Period Resource Consumption
          </h3>
          <span className="text-[10px] font-mono text-muted-foreground">
            Resets automatically on 1st of every month
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {metrics.map((m) => {
            const isUnlimited = m.quota < 0
            const displayUsed =
              m.metric_key === "storage.max_bytes"
                ? formatStorage(m.used)
                : `${m.used.toLocaleString()}`
            const displayQuota = isUnlimited
              ? "Unlimited"
              : m.metric_key === "storage.max_bytes"
              ? formatStorage(m.quota)
              : `${m.quota.toLocaleString()} ${m.unit}`

            return (
              <div
                key={m.metric_key}
                className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-bold text-foreground">{m.name}</span>
                    <span
                      className={cn(
                        "text-[10px] font-mono font-bold px-1.5 py-0.5 rounded",
                        isUnlimited
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                          : m.percentage > 85
                          ? "bg-red-500/10 text-red-400 border border-red-500/30"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {isUnlimited ? "UNLIMITED" : `${m.percentage}% used`}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1 mt-1 text-lg font-black font-mono">
                    <span>{displayUsed}</span>
                    <span className="text-xs font-normal text-muted-foreground">/ {displayQuota}</span>
                  </div>

                  {/* Progress Bar */}
                  {!isUnlimited && (
                    <div className="w-full bg-muted/60 h-1.5 rounded-full mt-3 overflow-hidden">
                      <div
                        className={cn(
                          "h-full transition-all duration-500",
                          m.percentage > 85
                            ? "bg-red-500"
                            : m.percentage > 60
                            ? "bg-amber-500"
                            : "bg-primary"
                        )}
                        style={{ width: `${Math.min(100, m.percentage)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-border/30 flex justify-between items-center text-[10px] text-muted-foreground font-mono">
                  <span>Remaining</span>
                  <span className="font-semibold text-foreground">
                    {isUnlimited
                      ? "Infinite"
                      : m.metric_key === "storage.max_bytes"
                      ? formatStorage(m.remaining)
                      : `${m.remaining.toLocaleString()} ${m.unit}`}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 3. Feature Gate Entitlements */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4">
          Tier Capability & Governance Gates
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            {
              key: "ai.institution_setup_agent",
              name: "Autonomous AI Setup Agent",
              desc: "Deep research, branding synthesis & syllabus generator",
            },
            {
              key: "certificates.custom_templates",
              name: "Verifiable Custom Certificates",
              desc: "Digital cryptographic certificates with custom institution templates",
            },
            {
              key: "branding.white_label",
              name: "White-Label Branding",
              desc: "Custom favicon, branded player controls & zero platform badges",
            },
            {
              key: "custom_domain.enabled",
              name: "Custom Academy Domain",
              desc: "CNAME routing with automated SSL certificate lifecycle",
            },
            {
              key: "automations.enabled",
              name: "Operational Automations Engine",
              desc: "Auto-transcription, auto-certificate dispatch & retention monitors",
            },
          ].map((item) => {
            const isEnabled = features[item.key] ?? false
            return (
              <div
                key={item.key}
                className={cn(
                  "p-3 rounded-lg border flex items-start gap-2.5",
                  isEnabled
                    ? "bg-emerald-500/5 border-emerald-500/30 text-foreground"
                    : "bg-muted/20 border-border/40 text-muted-foreground"
                )}
              >
                <div className="mt-0.5 shrink-0">
                  {isEnabled ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <X className="h-4 w-4 text-muted-foreground/40" />
                  )}
                </div>
                <div>
                  <div className="font-bold flex items-center gap-1.5">
                    <span>{item.name}</span>
                    {isEnabled ? (
                      <span className="text-[9px] font-mono font-bold text-emerald-400 uppercase">
                        Enabled
                      </span>
                    ) : (
                      <span className="text-[9px] font-mono text-muted-foreground uppercase">
                        Requires Scale
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {item.desc}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 4. Upgrade / Plan Selector Modal */}
      {isUpgradeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-4xl rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-6">
            <div className="flex justify-between items-center border-b border-border/60 pb-4">
              <div>
                <h3 className="text-xl font-bold">Upgrade Your Institution Plan</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Select a subscription tier to scale your course capacity, AI limits, and live rooms.
                </p>
              </div>
              <button
                onClick={() => setIsUpgradeModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm p-1 rounded-md"
              >
                ✕
              </button>
            </div>

            {/* Cycle Toggle */}
            <div className="flex justify-center gap-2">
              <button
                onClick={() => setSelectedCycle("MONTHLY")}
                className={cn(
                  "px-4 py-1.5 text-xs font-bold rounded-lg cursor-pointer",
                  selectedCycle === "MONTHLY"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                Monthly Billing
              </button>
              <button
                onClick={() => setSelectedCycle("YEARLY")}
                className={cn(
                  "px-4 py-1.5 text-xs font-bold rounded-lg relative cursor-pointer",
                  selectedCycle === "YEARLY"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                Annual (Save 20%)
              </button>
            </div>

            {/* Plans Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((p) => {
                const isCurrent = currentPlan?.code === p.code
                const price =
                  selectedCycle === "YEARLY"
                    ? p.code === "PRO"
                      ? 39
                      : p.code === "SCALE"
                      ? 159
                      : p.code === "ENTERPRISE"
                      ? 499
                      : 0
                    : p.monthly_price

                return (
                  <div
                    key={p.code}
                    className={cn(
                      "p-4 rounded-xl border flex flex-col justify-between transition-all",
                      isCurrent
                        ? "border-emerald-500 bg-emerald-500/5 ring-1 ring-emerald-500"
                        : p.code === "SCALE"
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:border-border/80"
                    )}
                  >
                    <div>
                      <div className="flex justify-between items-start mb-1">
                        <span className="text-xs font-mono font-bold uppercase">{p.name}</span>
                        {isCurrent && (
                          <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/20 px-1.5 py-0.2 rounded">
                            CURRENT
                          </span>
                        )}
                      </div>
                      <div className="text-2xl font-black mt-2 font-mono">
                        ${price}
                        <span className="text-xs text-muted-foreground font-normal">/mo</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-2 leading-tight">
                        {p.code === "SCALE"
                          ? "0% transaction fee, unlimited courses, custom domain"
                          : p.code === "PRO"
                          ? "2.5% fee, 10 courses, 25-seat live room"
                          : p.code === "ENTERPRISE"
                          ? "Dedicated capacity & 99.99% SLA"
                          : "1 course, 5GB storage, 10% fee"}
                      </div>
                    </div>

                    <button
                      disabled={isCurrent || checkoutMutation.isPending}
                      onClick={() => handleUpgrade(p.code)}
                      className={cn(
                        "mt-6 w-full py-2 text-xs font-bold uppercase rounded-lg transition-all cursor-pointer",
                        isCurrent
                          ? "bg-muted text-muted-foreground cursor-not-allowed"
                          : p.code === "SCALE"
                          ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-md"
                          : "border border-border hover:bg-muted text-foreground"
                      )}
                    >
                      {isCurrent ? "Current Plan" : `Select ${p.name}`}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
