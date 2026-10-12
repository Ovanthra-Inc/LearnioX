"use client"

import React, { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Plus,
  Upload,
  Radio,
  Video,
  BookOpen,
  Search,
  Filter,
  MoreVertical,
  Edit,
  BarChart3,
  MessageSquare,
  Play,
  Globe,
  Lock,
  Calendar,
  Clock,
  Sparkles,
  ExternalLink,
  ChevronDown,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Eye,
  Layers,
  Award,
  Tag,
  Crown,
  Percent,
  Copy,
  Check,
  PlusCircle,
  SlidersHorizontal,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  StudioLecture,
  StudioLiveStream,
} from "@/types/studio"
import {
  useStudioLectures,
  useStudioLiveStreams,
  useInstitutionAnalytics,
  useDeleteLesson,
  useStudioCoupons,
  useCreateCoupon,
  useDeleteCoupon,
  useStudioMembershipPlans,
  useCreateMembershipPlan,
  useDeleteMembershipPlan,
  useStudioTracks,
  useCreateStudioTrack,
  useDeleteStudioTrack,
} from "@/hooks/useStudio"
import { LectureUploadModal } from "@/components/institution/studio/lecture-upload-modal"
import { LiveControlRoomModal } from "@/components/institution/studio/live-control-room-modal"
import { CourseCreateStepper } from "@/components/institution/studio/course-create-stepper"
import { SetupAgentModal } from "@/components/institution/studio/setup-agent-modal"
import { AutomationsView } from "@/components/institution/studio/automations-view"
import { SubscriptionBillingView } from "@/components/institution/studio/subscription-billing-view"
import { Loader2, TrendingUp, Users, DollarSign, Zap, CreditCard } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

interface YouTubeStudioViewProps {
  institution: {
    id: string
    name: string
    slug: string
    role?: string
  }
  courses: { id: string; title: string; level?: string }[]
  initialOpenSetupAgent?: boolean
}

interface ColumnSettings {
  visibility: boolean
  courseTrack: boolean
  date: boolean
  views: boolean
  doubts: boolean
  completion: boolean
  rating: boolean
}

const DEFAULT_COLUMNS: ColumnSettings = {
  visibility: true,
  courseTrack: true,
  date: true,
  views: true,
  doubts: true,
  completion: true,
  rating: true,
}

export function YouTubeStudioView({
  institution,
  courses,
  initialOpenSetupAgent = false,
}: YouTubeStudioViewProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<"lectures" | "live" | "courses" | "tracks" | "promotions" | "memberships" | "automations" | "billing">("lectures")
  const [isCreatingCourse, setIsCreatingCourse] = useState(false)
  // Locally appended optimistic lectures from uploads (merged with real data)
  const [localLectures, setLocalLectures] = useState<StudioLecture[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [visibilityFilter, setVisibilityFilter] = useState<string>("ALL")

  // Customizable table column visibility state
  const [visibleColumns, setVisibleColumns] = useState<ColumnSettings>(DEFAULT_COLUMNS)
  const [showColumnMenu, setShowColumnMenu] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem("learniox_studio_visible_columns")
      if (saved) {
        setVisibleColumns({ ...DEFAULT_COLUMNS, ...JSON.parse(saved) })
      }
    } catch {}
  }, [])

  const toggleColumn = (key: keyof ColumnSettings) => {
    setVisibleColumns((prev) => {
      const updated = { ...prev, [key]: !prev[key] }
      try {
        localStorage.setItem("learniox_studio_visible_columns", JSON.stringify(updated))
      } catch {}
      return updated
    })
  }

  // Modals
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)
  const [isLiveModalOpen, setIsLiveModalOpen] = useState(false)
  const [isSetupAgentOpen, setIsSetupAgentOpen] = useState(initialOpenSetupAgent)
  const [selectedLiveStream, setSelectedLiveStream] = useState<StudioLiveStream | undefined>(undefined)

  useEffect(() => {
    if (initialOpenSetupAgent) {
      setIsSetupAgentOpen(true)
    }
  }, [initialOpenSetupAgent])

  // Promotions & Coupon Creation Form State
  const [isCreateCouponOpen, setIsCreateCouponOpen] = useState(false)
  const [newCouponCode, setNewCouponCode] = useState("")
  const [newDiscountType, setNewDiscountType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE")
  const [newDiscountValue, setNewDiscountValue] = useState<number>(20)
  const [newMaxUsage, setNewMaxUsage] = useState<number>(0)
  const [newExpiresAt, setNewExpiresAt] = useState<string>("")
  const [copiedCouponId, setCopiedCouponId] = useState<string | null>(null)

  // Membership Plan Creation Form State
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState(false)
  const [newPlanName, setNewPlanName] = useState("")
  const [newPlanDescription, setNewPlanDescription] = useState("")
  const [newPlanPrice, setNewPlanPrice] = useState<number>(499)
  const [newBillingCycle, setNewBillingCycle] = useState<"MONTHLY" | "YEARLY" | "LIFETIME">("MONTHLY")
  const [copiedPlanId, setCopiedPlanId] = useState<string | null>(null)

  const isOwnerOrAdmin = ["OWNER", "ADMIN"].includes((institution.role || "OWNER").toUpperCase())

  // Real API hooks — replace SEED data
  const { lectures: apiLectures, isLoading: isLoadingLectures } = useStudioLectures(institution.id)
  const { data: liveStreams = [], isLoading: isLoadingLive } = useStudioLiveStreams(institution.id)
  const { data: analytics } = useInstitutionAnalytics(institution.id)
  const deleteLessonMutation = useDeleteLesson()

  // Coupon & Membership API Hooks
  const { data: coupons = [], isLoading: isLoadingCoupons } = useStudioCoupons(institution.id)
  const createCouponMutation = useCreateCoupon(institution.id)
  const deleteCouponMutation = useDeleteCoupon(institution.id)

  const { data: membershipPlans = [], isLoading: isLoadingPlans } = useStudioMembershipPlans(institution.id)
  const createPlanMutation = useCreateMembershipPlan(institution.id)
  const deletePlanMutation = useDeleteMembershipPlan(institution.id)

  // Tracks Management State & API Hooks
  const [isCreateTrackOpen, setIsCreateTrackOpen] = useState(false)
  const [newTrackName, setNewTrackName] = useState("")
  const [newTrackDescription, setNewTrackDescription] = useState("")
  const [newTrackIcon, setNewTrackIcon] = useState("Layers")
  const [newTrackColor, setNewTrackColor] = useState("blue")

  const { data: studioTracks = [], isLoading: isLoadingTracks } = useStudioTracks(institution.id)
  const createTrackMutation = useCreateStudioTrack(institution.id)
  const deleteTrackMutation = useDeleteStudioTrack(institution.id)

  // Merge optimistic local uploads with server data (local ones shown first)
  const lectures = [...localLectures, ...apiLectures.filter(
    (api) => !localLectures.some((local) => local.id === api.id)
  )]

  // Filtered Lectures
  const filteredLectures = lectures.filter((lec) => {
    const matchesSearch =
      searchQuery === "" ||
      lec.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lec.courseTitle.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesVisibility =
      visibilityFilter === "ALL" || lec.visibility === visibilityFilter

    return matchesSearch && matchesVisibility
  })

  const handleLectureUpload = (newLecture: Partial<StudioLecture>) => {
    setLocalLectures((prev) => [newLecture as StudioLecture, ...prev])
  }

  const handleDeleteLecture = async (id: string) => {
    try {
      await deleteLessonMutation.mutateAsync(id)
      setLocalLectures((prev) => prev.filter((l) => l.id !== id))
      toast.success("Lecture deleted from studio.")
    } catch {
      // If the lesson was a local optimistic entry only, remove from local state
      setLocalLectures((prev) => prev.filter((l) => l.id !== id))
      toast.success("Lecture removed from studio.")
    }
  }

  if (isCreatingCourse) {
    return (
      <div className="w-full space-y-4">
        <CourseCreateStepper
          institutionId={institution.id}
          onCancel={() => setIsCreatingCourse(false)}
          onComplete={() => setIsCreatingCourse(false)}
        />
      </div>
    )
  }

  return (
    <div className="w-full space-y-5">
      
      {/* ========================================================================= */}
      {/* 1. YOUTUBE STUDIO TOP HEADER & "+ CREATE" ACTION BAR                      */}
      {/* ========================================================================= */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-4">
        <div>
          <h2 className="text-xl font-black tracking-tight text-foreground font-sans flex items-center gap-2">
            <Video className="size-5 text-primary" />
            <span>Course Studio & Creator Hub</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Manage your video lectures, live cohort streaming rooms, and authored curriculum tracks.
          </p>
        </div>

        {/* "+ CREATE" Dropdown Button (YouTube Studio Style) */}
        {isOwnerOrAdmin && (
          <div className="flex items-center gap-2">
            {/* Autonomous AI Setup Agent Quick Launch */}
            <button
              type="button"
              onClick={() => setIsSetupAgentOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 px-3.5 py-2 text-xs font-bold text-white shadow-md hover:from-purple-500 hover:to-indigo-500 transition-all active:scale-95 cursor-pointer border border-purple-400/30"
            >
              <Sparkles className="size-3.5 animate-pulse text-purple-200" />
              <span>AI Setup Agent</span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-md hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer"
                >
                  <Plus className="size-4" />
                  <span>CREATE</span>
                  <ChevronDown className="size-3.5 opacity-80" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-56 rounded-xl border border-border bg-popover p-1.5 shadow-2xl text-popover-foreground z-50 animate-in zoom-in-95"
              >
                {/* Action 1: Upload Video */}
                <DropdownMenuItem
                  onClick={() => setIsUploadModalOpen(true)}
                  className="gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-popover-foreground transition-colors font-medium"
                >
                  <div className="flex size-6 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <Upload className="size-3.5" />
                  </div>
                  <span>Upload Video / Lecture</span>
                </DropdownMenuItem>

                {/* Action 2: Go Live */}
                <DropdownMenuItem
                  onClick={() => {
                    setSelectedLiveStream(liveStreams[0])
                    setIsLiveModalOpen(true)
                  }}
                  className="gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-popover-foreground transition-colors font-medium"
                >
                  <div className="flex size-6 items-center justify-center rounded-md bg-rose-600/10 text-rose-500">
                    <Radio className="size-3.5" />
                  </div>
                  <span>Go Live (Live Control Room)</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="my-1 bg-border/60" />

                {/* Action 3: New Course Track */}
                <DropdownMenuItem
                  onClick={() => setIsCreatingCourse(true)}
                  className="gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-popover-foreground transition-colors font-medium"
                >
                  <div className="flex size-6 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-500">
                    <BookOpen className="size-3.5" />
                  </div>
                  <span>New Course Curriculum Track</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="my-1 bg-border/60" />

                {/* Action 4: New Custom Taxonomy Track */}
                <DropdownMenuItem
                  onClick={() => {
                    setActiveTab("tracks")
                    setIsCreateTrackOpen(true)
                  }}
                  className="gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-popover-foreground transition-colors font-medium"
                >
                  <div className="flex size-6 items-center justify-center rounded-md bg-cyan-500/10 text-cyan-400">
                    <Layers className="size-3.5" />
                  </div>
                  <span>New Academy Specialization Track</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="my-1 bg-border/60" />

                {/* Action 4: AI Setup Agent */}
                <DropdownMenuItem
                  onClick={() => setIsSetupAgentOpen(true)}
                  className="gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-popover-foreground transition-colors font-medium"
                >
                  <div className="flex size-6 items-center justify-center rounded-md bg-purple-500/10 text-purple-400">
                    <Sparkles className="size-3.5" />
                  </div>
                  <span>Autonomous Setup Agent</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. REAL-TIME ANALYTICS BANNER (replaces static numbers)                   */}
      {/* ========================================================================= */}
      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: "Total Students",
              value: analytics.total_students.toLocaleString(),
              sub: `+${analytics.recent_enrollments_count_7d} this week`,
              icon: Users,
              color: "text-blue-400",
              bg: "bg-blue-500/10",
            },
            {
              label: "Active Enrollments",
              value: analytics.active_enrollments.toLocaleString(),
              sub: `${analytics.total_enrollments} lifetime`,
              icon: TrendingUp,
              color: "text-emerald-400",
              bg: "bg-emerald-500/10",
            },
            {
              label: "Published Courses",
              value: `${analytics.total_published_courses} / ${analytics.total_courses}`,
              sub: "total courses",
              icon: BookOpen,
              color: "text-primary",
              bg: "bg-primary/10",
            },
            {
              label: "Revenue",
              value: `${analytics.currency} ${Number(analytics.total_revenue).toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
              sub: `+${analytics.currency} ${Number(analytics.recent_revenue_7d).toLocaleString(undefined, { maximumFractionDigits: 0 })} this week`,
              icon: DollarSign,
              color: "text-amber-400",
              bg: "bg-amber-500/10",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-xs"
            >
              <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", stat.bg)}>
                <stat.icon className={cn("size-4", stat.color)} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide truncate">{stat.label}</p>
                <p className="text-sm font-black text-foreground">{stat.value}</p>
                <p className="text-[10px] text-muted-foreground truncate">{stat.sub}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. STUDIO NAVIGATION TABS (Videos, Live Streams, Courses)                 */}
      {/* ========================================================================= */}
      <div className="border-b border-border flex space-x-6 text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveTab("lectures")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "lectures"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Video className="size-4" />
          <span>Videos & Lectures</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {lectures.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("live")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "live"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Radio className="size-4 text-rose-500" />
          <span>Live Streams & Webinars</span>
          <span className="rounded-full bg-rose-500/10 text-rose-500 border border-rose-500/20 px-1.5 py-0.2 text-[10px] font-bold">
            {liveStreams.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("courses")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "courses"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <BookOpen className="size-4" />
          <span>Courses & Curricula</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {courses.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("tracks")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "tracks"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Layers className="size-4 text-cyan-400" />
          <span>Academy Tracks & Taxonomy</span>
          <span className="rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 px-1.5 py-0.2 text-[10px] font-bold">
            {studioTracks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("promotions")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "promotions"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Tag className="size-4 text-amber-500" />
          <span>Promotions & Coupons</span>
          <span className="rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20 px-1.5 py-0.2 text-[10px] font-bold">
            {coupons.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("memberships")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "memberships"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Crown className="size-4 text-purple-400" />
          <span>Memberships & Tiers</span>
          <span className="rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 px-1.5 py-0.2 text-[10px] font-bold">
            {membershipPlans.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("automations")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "automations"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Zap className="size-4 text-emerald-400" />
          <span>Operational Automations</span>
          <span className="rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.2 text-[10px] font-bold">
            AI Engine
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("billing")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
            activeTab === "billing"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <CreditCard className="size-4 text-sky-400" />
          <span>Billing & Plan</span>
          <span className="rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20 px-1.5 py-0.2 text-[10px] font-bold">
            Quotas
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 3. TAB 1: VIDEOS & LECTURES (YOUTUBE STUDIO CONTENT TABLE)                 */}
      {/* ========================================================================= */}
      {activeTab === "lectures" && (
        <div className="space-y-4">
          
          {/* Search & Visibility Filters Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border/80 text-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter lectures by title or topic..."
                className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground font-semibold">Visibility:</span>
              <select
                value={visibilityFilter}
                onChange={(e) => setVisibilityFilter(e.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer font-sans"
              >
                <option value="ALL">All Visibilities</option>
                <option value="PUBLIC">Public & Free</option>
                <option value="ENROLLED_ONLY">Enrolled Only</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="DRAFT">Draft</option>
              </select>

              {/* Column Visibility Customizer */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowColumnMenu(!showColumnMenu)}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground hover:bg-secondary/60 flex items-center gap-1.5 cursor-pointer font-sans"
                  title="Customize table columns"
                >
                  <SlidersHorizontal className="size-3.5 text-muted-foreground" />
                  <span className="hidden sm:inline">Columns</span>
                  <span className="text-[10px] text-muted-foreground">▾</span>
                </button>
                {showColumnMenu && (
                  <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border border-border bg-card p-2 shadow-2xl z-30 space-y-1 animate-in fade-in-0 duration-150">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 mb-1">
                      Customize Columns
                    </div>
                    {[
                      { key: "visibility", label: "Visibility" },
                      { key: "courseTrack", label: "Course Track" },
                      { key: "date", label: "Date" },
                      { key: "views", label: "Views" },
                      { key: "doubts", label: "Doubts" },
                      { key: "completion", label: "Completion Rate" },
                      { key: "rating", label: "Rating" },
                    ].map(({ key, label }) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 px-2 py-1 rounded text-xs hover:bg-secondary/60 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={visibleColumns[key as keyof ColumnSettings]}
                          onChange={() => toggleColumn(key as keyof ColumnSettings)}
                          className="rounded border-border size-3.5 text-primary focus:ring-primary"
                        />
                        <span className="text-foreground">{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* YouTube Studio Content Table */}
          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                
                {/* Table Header */}
                <thead>
                  <tr className="border-b border-border/80 bg-secondary/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4 min-w-[320px]">Video / Lecture</th>
                    {visibleColumns.visibility && <th className="py-3 px-3 min-w-[120px]">Visibility</th>}
                    {visibleColumns.courseTrack && <th className="py-3 px-3 min-w-[200px]">Course Track</th>}
                    {visibleColumns.date && <th className="py-3 px-3 min-w-[100px]">Date</th>}
                    {visibleColumns.views && <th className="py-3 px-3 min-w-[90px] text-right">Views</th>}
                    {visibleColumns.doubts && <th className="py-3 px-3 min-w-[90px] text-right">Doubts</th>}
                    {visibleColumns.completion && <th className="py-3 px-3 min-w-[90px] text-right">Completion</th>}
                    {visibleColumns.rating && <th className="py-3 px-4 min-w-[80px] text-right">Rating</th>}
                  </tr>
                </thead>

                {/* Table Body */}
                <tbody className="divide-y divide-border/60">
                  {isLoadingLectures ? (
                    // Loading skeleton rows
                    [...Array(3)].map((_, i) => (
                      <tr key={`skeleton-${i}`} className="animate-pulse">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3.5">
                            <div className="aspect-video w-28 rounded-lg bg-secondary/80 shrink-0" />
                            <div className="space-y-2 flex-1">
                              <div className="h-3 bg-secondary/80 rounded w-3/4" />
                              <div className="h-2.5 bg-secondary/60 rounded w-1/2" />
                            </div>
                          </div>
                        </td>
                        {Object.values(visibleColumns).filter(Boolean).map((_, j) => (
                          <td key={j} className="py-3 px-3">
                            <div className="h-3 bg-secondary/60 rounded w-full max-w-[80px] ml-auto" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : filteredLectures.length === 0 ? (
                    // Empty state
                    <tr>
                      <td colSpan={1 + Object.values(visibleColumns).filter(Boolean).length} className="py-16 text-center">
                        <div className="flex flex-col items-center gap-4 text-muted-foreground">
                          <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary/60 border border-border">
                            <Video className="size-7 text-muted-foreground/60" />
                          </div>
                          <div>
                            <p className="font-bold text-sm text-foreground">
                              {searchQuery ? "No lectures match your search" : "No lectures yet"}
                            </p>
                            <p className="text-xs mt-1 max-w-xs mx-auto">
                              {searchQuery
                                ? "Try a different search term or clear the filter."
                                : "Upload your first video lecture or use the AI Setup Agent to create a complete course automatically."}
                            </p>
                          </div>
                          {!searchQuery && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setIsUploadModalOpen(true)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
                              >
                                <Upload className="size-3.5" />
                                Upload Lecture
                              </button>
                              <button
                                type="button"
                                onClick={() => setIsSetupAgentOpen(true)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600/20 border border-purple-500/30 px-3 py-1.5 text-xs font-bold text-purple-400 hover:bg-purple-600/30 transition-colors cursor-pointer"
                              >
                                <Sparkles className="size-3.5" />
                                AI Setup Agent
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                  filteredLectures.map((lec) => (
                    <tr
                      key={lec.id}
                      className="hover:bg-sidebar-accent/50 transition-colors group"
                    >
                      {/* Column 1: Thumbnail & Title + Hover Action Bar */}
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-3.5">
                          {/* Video Thumbnail with duration */}
                          <div className="relative aspect-video w-28 sm:w-32 rounded-lg bg-secondary overflow-hidden shrink-0 border border-border shadow-2xs">
                            <img
                              src={lec.thumbnailUrl}
                              alt={lec.title}
                              className="size-full object-cover"
                            />
                            <span className="absolute bottom-1 right-1 bg-black/80 text-white font-mono text-[9px] font-bold px-1.5 py-0.2 rounded">
                              {lec.duration}
                            </span>
                          </div>

                          {/* Title, Description & Hover Action Icons */}
                          <div className="grid leading-tight min-w-0 space-y-1">
                            <span className="font-bold text-foreground text-xs line-clamp-1 group-hover:text-primary transition-colors">
                              {lec.title}
                            </span>
                            <p className="text-[11px] text-muted-foreground line-clamp-1 leading-snug">
                              {lec.description}
                            </p>

                            {/* YouTube Studio Hover Action Icons */}
                            <div className="flex items-center gap-2 pt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                title="Edit Details"
                                onClick={() => toast.info(`Editing details for ${lec.title}`)}
                                className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                              >
                                <Edit className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Lecture Analytics"
                                onClick={() => toast.info(`Analytics view for ${lec.title}`)}
                                className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                              >
                                <BarChart3 className="size-3.5" />
                              </button>
                              <Link
                                href={`/community?channel=comm-fullstack`}
                                title="View Doubts & Discussion"
                                className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                              >
                                <MessageSquare className="size-3.5" />
                              </Link>
                              <Link
                                href={`/courses/${lec.courseId}/learn`}
                                target="_blank"
                                title="Preview on Student Video Player"
                                className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                              >
                                <Play className="size-3.5 fill-current" />
                              </Link>
                              <button
                                type="button"
                                title="Delete Lecture"
                                onClick={() => handleDeleteLecture(lec.id)}
                                className="p-1 rounded-md bg-secondary hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Column 2: Visibility */}
                      {visibleColumns.visibility && (
                        <td className="py-3 px-3">
                          {lec.visibility === "PUBLIC" && (
                            <span className="inline-flex items-center gap-1 text-emerald-500 font-bold text-[11px]">
                              <Globe className="size-3" />
                              <span>Public</span>
                            </span>
                          )}
                          {lec.visibility === "ENROLLED_ONLY" && (
                            <span className="inline-flex items-center gap-1 text-primary font-bold text-[11px]">
                              <Lock className="size-3" />
                              <span>Enrolled</span>
                            </span>
                          )}
                          {lec.visibility === "SCHEDULED" && (
                            <span className="inline-flex items-center gap-1 text-amber-500 font-bold text-[11px]">
                              <Calendar className="size-3" />
                              <span>Scheduled</span>
                            </span>
                          )}
                          {lec.visibility === "PRIVATE" && (
                            <span className="inline-flex items-center gap-1 text-muted-foreground font-bold text-[11px]">
                              <AlertCircle className="size-3" />
                              <span>Private</span>
                            </span>
                          )}
                        </td>
                      )}

                      {/* Column 3: Course Curriculum */}
                      {visibleColumns.courseTrack && (
                        <td className="py-3 px-3">
                          <div className="grid leading-tight">
                            <span className="font-semibold text-foreground text-[11px] truncate max-w-[180px]">
                              {lec.courseTitle}
                            </span>
                            <span className="text-[10px] text-muted-foreground truncate max-w-[180px]">
                              {lec.moduleTitle}
                            </span>
                          </div>
                        </td>
                      )}

                      {/* Column 4: Date */}
                      {visibleColumns.date && (
                        <td className="py-3 px-3 text-muted-foreground text-[11px]">
                          {lec.createdAt}
                        </td>
                      )}

                      {/* Column 5: Views */}
                      {visibleColumns.views && (
                        <td className="py-3 px-3 text-right font-bold text-foreground">
                          {lec.viewsCount.toLocaleString()}
                        </td>
                      )}

                      {/* Column 6: Doubts */}
                      {visibleColumns.doubts && (
                        <td className="py-3 px-3 text-right">
                          <Link
                            href="/community"
                            className="font-bold text-primary hover:underline inline-flex items-center gap-1"
                          >
                            <span>{lec.doubtsCount}</span>
                          </Link>
                        </td>
                      )}

                      {/* Column 7: Completion Rate */}
                      {visibleColumns.completion && (
                        <td className="py-3 px-3 text-right font-bold text-foreground">
                          {lec.completionRate}%
                        </td>
                      )}

                      {/* Column 8: Rating */}
                      {visibleColumns.rating && (
                        <td className="py-3 px-4 text-right font-bold text-amber-400">
                          {lec.rating} ★
                        </td>
                      )}
                    </tr>
                  ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. TAB 2: LIVE STREAMS & WEBINARS (YOUTUBE STUDIO LIVE CONTROL ROOM)      */}
      {/* ========================================================================= */}
      {activeTab === "live" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-foreground font-sans flex items-center gap-2">
                <Radio className="size-4 text-rose-500" />
                <span>Live Broadcasts & Cohort Office Hours</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Manage your real-time OBS/RTMP streaming sessions and student Q&A desks.
              </p>
            </div>

            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSelectedLiveStream(liveStreams[0])
                  setIsLiveModalOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-transform active:scale-95 cursor-pointer"
              >
                <Radio className="size-3.5" />
                <span>Enter Live Control Room</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {liveStreams.map((st) => (
              <div
                key={st.id}
                className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs space-y-3 p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="relative aspect-video w-36 rounded-xl bg-zinc-950 overflow-hidden shrink-0 border border-border">
                    <img src={st.thumbnailUrl} alt={st.title} className="size-full object-cover" />
                    {st.status === "LIVE_NOW" ? (
                      <span className="absolute top-2 left-2 flex items-center gap-1 bg-rose-600 text-white font-bold text-[9px] px-2 py-0.5 rounded-full uppercase shadow-md">
                        <span className="size-1.5 rounded-full bg-white animate-ping" />
                        <span>LIVE</span>
                      </span>
                    ) : (
                      <span className="absolute top-2 left-2 bg-black/80 text-white font-bold text-[9px] px-2 py-0.5 rounded-full uppercase">
                        UPCOMING
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0 flex-1">
                    <h4 className="font-bold text-foreground text-xs line-clamp-2">{st.title}</h4>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">{st.description}</p>
                    <div className="text-[10px] text-primary font-semibold">{st.courseTitle}</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3 text-muted-foreground text-[11px]">
                    {st.status === "LIVE_NOW" ? (
                      <span className="text-emerald-500 font-bold flex items-center gap-1">
                        <Eye className="size-3.5" />
                        <span>{st.currentViewers} watching now</span>
                      </span>
                    ) : (
                      <span>Scheduled: {st.scheduledStartTime}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLiveStream(st)
                      setIsLiveModalOpen(true)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 px-3 py-1 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <span>Manage Stream</span>
                    <ExternalLink className="size-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. TAB 3: COURSES & CURRICULA TRACKS                                      */}
      {/* ========================================================================= */}
      {activeTab === "courses" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-foreground font-sans">Authored Tracks & Curricula</h3>
              <p className="text-xs text-muted-foreground">Manage course playlists, sandboxes, and student enrollments</p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreatingCourse(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Create New Track</span>
            </button>
          </div>

          <div className="space-y-3">
            {courses.map((c: any) => (
              <div
                key={c.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-border/80 bg-card p-4 gap-3 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-foreground">{c.title}</h4>
                    <span className="rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.2 text-[9px] font-bold">
                      {c.status || "PUBLISHED"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {c.total_lessons || 24} Lessons • Level: {c.level || "Intermediate"} • Enrolled: {(c.enrolled_count || 1200).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/courses/${c.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline px-2 py-1"
                  >
                    <span>Preview</span>
                    <ExternalLink className="size-3" />
                  </Link>
                  <Link
                    href={`/community?channel=comm-fullstack`}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-secondary/80"
                  >
                    <MessageSquare className="size-3 text-primary" />
                    <span>Community</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. TAB 4: PROMOTIONS & DISCOUNT COUPONS                                   */}
      {/* ========================================================================= */}
      {activeTab === "promotions" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 rounded-xl border border-border/80">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Tag className="size-4 text-amber-500" />
                <span>Discount Coupons & Promotions</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Issue promo codes, launch discounts, and special pricing for your learners.
              </p>
            </div>
            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => setIsCreateCouponOpen(!isCreateCouponOpen)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="size-3.5" />
                <span>{isCreateCouponOpen ? "Close Form" : "Create Coupon"}</span>
              </button>
            )}
          </div>

          {/* Create Coupon Drawer / Panel */}
          {isCreateCouponOpen && (
            <div className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-foreground">New Discount Coupon</h4>
                <span className="text-[10px] text-muted-foreground font-mono">POST /coupons</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Coupon Code</label>
                  <input
                    type="text"
                    value={newCouponCode}
                    onChange={(e) => setNewCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
                    placeholder="e.g. LAUNCH50"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono font-bold uppercase text-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Discount Type</label>
                  <select
                    value={newDiscountType}
                    onChange={(e) => setNewDiscountType(e.target.value as any)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED">Fixed Amount (₹ / $)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">
                    Discount Value {newDiscountType === "PERCENTAGE" ? "(%)" : "(₹)"}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={newDiscountType === "PERCENTAGE" ? 100 : 99999}
                    value={newDiscountValue}
                    onChange={(e) => setNewDiscountValue(Number(e.target.value))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Max Uses (0 = Unlimited)</label>
                  <input
                    type="number"
                    min={0}
                    value={newMaxUsage}
                    onChange={(e) => setNewMaxUsage(Number(e.target.value))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
                <button
                  type="button"
                  onClick={() => setIsCreateCouponOpen(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={createCouponMutation.isPending || !newCouponCode.trim()}
                  onClick={async () => {
                    if (!newCouponCode.trim()) {
                      toast.error("Please enter a valid coupon code.")
                      return
                    }
                    try {
                      await createCouponMutation.mutateAsync({
                        code: newCouponCode.trim(),
                        discount_type: newDiscountType,
                        discount_value: Number(newDiscountValue),
                        max_usage: Number(newMaxUsage),
                        expires_at: newExpiresAt ? new Date(newExpiresAt).toISOString() : null,
                      })
                      toast.success(`Coupon ${newCouponCode} created successfully!`)
                      setNewCouponCode("")
                      setIsCreateCouponOpen(false)
                    } catch (err: any) {
                      toast.error(err?.response?.data?.message || "Failed to create coupon")
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {createCouponMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Tag className="size-3" />}
                  <span>Save Coupon</span>
                </button>
              </div>
            </div>
          )}

          {/* Coupons List */}
          {isLoadingCoupons ? (
            <div className="flex items-center justify-center p-12 text-muted-foreground">
              <Loader2 className="size-6 animate-spin text-primary mr-2" />
              <span className="text-xs">Loading coupons...</span>
            </div>
          ) : coupons.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-12 text-center space-y-3">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
                <Tag className="size-6" />
              </div>
              <h4 className="text-sm font-bold text-foreground">No active coupons</h4>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Drive more enrollments by creating your first discount code or seasonal campaign.
              </p>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  onClick={() => setIsCreateCouponOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Create First Coupon</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {coupons.map((coupon) => (
                <div
                  key={coupon.id}
                  className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs hover:border-border transition-colors relative"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 border border-amber-500/30 text-xs font-mono font-black tracking-wider">
                          {coupon.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(coupon.code)
                            setCopiedCouponId(coupon.id)
                            toast.success(`Coupon code ${coupon.code} copied!`)
                            setTimeout(() => setCopiedCouponId(null), 2000)
                          }}
                          className="p-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          title="Copy Code"
                        >
                          {copiedCouponId === coupon.id ? (
                            <Check className="size-3 text-emerald-400" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                        </button>
                      </div>
                      <p className="text-base font-black text-foreground">
                        {coupon.discount_type === "PERCENTAGE"
                          ? `${coupon.discount_value}% OFF`
                          : `₹${coupon.discount_value} OFF`}
                      </p>
                    </div>

                    <span
                      className={cn(
                        "rounded px-2 py-0.5 text-[9px] font-bold border",
                        coupon.is_active
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                          : "bg-muted text-muted-foreground border-border"
                      )}
                    >
                      {coupon.is_active ? "ACTIVE" : "EXPIRED"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border/70">
                    <span>
                      Uses: <strong className="text-foreground">{coupon.used_count}</strong> / {coupon.max_usage > 0 ? coupon.max_usage : "∞"}
                    </span>
                    {isOwnerOrAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm(`Delete coupon ${coupon.code}?`)) {
                            await deleteCouponMutation.mutateAsync(coupon.id)
                            toast.success("Coupon deleted")
                          }
                        }}
                        className="text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                        title="Delete Coupon"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. TAB 5: MEMBERSHIP PLANS & RECURRING TIERS                              */}
      {/* ========================================================================= */}
      {activeTab === "memberships" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 rounded-xl border border-border/80">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Crown className="size-4 text-purple-400" />
                <span>Membership Tiers & Subscriptions</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Set up recurring subscription tiers granting full access to your academy courses and community.
              </p>
            </div>
            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => setIsCreatePlanOpen(!isCreatePlanOpen)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="size-3.5" />
                <span>{isCreatePlanOpen ? "Close Form" : "Create Plan"}</span>
              </button>
            )}
          </div>

          {/* Create Plan Drawer / Panel */}
          {isCreatePlanOpen && (
            <div className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-foreground">New Membership Tier</h4>
                <span className="text-[10px] text-muted-foreground font-mono">POST /institutions/{'{id}'}/membership-plans</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Tier Name</label>
                  <input
                    type="text"
                    value={newPlanName}
                    onChange={(e) => setNewPlanName(e.target.value)}
                    placeholder="e.g. Pro Scholar / VIP Lounge"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Billing Cycle</label>
                  <select
                    value={newBillingCycle}
                    onChange={(e) => setNewBillingCycle(e.target.value as any)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="YEARLY">Yearly</option>
                    <option value="LIFETIME">Lifetime</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Price (₹ / $)</label>
                  <input
                    type="number"
                    min={0}
                    value={newPlanPrice}
                    onChange={(e) => setNewPlanPrice(Number(e.target.value))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Tier Description & Perks</label>
                  <textarea
                    rows={2}
                    value={newPlanDescription}
                    onChange={(e) => setNewPlanDescription(e.target.value)}
                    placeholder="e.g. Full access to all current and future bootcamps, priority community role, and live webinars."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
                <button
                  type="button"
                  onClick={() => setIsCreatePlanOpen(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={createPlanMutation.isPending || !newPlanName.trim()}
                  onClick={async () => {
                    if (!newPlanName.trim()) {
                      toast.error("Please enter a tier name.")
                      return
                    }
                    try {
                      await createPlanMutation.mutateAsync({
                        name: newPlanName.trim(),
                        description: newPlanDescription.trim() || undefined,
                        price: Number(newPlanPrice),
                        billing_cycle: newBillingCycle,
                      })
                      toast.success(`Membership plan "${newPlanName}" created!`)
                      setNewPlanName("")
                      setNewPlanDescription("")
                      setIsCreatePlanOpen(false)
                    } catch (err: any) {
                      toast.error(err?.response?.data?.message || "Failed to create membership plan")
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {createPlanMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Crown className="size-3" />}
                  <span>Save Plan</span>
                </button>
              </div>
            </div>
          )}

          {/* Membership Plans List */}
          {isLoadingPlans ? (
            <div className="flex items-center justify-center p-12 text-muted-foreground">
              <Loader2 className="size-6 animate-spin text-primary mr-2" />
              <span className="text-xs">Loading membership plans...</span>
            </div>
          ) : membershipPlans.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-12 text-center space-y-3">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-purple-500/10 text-purple-400">
                <Crown className="size-6" />
              </div>
              <h4 className="text-sm font-bold text-foreground">No membership tiers configured</h4>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Offer monthly or yearly subscription access to unlock steady recurring revenue for your academy.
              </p>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  onClick={() => setIsCreatePlanOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Create First Membership Tier</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {membershipPlans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs hover:border-purple-500/40 transition-colors flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="size-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
                          <Crown className="size-4" />
                        </div>
                        <h4 className="text-sm font-black text-foreground">{plan.name}</h4>
                      </div>
                      <span className="rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                        {plan.billing_cycle}
                      </span>
                    </div>

                    <div>
                      <p className="text-2xl font-black text-foreground">
                        ₹{Number(plan.price).toLocaleString()}
                        <span className="text-xs font-normal text-muted-foreground ml-1">
                          / {plan.billing_cycle === "MONTHLY" ? "mo" : plan.billing_cycle === "YEARLY" ? "yr" : "one-time"}
                        </span>
                      </p>
                    </div>

                    {plan.description && (
                      <p className="text-xs text-muted-foreground line-clamp-3">
                        {plan.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-border/70 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        const link = `${window.location.origin}/institution/${institution.id}?plan=${plan.id}`
                        navigator.clipboard.writeText(link)
                        setCopiedPlanId(plan.id)
                        toast.success("Shareable membership link copied!")
                        setTimeout(() => setCopiedPlanId(null), 2000)
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer"
                    >
                      {copiedPlanId === plan.id ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                      <span>Copy Link</span>
                    </button>

                    {isOwnerOrAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm(`Delete membership plan "${plan.name}"?`)) {
                            await deletePlanMutation.mutateAsync(plan.id)
                            toast.success("Membership plan deleted")
                          }
                        }}
                        className="text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                        title="Delete Plan"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5B. TAB 4: ACADEMY TRACKS & TAXONOMY                                      */}
      {/* ========================================================================= */}
      {activeTab === "tracks" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-3">
            <div>
              <h3 className="text-sm font-black tracking-tight text-foreground font-sans flex items-center gap-2">
                <Layers className="size-4 text-cyan-400" />
                <span>Custom Curriculum Tracks & Taxonomy</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Define specialized subjects, learning paths, and departments tailored to your organization.
              </p>
            </div>

            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => setIsCreateTrackOpen(!isCreateTrackOpen)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="size-3.5" />
                <span>{isCreateTrackOpen ? "Close Form" : "Create Custom Track"}</span>
              </button>
            )}
          </div>

          {/* Create Track Panel */}
          {isCreateTrackOpen && (
            <div className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-foreground">New Academy Specialization Track</h4>
                <span className="text-[10px] text-muted-foreground font-mono">POST /api/v1/categories (institution-scoped)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Track Title</label>
                  <input
                    type="text"
                    value={newTrackName}
                    onChange={(e) => setNewTrackName(e.target.value)}
                    placeholder="e.g. Clinical Cardiology / Corporate Finance"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Icon Visual</label>
                  <select
                    value={newTrackIcon}
                    onChange={(e) => setNewTrackIcon(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="Layers">Layers (Architecture / Full-Stack)</option>
                    <option value="Sparkles">Sparkles (AI / Innovation)</option>
                    <option value="Cpu">Cpu (Cloud / Systems)</option>
                    <option value="Shield">Shield (Security / Compliance)</option>
                    <option value="Atom">Atom (Science / Quantum / Research)</option>
                    <option value="BookOpen">BookOpen (Theory / Humanities)</option>
                    <option value="Compass">Compass (Algorithms / Strategy)</option>
                    <option value="GraduationCap">GraduationCap (Core Academy)</option>
                    <option value="Building2">Building2 (Business / Enterprise)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Color Accent</label>
                  <select
                    value={newTrackColor}
                    onChange={(e) => setNewTrackColor(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="blue">Electric Blue</option>
                    <option value="purple">Royal Purple</option>
                    <option value="emerald">Emerald Green</option>
                    <option value="rose">Crimson Rose</option>
                    <option value="cyan">Neon Cyan</option>
                    <option value="amber">Warm Amber</option>
                    <option value="indigo">Deep Indigo</option>
                  </select>
                </div>

                <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">Curriculum Description & Milestone Focus</label>
                  <textarea
                    rows={2}
                    value={newTrackDescription}
                    onChange={(e) => setNewTrackDescription(e.target.value)}
                    placeholder="e.g. Diagnostic pathology, clinical patient cases, and intensive residency preparation."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
                <button
                  type="button"
                  onClick={() => setIsCreateTrackOpen(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={createTrackMutation.isPending || !newTrackName.trim()}
                  onClick={async () => {
                    if (!newTrackName.trim()) {
                      toast.error("Please enter a track name.")
                      return
                    }
                    try {
                      await createTrackMutation.mutateAsync({
                        name: newTrackName.trim(),
                        description: newTrackDescription.trim() || undefined,
                        icon_name: newTrackIcon,
                        color_token: newTrackColor,
                        institution_id: institution.id,
                      })
                      toast.success(`Custom track "${newTrackName}" created!`)
                      setNewTrackName("")
                      setNewTrackDescription("")
                      setIsCreateTrackOpen(false)
                    } catch (err: any) {
                      toast.error(err?.response?.data?.message || "Failed to create custom track")
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {createTrackMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Layers className="size-3" />}
                  <span>Save Track</span>
                </button>
              </div>
            </div>
          )}

          {/* List of Tracks */}
          {isLoadingTracks ? (
            <div className="flex items-center justify-center p-12">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : studioTracks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 p-8 text-center space-y-2">
              <Layers className="size-8 mx-auto text-muted-foreground/50" />
              <p className="text-xs font-bold text-foreground">No custom curriculum tracks configured yet</p>
              <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
                Create custom tracks to categorize your academy's courses and give your learners tailored learning paths.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {studioTracks.map((track) => {
                const isCustom = Boolean(track.institution_id)
                return (
                  <div
                    key={track.id}
                    className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs relative flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
                            <Layers className="size-3.5" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-foreground">{track.name}</h4>
                            <span className="text-[10px] text-muted-foreground font-mono">/{track.slug}</span>
                          </div>
                        </div>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase",
                            isCustom
                              ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
                              : "bg-secondary text-muted-foreground border border-border"
                          )}
                        >
                          {isCustom ? "Academy Track" : "Global Track"}
                        </span>
                      </div>

                      <p className="text-[11px] text-muted-foreground line-clamp-2 mt-2 leading-relaxed">
                        {track.description || "Certified syllabus and hands-on modules."}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-border/70 flex items-center justify-between text-xs">
                      <span className="text-[10px] text-muted-foreground">
                        Icon: <strong>{track.icon_name || "Layers"}</strong> • Accent: <strong>{track.color_token || "blue"}</strong>
                      </span>

                      {isCustom && isOwnerOrAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirm(`Delete custom track "${track.name}"?`)) {
                              await deleteTrackMutation.mutateAsync(track.id)
                              toast.success("Track deleted")
                            }
                          }}
                          className="text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                          title="Delete Custom Track"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. TAB 7: OPERATIONAL AUTOMATIONS (AI WORKFLOWS & FORENSIC AUDIT LOG)     */}
      {/* ========================================================================= */}
      {activeTab === "automations" && (
        <AutomationsView
          institutionId={institution.id}
          isOwnerOrAdmin={isOwnerOrAdmin}
        />
      )}

      {/* ========================================================================= */}
      {/* 5. TAB 8: BILLING & PLAN MANAGEMENT (QUOTAS & TIER UPGRADES)              */}
      {/* ========================================================================= */}
      {activeTab === "billing" && (
        <SubscriptionBillingView
          institutionId={institution.id}
          institutionName={institution.name}
        />
      )}

      {/* ========================================================================= */}
      {/* 6. MODALS                                                                 */}
      {/* ========================================================================= */}
      <LectureUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        courses={courses}
        onUploadComplete={handleLectureUpload}
      />

      <LiveControlRoomModal
        isOpen={isLiveModalOpen}
        onClose={() => setIsLiveModalOpen(false)}
        stream={selectedLiveStream}
      />

      <SetupAgentModal
        isOpen={isSetupAgentOpen}
        onClose={() => setIsSetupAgentOpen(false)}
        institutionId={institution.id}
        institutionName={institution.name}
      />

    </div>
  )
}
