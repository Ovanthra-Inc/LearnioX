"use client"

import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react"
import { AppSidebar } from "@/components/app-sidebar"
import { AppTopBar } from "@/components/layout/app-top-bar"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { useAuth } from "@/hooks/useAuth"
import {
  CoursePurchaseRecord,
  useCancelMemberSubscription,
  useMyInstitutionsForBilling,
  useMyMemberSubscriptions,
  useMyPurchases,
  usePaymentDetail,
} from "@/hooks/useBilling"
import { useMyEnrollments } from "@/hooks/useCourses"
import { cn } from "@/lib/utils"
import { toast } from "sonner"

const SubscriptionBillingView = dynamic(
  () =>
    import("@/components/institution/studio/subscription-billing-view").then(
      (mod) => mod.SubscriptionBillingView
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-primary" />
        <span>Loading workspace plan and usage ledger...</span>
      </div>
    ),
  }
)

type BillingTab = "purchases" | "memberships" | "workspaces"

function formatMoney(amount: number | string, currency = "INR") {
  const numeric = typeof amount === "number" ? amount : Number(amount || 0)
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 2,
    }).format(Number.isFinite(numeric) ? numeric : 0)
  } catch {
    return `${currency || "INR"} ${numeric.toFixed(2)}`
  }
}

function formatDate(iso?: string | null) {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function getStatusBadgeClass(status: string) {
  switch (status.toUpperCase()) {
    case "SUCCESS":
    case "ACTIVE":
      return "bg-success/10 text-success border-success/25"
    case "PENDING":
    case "TRIALING":
      return "bg-warning/10 text-warning border-warning/25"
    case "REFUNDED":
    case "CANCELLED":
    case "EXPIRED":
      return "bg-muted text-muted-foreground border-border"
    case "FAILED":
    case "PAST_DUE":
      return "bg-destructive/10 text-destructive border-destructive/25"
    default:
      return "bg-secondary text-secondary-foreground border-border"
  }
}

export default function BillingPage() {
  const router = useRouter()
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth()
  const [activeTab, setActiveTab] = useState<BillingTab>("purchases")
  const [selectedPurchase, setSelectedPurchase] = useState<CoursePurchaseRecord | null>(null)
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>("")
  const [confirmCancelSubId, setConfirmCancelSubId] = useState<string | null>(null)

  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.replace("/login?redirect=/dashboard/billing")
    }
  }, [isAuthLoading, isAuthenticated, router])

  const {
    data: purchases = [],
    isLoading: loadingPurchases,
    isError: purchasesError,
    refetch: refetchPurchases,
  } = useMyPurchases(isAuthenticated)

  const {
    data: subscriptions = [],
    isLoading: loadingSubscriptions,
    isError: subscriptionsError,
    refetch: refetchSubscriptions,
  } = useMyMemberSubscriptions(isAuthenticated)

  const {
    data: institutions = [],
    isLoading: loadingInstitutions,
    isError: institutionsError,
    refetch: refetchInstitutions,
  } = useMyInstitutionsForBilling(isAuthenticated)

  const { data: enrollments = [] } = useMyEnrollments()
  const cancelMemberSubMutation = useCancelMemberSubscription()

  const {
    data: paymentDetail,
    isLoading: loadingPaymentDetail,
    isError: paymentDetailError,
  } = usePaymentDetail(selectedPurchase?.payment_id)

  useEffect(() => {
    if (institutions.length > 0 && !institutions.some((i) => i.id === selectedInstitutionId)) {
      setSelectedInstitutionId(institutions[0].id)
    }
  }, [institutions, selectedInstitutionId])

  const courseById = useMemo(() => {
    const map = new Map<string, { title: string; institutionName?: string }>()
    for (const enr of enrollments) {
      if (enr.course_id && enr.course?.title) {
        map.set(enr.course_id, {
          title: enr.course.title,
          institutionName: enr.course.institution?.name,
        })
      }
    }
    return map
  }, [enrollments])

  const successfulPurchases = useMemo(
    () => purchases.filter((p) => p.status?.toUpperCase() === "SUCCESS"),
    [purchases]
  )

  const spendByCurrency = useMemo(() => {
    const totals = new Map<string, number>()
    for (const p of successfulPurchases) {
      const curr = (p.currency || "INR").toUpperCase()
      totals.set(curr, (totals.get(curr) ?? 0) + Number(p.amount || 0))
    }
    return Array.from(totals.entries())
  }, [successfulPurchases])

  const activeMemberSubsCount = useMemo(
    () => subscriptions.filter((s) => s.status?.toUpperCase() === "ACTIVE").length,
    [subscriptions]
  )

  const selectedInstitution = useMemo(
    () => institutions.find((i) => i.id === selectedInstitutionId) ?? institutions[0],
    [institutions, selectedInstitutionId]
  )

  const handleCancelMemberSub = async (subscriptionId: string) => {
    try {
      await cancelMemberSubMutation.mutateAsync(subscriptionId)
      toast.success("Membership subscription cancelled.")
      setConfirmCancelSubId(null)
    } catch (err: any) {
      toast.error(err?.message || "Could not cancel subscription.")
    }
  }

  if (isAuthLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh min-w-0 flex-col bg-background text-foreground">
        <AppTopBar
          left={
            <>
              <Breadcrumb className="hidden sm:flex">
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink href="/dashboard" className="text-xs text-muted-foreground hover:text-foreground">
                      Dashboard
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage className="text-xs font-semibold text-foreground">
                      Billing & Payments
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
              <div className="sm:hidden font-bold text-sm text-foreground flex items-center gap-1.5">
                <CreditCard className="size-4 text-primary" />
                <span>Billing</span>
              </div>
            </>
          }
          actions={
            <Link
              href="/pricing"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
            >
              <Sparkles className="size-3.5 text-primary" />
              <span>Compare Plans</span>
              <ArrowUpRight className="size-3 text-muted-foreground" />
            </Link>
          }
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-16 max-w-6xl mx-auto w-full space-y-6">
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-[11px] font-semibold text-primary">
                <CreditCard className="size-3.5" />
                <span>Billing, Receipts & Subscriptions</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-sans">
                Billing & Payments
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Inspect your course receipts, manage learner memberships, and configure institutional platform plans.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/courses"
                className={buttonVariants({ variant: "outline", size: "sm", className: "text-xs" })}
              >
                Browse Courses
              </Link>
              <Link
                href="/pricing"
                className={buttonVariants({ size: "sm", className: "text-xs gap-1.5" })}
              >
                <Sparkles className="size-3.5" />
                <span>Upgrade Plan</span>
              </Link>
            </div>
          </div>

          {/* Summary KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Course Purchases</span>
                <Receipt className="size-4 text-primary" />
              </div>
              <p className="text-2xl font-bold text-foreground font-mono">
                {loadingPurchases || purchasesError ? "—" : successfulPurchases.length}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {purchasesError ? "Unable to load orders" : `${purchases.length} total order records`}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Total Course Spend</span>
                <CreditCard className="size-4 text-success" />
              </div>
              <p className="text-xl font-bold text-foreground font-mono truncate">
                {loadingPurchases || purchasesError
                  ? "—"
                  : spendByCurrency.length === 0
                    ? formatMoney(0, "INR")
                    : spendByCurrency.map(([curr, val]) => formatMoney(val, curr)).join(" + ")}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Completed one-time checkouts
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Active Memberships</span>
                <Layers className="size-4 text-info" />
              </div>
              <p className="text-2xl font-bold text-foreground font-mono">
                {loadingSubscriptions || subscriptionsError ? "—" : activeMemberSubsCount}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Institution membership passes
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Managed Workspaces</span>
                <Building2 className="size-4 text-warning" />
              </div>
              <p className="text-2xl font-bold text-foreground font-mono">
                {loadingInstitutions || institutionsError ? "—" : institutions.length}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Organizations with billing control
              </p>
            </div>
          </div>

          {/* Section Switcher Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl border border-border/80 w-fit max-w-full overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab("purchases")}
              className={cn(
                "px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2",
                activeTab === "purchases"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Receipt className="size-3.5" />
              <span>Course Purchases ({purchases.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("memberships")}
              className={cn(
                "px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2",
                activeTab === "memberships"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Layers className="size-3.5" />
              <span>Memberships ({subscriptions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("workspaces")}
              className={cn(
                "px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2",
                activeTab === "workspaces"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Building2 className="size-3.5" />
              <span>Workspace Plans ({institutions.length})</span>
            </button>
          </div>

          {/* TAB 1: Course Purchases */}
          {activeTab === "purchases" && (
            <section aria-label="Course Purchases and Receipts" className="space-y-4">
              {loadingPurchases ? (
                <div className="space-y-3">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="h-20 rounded-xl border border-border bg-card animate-pulse" />
                  ))}
                </div>
              ) : purchasesError ? (
                <div role="alert" className="rounded-xl border border-destructive/40 bg-card p-6 text-center space-y-3">
                  <ShieldAlert className="size-6 text-destructive mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">Unable to load purchase history</p>
                    <p className="text-xs text-muted-foreground">
                      Please try again or verify your session is active.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => refetchPurchases()} className="gap-1.5 text-xs">
                    <RefreshCw className="size-3.5" />
                    <span>Retry</span>
                  </Button>
                </div>
              ) : purchases.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/40 p-10 text-center space-y-3">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Receipt className="size-6" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-foreground">No course purchases yet</h2>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      When you enroll in a paid course or complete checkout, your transaction records and receipts appear here.
                    </p>
                  </div>
                  <Link href="/courses" className={buttonVariants({ size: "sm", className: "text-xs" })}>
                    Explore Course Catalog
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-card overflow-hidden shadow-2xs">
                  <div className="divide-y divide-border">
                    {purchases.map((purchase) => {
                      const courseMeta = courseById.get(purchase.course_id)
                      return (
                        <div
                          key={purchase.purchase_id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 hover:bg-muted/30 transition-colors"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                href={`/courses/${purchase.course_id}`}
                                className="text-sm font-semibold text-foreground hover:text-primary transition-colors truncate"
                              >
                                {courseMeta?.title || `Course ${purchase.course_id.slice(0, 8)}`}
                              </Link>
                              <Badge
                                variant="outline"
                                className={cn("text-[10px] font-semibold", getStatusBadgeClass(purchase.status))}
                              >
                                {purchase.status}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="size-3" />
                                {formatDate(purchase.created_at)}
                              </span>
                              {courseMeta?.institutionName && (
                                <span className="truncate">{courseMeta.institutionName}</span>
                              )}
                              <span className="font-mono text-[11px]">
                                Order #{purchase.purchase_id.slice(0, 8)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="text-sm font-bold font-mono text-foreground">
                              {formatMoney(purchase.amount, purchase.currency)}
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedPurchase(purchase)}
                              className="text-xs gap-1.5"
                            >
                              <FileText className="size-3.5" />
                              <span>Receipt</span>
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 2: Learner Memberships */}
          {activeTab === "memberships" && (
            <section aria-label="Institution Membership Subscriptions" className="space-y-4">
              {loadingSubscriptions ? (
                <div className="space-y-3">
                  {Array.from({ length: 2 }).map((_, idx) => (
                    <div key={idx} className="h-24 rounded-xl border border-border bg-card animate-pulse" />
                  ))}
                </div>
              ) : subscriptionsError ? (
                <div role="alert" className="rounded-xl border border-destructive/40 bg-card p-6 text-center space-y-3">
                  <ShieldAlert className="size-6 text-destructive mx-auto" />
                  <p className="text-sm font-semibold text-foreground">Unable to load memberships</p>
                  <Button variant="outline" size="sm" onClick={() => refetchSubscriptions()} className="gap-1.5 text-xs">
                    <RefreshCw className="size-3.5" />
                    <span>Retry</span>
                  </Button>
                </div>
              ) : subscriptions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/40 p-10 text-center space-y-3">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Layers className="size-6" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-foreground">No active academy memberships</h2>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      Academy memberships unlock bundled courses within a partner institution.
                    </p>
                  </div>
                  <Link href="/institution" className={buttonVariants({ size: "sm", className: "text-xs" })}>
                    Browse Institutions
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {subscriptions.map((sub) => {
                    const isActive = sub.status?.toUpperCase() === "ACTIVE"
                    const isConfirming = confirmCancelSubId === sub.subscription_id
                    return (
                      <div
                        key={sub.subscription_id}
                        className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-foreground">Membership Pass</span>
                              <Badge
                                variant="outline"
                                className={cn("text-[10px] font-semibold", getStatusBadgeClass(sub.status))}
                              >
                                {sub.status}
                              </Badge>
                            </div>
                            <p className="text-xs font-mono text-muted-foreground">
                              Plan ID: {sub.plan_id.slice(0, 8)}...
                            </p>
                          </div>
                          {isActive && <CheckCircle2 className="size-5 text-success shrink-0" />}
                        </div>

                        <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-xs">
                          <div>
                            <p className="text-muted-foreground">Started</p>
                            <p className="font-semibold text-foreground">{formatDate(sub.started_at)}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">
                              {sub.cancelled_at ? "Cancelled" : "Renews / Expires"}
                            </p>
                            <p className="font-semibold text-foreground">
                              {sub.cancelled_at ? formatDate(sub.cancelled_at) : formatDate(sub.expires_at)}
                            </p>
                          </div>
                        </div>

                        {isActive && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            {isConfirming ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setConfirmCancelSubId(null)}
                                  className="text-xs"
                                >
                                  Keep Plan
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  disabled={cancelMemberSubMutation.isPending}
                                  onClick={() => handleCancelMemberSub(sub.subscription_id)}
                                  className="text-xs gap-1.5"
                                >
                                  {cancelMemberSubMutation.isPending ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : (
                                    <XCircle className="size-3.5" />
                                  )}
                                  <span>Confirm Cancel</span>
                                </Button>
                              </>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setConfirmCancelSubId(sub.subscription_id)}
                                className="text-xs text-destructive hover:text-destructive"
                              >
                                Cancel Membership
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Workspace / Platform Subscription Billing */}
          {activeTab === "workspaces" && (
            <section aria-label="Workspace Platform Subscriptions" className="space-y-4">
              {loadingInstitutions ? (
                <div className="h-48 rounded-xl border border-border bg-card animate-pulse" />
              ) : institutionsError ? (
                <div role="alert" className="rounded-xl border border-destructive/40 bg-card p-6 text-center space-y-3">
                  <ShieldAlert className="size-6 text-destructive mx-auto" />
                  <p className="text-sm font-semibold text-foreground">Unable to load managed workspaces</p>
                  <Button variant="outline" size="sm" onClick={() => refetchInstitutions()} className="gap-1.5 text-xs">
                    <RefreshCw className="size-3.5" />
                    <span>Retry</span>
                  </Button>
                </div>
              ) : institutions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/40 p-10 text-center space-y-3">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Building2 className="size-6" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-foreground">No managed institution workspaces</h2>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      Create an academy workspace to unlock institution plans (Starter, Pro, Scale, Enterprise), usage quotas, and Stripe/Razorpay billing.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <Link
                      href="/pricing"
                      className={buttonVariants({ variant: "outline", size: "sm", className: "text-xs" })}
                    >
                      Compare Platform Plans
                    </Link>
                    <Link
                      href="/institution?action=create"
                      className={buttonVariants({ size: "sm", className: "text-xs" })}
                    >
                      Register Institution
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Workspace Picker Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-muted-foreground mr-1">
                        Workspace:
                      </span>
                      {institutions.map((inst) => (
                        <button
                          key={inst.id}
                          type="button"
                          onClick={() => setSelectedInstitutionId(inst.id)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer",
                            selectedInstitution?.id === inst.id
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {inst.name}
                        </button>
                      ))}
                    </div>
                    {selectedInstitution && (
                      <Link
                        href={`/institution/${selectedInstitution.id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline shrink-0"
                      >
                        <span>Open Studio</span>
                        <ExternalLink className="size-3.5" />
                      </Link>
                    )}
                  </div>

                  {selectedInstitution && (
                    <SubscriptionBillingView
                      institutionId={selectedInstitution.id}
                      institutionName={selectedInstitution.name}
                    />
                  )}
                </div>
              )}
            </section>
          )}
        </main>

        {selectedPurchase && typeof document !== "undefined" && createPortal(
          <div data-billing-print className="hidden">
            <style>{`@media print {
              body:has(> [data-billing-print]) { overflow: visible !important; }
              body:has(> [data-billing-print]) > :not([data-billing-print]) { display: none !important; }
              [data-billing-print] { display: block !important; color: black; background: white; padding: 24px; }
            }`}</style>
            <h1>LearnioX Payment Receipt</h1>
            <p>Course: {courseById.get(selectedPurchase.course_id)?.title || selectedPurchase.course_id}</p>
            <p>Amount: {formatMoney(selectedPurchase.amount, selectedPurchase.currency)}</p>
            <p>Status: {selectedPurchase.status}</p>
            <p>Purchased on: {formatDate(selectedPurchase.created_at)}</p>
            <p>Order ID: {selectedPurchase.purchase_id}</p>
            {selectedPurchase.payment_id && <p>Payment reference: {selectedPurchase.payment_id}</p>}
          </div>,
          document.body
        )}

        {/* Payment Receipt Modal */}
        <Dialog open={Boolean(selectedPurchase)} onOpenChange={(open) => !open && setSelectedPurchase(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-foreground">
                <Receipt className="size-4 text-primary" />
                <span>Payment Receipt</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                Verified transaction details for your LearnioX purchase.
              </DialogDescription>
            </DialogHeader>

            {selectedPurchase && (
              <div className="space-y-4 pt-2 text-xs">
                <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Course</span>
                    <span className="font-semibold text-foreground text-right">
                      {courseById.get(selectedPurchase.course_id)?.title || selectedPurchase.course_id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Amount</span>
                    <span className="font-bold font-mono text-foreground">
                      {formatMoney(selectedPurchase.amount, selectedPurchase.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Status</span>
                    <Badge
                      variant="outline"
                      className={cn("text-[10px]", getStatusBadgeClass(selectedPurchase.status))}
                    >
                      {selectedPurchase.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Purchased On</span>
                    <span className="font-medium text-foreground">{formatDate(selectedPurchase.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Order ID</span>
                    <span className="font-mono text-foreground">{selectedPurchase.purchase_id}</span>
                  </div>
                </div>

                {selectedPurchase.payment_id && (
                  <div className="rounded-xl border border-border bg-background p-4 space-y-2">
                    <p className="font-semibold text-foreground">Gateway Payment Record</p>
                    {loadingPaymentDetail ? (
                      <div className="flex items-center gap-2 text-muted-foreground py-2">
                        <Loader2 className="size-3.5 animate-spin" />
                        <span>Loading payment metadata...</span>
                      </div>
                    ) : paymentDetailError || !paymentDetail ? (
                      <p className="text-muted-foreground">
                        Payment Reference: <span className="font-mono">{selectedPurchase.payment_id}</span>
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Provider</span>
                          <span className="font-mono font-semibold text-foreground">{paymentDetail.provider}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Method</span>
                          <span className="font-mono text-foreground">{paymentDetail.payment_method}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground shrink-0">Transaction ID</span>
                          <span className="font-mono text-foreground truncate">{paymentDetail.provider_payment_id}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5 text-xs">
                    <Printer className="size-3.5" />
                    <span>Print Receipt</span>
                  </Button>
                  <Link
                    href={`/courses/${selectedPurchase.course_id}`}
                    className={buttonVariants({ size: "sm", className: "text-xs" })}
                  >
                    Go to Course
                  </Link>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </SidebarInset>
    </SidebarProvider>
  )
}
