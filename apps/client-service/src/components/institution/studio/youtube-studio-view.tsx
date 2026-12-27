"use client"

import React, { useState, useEffect } from "react"
import dynamic from "next/dynamic"
import {
  Plus,
  Upload,
  Radio,
  Video,
  BookOpen,
  Sparkles,
  ChevronDown,
  Layers,
  Tag,
  Crown,
  CreditCard,
  Zap,
  DollarSign,
  TrendingUp,
  Users,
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
const LectureUploadModal = dynamic(
  () => import("@/components/institution/studio/lecture-upload-modal").then((m) => m.LectureUploadModal),
  { ssr: false }
)
const LiveControlRoomModal = dynamic(
  () => import("@/components/institution/studio/live-control-room-modal").then((m) => m.LiveControlRoomModal),
  { ssr: false }
)
const CourseCreateStepper = dynamic(
  () => import("@/components/institution/studio/course-create-stepper").then((m) => m.CourseCreateStepper),
  { ssr: false }
)
const SetupAgentModal = dynamic(
  () => import("@/components/institution/studio/setup-agent-modal").then((m) => m.SetupAgentModal),
  { ssr: false }
)
const AutomationsView = dynamic(
  () => import("@/components/institution/studio/automations-view").then((m) => m.AutomationsView),
  { ssr: false }
)
const SubscriptionBillingView = dynamic(
  () => import("@/components/institution/studio/subscription-billing-view").then((m) => m.SubscriptionBillingView),
  { ssr: false }
)
const LessonMaterialEditor = dynamic(
  () => import("@/components/institution/studio/lesson-material-editor").then((m) => m.LessonMaterialEditor),
  { ssr: false }
)
import {
  LecturesTab,
  ColumnSettings,
  DEFAULT_COLUMNS,
} from "@/components/institution/studio/tabs/LecturesTab"
import { LiveStreamsTab } from "@/components/institution/studio/tabs/LiveStreamsTab"
import { CoursesTab } from "@/components/institution/studio/tabs/CoursesTab"
import { PromotionsTab } from "@/components/institution/studio/tabs/PromotionsTab"
import { MembershipsTab } from "@/components/institution/studio/tabs/MembershipsTab"
import { TracksTab } from "@/components/institution/studio/tabs/TracksTab"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { apiClient } from "@/lib/api"

interface YouTubeStudioViewProps {
  institution: {
    id: string
    name: string
    slug: string
    role?: string
  }
  courses: { id: string; title: string; level?: string; status?: string; total_lessons?: number | null; enrolled_count?: number | null }[]
  onCoursesChanged?: () => void
  initialOpenSetupAgent?: boolean
  initialStudioTab?: "lectures" | "live" | "courses" | "tracks" | "promotions" | "memberships" | "automations" | "billing"
  initialPlanCode?: string
}

export function YouTubeStudioView({
  institution,
  courses,
  onCoursesChanged,
  initialOpenSetupAgent = false,
  initialStudioTab,
  initialPlanCode,
}: YouTubeStudioViewProps) {
  const [activeTab, setActiveTab] = useState<
    "lectures" | "live" | "courses" | "tracks" | "promotions" | "memberships" | "automations" | "billing"
  >(initialStudioTab || "lectures")
  const [isCreatingCourse, setIsCreatingCourse] = useState(false)
  const [courseToAddLesson, setCourseToAddLesson] = useState<string | undefined>()
  const [materialCourseId, setMaterialCourseId] = useState<string | null>(null)
  const [publishingCourseId, setPublishingCourseId] = useState<string | null>(null)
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

  const isOwnerOrAdmin = ["OWNER", "ADMIN"].includes((institution.role || "VIEWER").toUpperCase())

  // Real API hooks
  const { lectures: apiLectures, isLoading: isLoadingLectures } = useStudioLectures(institution.id)
  const { data: liveStreams = [] } = useStudioLiveStreams(institution.id)
  const { data: analytics } = useInstitutionAnalytics(institution.id)
  const deleteLessonMutation = useDeleteLesson()

  // Coupon & Membership API Hooks
  const { data: coupons = [], isLoading: isLoadingCoupons } = useStudioCoupons(institution.id)
  const createCouponMutation = useCreateCoupon(institution.id)
  const deleteCouponMutation = useDeleteCoupon(institution.id)

  const { data: membershipPlans = [], isLoading: isLoadingPlans } = useStudioMembershipPlans(institution.id)
  const createPlanMutation = useCreateMembershipPlan(institution.id)
  const deletePlanMutation = useDeleteMembershipPlan(institution.id)

  // Tracks API Hooks
  const { data: studioTracks = [], isLoading: isLoadingTracks } = useStudioTracks(institution.id)
  const createTrackMutation = useCreateStudioTrack(institution.id)
  const deleteTrackMutation = useDeleteStudioTrack(institution.id)

  // Merge optimistic local uploads with server data (local ones shown first)
  const lectures = [
    ...localLectures,
    ...apiLectures.filter((api) => !localLectures.some((local) => local.id === api.id)),
  ]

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
    onCoursesChanged?.()
  }

  const handlePublishCourse = async (courseId: string) => {
    setPublishingCourseId(courseId)
    try {
      await apiClient.patch(`/courses/${courseId}/publish`)
      toast.success("Course published successfully.")
      onCoursesChanged?.()
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || "Course could not be published."
      toast.error(message)
    } finally {
      setPublishingCourseId(null)
    }
  }

  const handleDeleteLecture = async (id: string) => {
    try {
      await deleteLessonMutation.mutateAsync(id)
      setLocalLectures((prev) => prev.filter((l) => l.id !== id))
      toast.success("Lecture deleted from studio.")
    } catch {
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
          onComplete={() => {
            setIsCreatingCourse(false)
            onCoursesChanged?.()
          }}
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
                  onClick={() => setActiveTab("tracks")}
                  className="gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-popover-foreground transition-colors font-medium"
                >
                  <div className="flex size-6 items-center justify-center rounded-md bg-cyan-500/10 text-cyan-400">
                    <Layers className="size-3.5" />
                  </div>
                  <span>New Academy Specialization Track</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="my-1 bg-border/60" />

                {/* Action 5: AI Setup Agent */}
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
      {/* 2. REAL-TIME ANALYTICS BANNER                                             */}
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
              sub: "Creator payouts are not available yet",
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
      {/* 3. STUDIO NAVIGATION TABS                                                 */}
      {/* ========================================================================= */}
      <div className="border-b border-border flex space-x-6 text-xs font-bold overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab("lectures")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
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
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "live"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Radio className="size-4 text-rose-500" />
          <span>Live Streams & Webinars</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {liveStreams.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("courses")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "courses"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <BookOpen className="size-4" />
          <span>Curriculum Tracks</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {courses.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("tracks")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "tracks"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Layers className="size-4 text-cyan-400" />
          <span>Taxonomy Tracks</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {studioTracks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("promotions")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "promotions"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Tag className="size-4 text-amber-500" />
          <span>Promotions & Coupons</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {coupons.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("memberships")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "memberships"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Crown className="size-4 text-purple-400" />
          <span>Memberships & Tiers</span>
          <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
            {membershipPlans.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("automations")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "automations"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Zap className="size-4 text-amber-400" />
          <span>Automations Engine</span>
          <span className="rounded-full bg-amber-500/10 text-amber-400 px-1.5 py-0.2 text-[9px] font-bold border border-amber-500/20">
            AUTO
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("billing")}
          className={cn(
            "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap",
            activeTab === "billing"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <CreditCard className="size-4 text-emerald-400" />
          <span>Billing & Plan</span>
          <span className="rounded-full bg-emerald-500/10 text-emerald-400 px-1.5 py-0.2 text-[9px] font-bold border border-emerald-500/20">
            PRO
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 4. MODULAR TAB RENDERING                                                  */}
      {/* ========================================================================= */}
      {activeTab === "lectures" && (
        <LecturesTab
          institutionId={institution.id}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          visibilityFilter={visibilityFilter}
          setVisibilityFilter={setVisibilityFilter}
          visibleColumns={visibleColumns}
          toggleColumn={toggleColumn}
          showColumnMenu={showColumnMenu}
          setShowColumnMenu={setShowColumnMenu}
          filteredLectures={filteredLectures}
          isLoadingLectures={isLoadingLectures}
          onOpenUploadModal={() => setIsUploadModalOpen(true)}
          onOpenSetupAgent={() => setIsSetupAgentOpen(true)}
          onDeleteLecture={handleDeleteLecture}
        />
      )}

      {activeTab === "live" && (
        <LiveStreamsTab
          isOwnerOrAdmin={isOwnerOrAdmin}
          liveStreams={liveStreams}
          onManageStream={(st) => {
            setSelectedLiveStream(st)
            setIsLiveModalOpen(true)
          }}
          onEnterControlRoom={() => {
            setSelectedLiveStream(liveStreams[0])
            setIsLiveModalOpen(true)
          }}
        />
      )}

      {activeTab === "courses" && (
        <CoursesTab
          courses={courses}
          onCreateCourse={() => setIsCreatingCourse(true)}
          onAddLesson={(courseId) => {
            setCourseToAddLesson(courseId)
            setIsUploadModalOpen(true)
          }}
          onPublishCourse={handlePublishCourse}
          onEditMaterials={setMaterialCourseId}
          publishingCourseId={publishingCourseId}
        />
      )}

      {activeTab === "promotions" && (
        <PromotionsTab
          institutionId={institution.id}
          isOwnerOrAdmin={isOwnerOrAdmin}
          coupons={coupons}
          isLoadingCoupons={isLoadingCoupons}
          createCouponMutation={createCouponMutation}
          deleteCouponMutation={deleteCouponMutation}
        />
      )}

      {activeTab === "memberships" && (
        <MembershipsTab
          institutionId={institution.id}
          isOwnerOrAdmin={isOwnerOrAdmin}
          membershipPlans={membershipPlans}
          isLoadingPlans={isLoadingPlans}
          createPlanMutation={createPlanMutation}
          deletePlanMutation={deletePlanMutation}
        />
      )}

      {activeTab === "tracks" && (
        <TracksTab
          institution={institution}
          isOwnerOrAdmin={isOwnerOrAdmin}
          studioTracks={studioTracks}
          isLoadingTracks={isLoadingTracks}
          createTrackMutation={createTrackMutation}
          deleteTrackMutation={deleteTrackMutation}
        />
      )}

      {activeTab === "automations" && (
        <AutomationsView
          institutionId={institution.id}
          isOwnerOrAdmin={isOwnerOrAdmin}
        />
      )}

      {activeTab === "billing" && (
        <SubscriptionBillingView
          institutionId={institution.id}
          institutionName={institution.name}
          initialPlanCode={initialPlanCode}
        />
      )}

      {/* ========================================================================= */}
      {/* 5. MODALS                                                                 */}
      {/* ========================================================================= */}
      <LectureUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => {
          setIsUploadModalOpen(false)
          setCourseToAddLesson(undefined)
        }}
        courses={courses}
        initialCourseId={courseToAddLesson}
        onUploadComplete={handleLectureUpload}
      />
      {materialCourseId && <LessonMaterialEditor courseId={materialCourseId} onClose={() => setMaterialCourseId(null)} />}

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
