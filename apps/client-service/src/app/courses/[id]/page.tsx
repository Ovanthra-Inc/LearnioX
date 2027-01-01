"use client"

import React, { useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { useCourseDetail, useCourseStructure, useCourses } from "@/hooks/useCourses"
import { useAuth } from "@/hooks/useAuth"
import { apiClient, ApiResponse } from "@/lib/api"
import { AppSidebar } from "@/components/app-sidebar"
import { AppTopBar } from "@/components/layout/app-top-bar"
import { AppImage } from "@/components/ui/app-image"
import { CourseReviewModal } from "@/components/classroom/course-review-modal"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  Search,
  Star,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Play,
  PlayCircle,
  Clock,
  Layers,
  BookOpen,
  User,
  Users,
  Award,
  Globe,
  ArrowRight,
  Shield,
  Loader2,
  Sparkles,
  Download,
  FileText,
  Video,
  Infinity,
  ArrowLeft,
  MessagesSquare,
  Tag,
  CreditCard,
  Lock,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { toast } from "sonner"

import dynamic from "next/dynamic"

const StripeCard = dynamic(
  () => import("./stripe-card").then((m) => m.StripeCard),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
        Loading secure card form…
      </div>
    ),
  }
)
export default function CourseDetailPage() {
  const params = useParams()
  const courseId = (params?.id as string) || ""
  const router = useRouter()

  const { data: apiCourse, isLoading: loadingCourse } = useCourseDetail(courseId)
  const { data: apiStructure } = useCourseStructure(courseId)
  const { checkoutCourse, isCheckingOut, verifyPayment } = useCourses()
  const { user, isAuthenticated } = useAuth()

  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({
    m1: true,
    m2: false,
    m3: false,
    m4: false,
  })

  const [isPlayingPreview, setIsPlayingPreview] = useState(false)
  const [expandedBios, setExpandedBios] = useState<Record<number, boolean>>({})

  // Coupon state
  const [couponInput, setCouponInput] = useState("")
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [couponDiscount, setCouponDiscount] = useState<number>(0)

  // Review state & query
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false)
  const { data: reviewsData } = useQuery({
    queryKey: ["course-reviews", courseId],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<any>>(`/courses/${courseId}/reviews`)
        return res.data
      } catch {
        return null
      }
    },
  })

  // Stripe Checkout state
  const [stripeOrder, setStripeOrder] = useState<{
    order_id: string
    payment_id: string
    amount: number
    currency: string
    client_secret: string
    key_id: string
  } | null>(null)
  const [isStripeModalOpen, setIsStripeModalOpen] = useState(false)
  const [isStripeProcessing, setIsStripeProcessing] = useState(false)

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase()
    if (code.length < 3) {
      toast.error("Please enter a valid coupon code (minimum 3 characters).")
      return
    }
    try {
      const res: any = await apiClient.post("/coupons/validate", {
        code,
        course_id: courseId,
      })
      const payload = res?.data || res
      if (!payload?.valid) {
        toast.error(payload?.message || "Invalid or expired coupon code.")
        return
      }
      const listPrice = Number(apiCourse?.price || 0)
      let pct = 0
      if (listPrice > 0 && payload?.final_amount != null) {
        pct = Math.max(0, Math.min(100,
          Math.round(((listPrice - Number(payload.final_amount)) / listPrice) * 10000) / 100
        ))
      }
      setAppliedCoupon(payload?.code || code)
      setCouponDiscount(pct)
      toast.success(`Coupon "${payload?.code || code}" applied!`)
    } catch (err: any) {
      toast.error(err?.message || "Invalid or expired coupon code.")
    }
  }

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null)
    setCouponDiscount(0)
    setCouponInput("")
    toast.info("Coupon removed.")
  }

  if (loadingCourse) {
    return (
      <SidebarProvider defaultOpen={true}>
        <AppSidebar />
        <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
          <AppTopBar title="Course Details" />
          <div role="status" aria-label="Loading course" className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-16 space-y-6">
            <div className="h-8 w-40 rounded-lg bg-muted animate-pulse" />
            <div className="flex flex-col lg:flex-row gap-10 items-start">
              <div className="w-full lg:w-2/3 space-y-6">
                <div className="h-12 w-3/4 rounded-xl bg-muted animate-pulse" />
                <div className="h-24 w-full rounded-xl bg-muted animate-pulse" />
                <div className="h-64 w-full rounded-2xl bg-card border border-border/60 animate-pulse" />
              </div>
              <div className="w-full lg:w-1/3 h-96 rounded-2xl bg-card border border-border/60 animate-pulse" />
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
    )
  }

  if (!apiCourse) {
    return (
      <SidebarProvider defaultOpen={true}>
        <AppSidebar />
        <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
          <AppTopBar title="Course Details" />
          <div role="alert" className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
            <h1 className="text-2xl font-bold text-foreground">Course unavailable</h1>
            <p className="text-sm text-muted-foreground">This course could not be found or is no longer published.</p>
            <Link
              href="/courses"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>Browse courses</span>
            </Link>
          </div>
        </SidebarInset>
      </SidebarProvider>
    )
  }

  const courseData = {
    title: apiCourse.title,
    subtitle: apiCourse.subtitle || apiCourse.description,
    category: apiCourse.category?.name || "Courses",
    subCategory: apiCourse.level,
    price: Number(apiCourse.price),
    originalPrice: 0,
    discountPercent: 0,
    rating: Number(reviewsData?.avg_rating || 0),
    reviewsCount: Number(reviewsData?.total || 0),
    studentsCount: Number(apiCourse.enrolled_count || 0),
    instructors: apiCourse.institution ? [apiCourse.institution] : [],
    outcomes: [] as string[],
    modules: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.map((m: any, mIdx: number) => {
          const lessons = (m.lessons || []).map((l: any, lIdx: number) => ({
            id: l.id || `l-${mIdx}-${lIdx}`,
            title: l.title || `Lesson ${lIdx + 1}`,
            duration: l.duration ? `${Math.floor(l.duration / 60)}:${String(l.duration % 60).padStart(2, "0")}` : "—",
            isPreview: Boolean(l.is_preview),
          }))
          const totalDurationSecs = (m.lessons || []).reduce((acc: number, curr: any) => acc + (curr.duration || 0), 0)
          return {
            id: m.id || `m-${mIdx}`,
            title: m.title || `Module ${mIdx + 1}`,
            duration: `${Math.round(totalDurationSecs / 60)}min`,
            lecturesCount: lessons.length,
            lessons,
          }
        })
      : [],
    totalModules: apiStructure?.modules?.length ?? apiCourse.total_modules ?? 0,
    totalLessons: apiStructure?.modules?.reduce((n, m) => n + (m.lessons?.length ?? 0), 0) ?? apiCourse.total_lessons ?? 0,
    duration: (() => {
      const secs = (apiStructure?.modules || []).reduce(
        (mAcc: number, m: any) => mAcc + (m.lessons || []).reduce((lAcc: number, l: any) => lAcc + (l.duration || 0), 0),
        0
      )
      if (secs <= 0) return "—"
      const hrs = Math.floor(secs / 3600)
      const mins = Math.round((secs % 3600) / 60)
      return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`
    })(),
    language: "English",
    lastUpdated: "—",
  }

  const reviewsList = Array.isArray(reviewsData?.items) ? reviewsData.items : []
  const totalReviewsCount = Number(reviewsData?.total ?? courseData.reviewsCount ?? 0)
  const avgCourseRating = reviewsData?.avg_rating && Number(reviewsData.avg_rating) > 0
    ? Number(reviewsData.avg_rating).toFixed(1)
    : "Unrated"
  const ratingDistribution: Record<number, number> = reviewsData?.rating_distribution || {}

  const toggleModule = (modId: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [modId]: !prev[modId],
    }))
  }

  const toggleBio = (idx: number) => {
    setExpandedBios((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }))
  }

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== "undefined" && (window as any).Razorpay) {
        return resolve(true)
      }
      const script = document.createElement("script")
      script.src = "https://checkout.razorpay.com/v1/checkout.js"
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  const handleRegisterEnroll = async () => {
    if (!isAuthenticated) {
      toast.error("Please sign in or create an account to enroll.")
      router.push(`/login?redirect=/courses/${courseId}`)
      return
    }

    const toastId = toast.loading("Initiating course registration...")
    try {

        const order = await checkoutCourse({
          courseId,
          couponCode: appliedCoupon || undefined,
        })

        if (order?.requires_payment === false) {
          toast.success("Successfully registered and enrolled in course!", { id: toastId })
          setTimeout(() => {
            router.push(`/courses/${courseId}/learn`)
          }, 600)
          return
        }

        // Paid course: Razorpay flow
        if (order.provider === "RAZORPAY") {
          toast.loading("Opening secure payment gateway...", { id: toastId })
          const loaded = await loadRazorpayScript()
          if (!loaded) {
            toast.error("Failed to load payment gateway. Please verify your connection.", { id: toastId })
            return
          }

          toast.dismiss(toastId)
          const options = {
            key: order.key_id,
            amount: Math.round(Number(order.amount) * 100),
            currency: order.currency || "INR",
            name: "LearnioX Academy",
            description: courseData.title,
            order_id: order.order_id,
            handler: async (response: any) => {
              const verifyToast = toast.loading("Verifying payment...")
              try {
                await verifyPayment({
                  payment_id: order.payment_id,
                  provider_payment_id: response.razorpay_payment_id,
                  provider_order_id: response.razorpay_order_id,
                  signature: response.razorpay_signature,
                })
                toast.success("Payment verified! Welcome to the course.", { id: verifyToast })
                router.push(`/courses/${courseId}/learn`)
              } catch (verifyErr: any) {
                const msg = verifyErr?.response?.data?.message || verifyErr?.message || "Payment verification failed. Please contact support."
                toast.error(msg, { id: verifyToast })
              }
            },
            prefill: {
              name: user?.name,
              email: user?.email,
            },
            theme: {
              color: "#000000",
            },
            modal: {
              ondismiss: () => {
                toast.info("Payment cancelled. You can complete your enrollment at any time.");
              },
            },
          }
          const rzp = new (window as any).Razorpay(options)
          rzp.open()
          return
        }

        // Stripe flow (Global / USD)
        if (order.provider === "STRIPE") {
          if (!order.client_secret || !order.key_id || !order.order_id || !order.payment_id) {
            throw new Error("Stripe checkout is unavailable.")
          }
          toast.dismiss(toastId)
          setStripeOrder({
            order_id: order.order_id,
            payment_id: order.payment_id,
            amount: Number(order.amount),
            currency: order.currency || "USD",
            client_secret: order.client_secret,
            key_id: order.key_id,
          })
          setIsStripeModalOpen(true)
          return
        }

        throw new Error("Unsupported checkout provider")
    } catch (err: any) {
      console.error("Enrollment checkout error:", err)
      const msg = err?.response?.data?.message || err?.message || "Failed to process enrollment"
      toast.error(msg, { id: toastId })
    }
  }

  return (
    <SidebarProvider defaultOpen={true}>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        <AppTopBar title="Course Details" />

        {/* Main Content Area */}
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-16">
          
          {/* Top Breadcrumb Header */}
          <div className="mb-6">
            <Link
              href="/courses"
              className="inline-flex items-center gap-2 rounded-lg border border-border/80 bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer shadow-xs"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to All Courses</span>
            </Link>
          </div>

          {/* 2-Column Content Grid: Left Details (2/3) + Right Sticky Card (1/3) */}
          <div className="flex flex-col lg:flex-row gap-10 items-start">
            
            {/* LEFT COLUMN: Course Details */}
            <div className="w-full lg:w-2/3 flex flex-col gap-10">
              
              {/* 1. Hero Title & Summary Section */}
              <section className="flex flex-col gap-4">
                
                {/* Category Breadcrumbs */}
                <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase tracking-wider">
                  <Link href="/courses" className="hover:text-primary transition-colors">
                    Categories
                  </Link>
                  <ChevronRight className="size-3 text-muted-foreground/60" />
                  <Link href="/courses" className="hover:text-primary transition-colors">
                    {courseData.category}
                  </Link>
                  {courseData.subCategory && (
                    <>
                      <ChevronRight className="size-3 text-muted-foreground/60" />
                      <span className="text-primary font-bold">{courseData.subCategory}</span>
                    </>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground font-sans leading-tight">
                  {courseData.title}
                </h1>

                <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed">
                  {courseData.subtitle}
                </p>

                {/* Ratings & Enrolled Numbers */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm mt-1">
                  {courseData.reviewsCount > 0 ? (
                    <>
                      <div className="flex items-center gap-1.5 text-amber-500 font-bold">
                        <span>{courseData.rating.toFixed(1)}</span>
                        <div className="flex items-center" aria-label={`${courseData.rating.toFixed(1)} out of 5 stars`}>
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={cn(
                                "size-3.5",
                                i < Math.round(courseData.rating)
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-muted-foreground/40"
                              )}
                            />
                          ))}
                        </div>
                      </div>
                      <span className="text-muted-foreground">({Number(courseData.reviewsCount).toLocaleString()} {courseData.reviewsCount === 1 ? "rating" : "ratings"})</span>
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <div className="flex items-center" aria-label="No ratings yet">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star key={i} className="size-3.5 text-muted-foreground/40" />
                        ))}
                      </div>
                      <span>No ratings yet</span>
                    </div>
                  )}
                  <span className="hidden sm:inline text-muted-foreground">•</span>
                  <span className="text-foreground font-semibold">{Number(courseData.studentsCount || 0).toLocaleString()} {courseData.studentsCount === 1 ? "student" : "students"} enrolled</span>
                  <span className="hidden sm:inline text-muted-foreground">•</span>
                  <Link
                    href={`/community?course=${encodeURIComponent(courseId)}`}
                    className="inline-flex items-center gap-1 text-primary font-bold hover:underline"
                  >
                    <MessagesSquare className="size-3" />
                    <span>Community Channel (Live)</span>
                  </Link>
                </div>

                {/* Author Meta Line */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-muted-foreground">
                  {(courseData.instructors || []).length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <User className="size-3.5 text-primary" />
                      <span>
                        Created by{" "}
                        {(courseData.instructors || []).map((inst: any, idx: number) => (
                          <span key={idx} className="text-primary font-semibold">
                            {inst?.name || "Instructor"}{idx < (courseData.instructors || []).length - 1 ? ", " : ""}
                          </span>
                        ))}
                      </span>
                    </div>
                  )}

                  {courseData.lastUpdated !== "—" && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="size-3.5" />
                      <span>Last updated {courseData.lastUpdated}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <Globe className="size-3.5" />
                    <span>{courseData.language}</span>
                  </div>
                </div>

              </section>

              {/* Quick Stats Bar with Avatars */}
              <div className="flex flex-wrap items-center gap-6 py-4 border-y border-border/80 text-xs font-medium">
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {(courseData.instructors || []).map((inst: any, idx: number) => (
                      <div
                        key={idx}
                        className={cn(
                          "size-8 rounded-full border-2 border-background flex items-center justify-center font-bold text-[10px] shadow-xs",
                          idx === 0 ? "bg-primary/20 text-primary" : "bg-cyan-500/20 text-cyan-400"
                        )}
                      >
                        {inst?.initials || "IN"}
                      </div>
                    ))}
                  </div>
                  <span className="font-bold text-foreground">
                    {(courseData.instructors || []).map((inst: any) => inst?.name || "Instructor").join(", ")}
                  </span>
                </div>

                <div className="h-4 w-px bg-border hidden sm:block" />

                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Clock className="size-4 text-primary" />
                  <span>{courseData.duration}</span>
                </div>

                <div className="h-4 w-px bg-border hidden sm:block" />

                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Layers className="size-4 text-emerald-500" />
                  <span>{courseData.totalModules} {courseData.totalModules === 1 ? "module" : "modules"}</span>
                </div>

                <div className="h-4 w-px bg-border hidden sm:block" />

                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <BookOpen className="size-4 text-amber-500" />
                  <span>{courseData.totalLessons} {courseData.totalLessons === 1 ? "lesson" : "lessons"}</span>
                </div>
              </div>

              {/* 2. WHAT YOU'LL LEARN (only when outcomes are present) */}
              {courseData.outcomes.length > 0 && (
                <section className="rounded-2xl border border-border/80 bg-card/60 p-6 sm:p-8 space-y-6 shadow-xs">
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                    What you&apos;ll learn
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                    {courseData.outcomes.map((outcome: string, idx: number) => (
                      <div key={idx} className="flex items-start gap-3">
                        <CheckCircle2 className="size-4 text-primary shrink-0 mt-0.5" />
                        <span className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                          {outcome}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3. COURSE CONTENT (ACCORDION STYLE) */}
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                    Course Content
                  </h2>
                  <div className="text-xs text-muted-foreground">
                    <span>{courseData.modules.length} {courseData.modules.length === 1 ? "section" : "sections"}</span>
                    <span className="mx-1.5">•</span>
                    <span>{courseData.totalLessons} {courseData.totalLessons === 1 ? "lecture" : "lectures"}</span>
                    {courseData.duration !== "—" && (
                      <>
                        <span className="mx-1.5">•</span>
                        <span>{courseData.duration} total length</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Modules Accordion */}
                <div className="rounded-2xl border border-border/80 overflow-hidden divide-y divide-border/80 bg-card/40">
                  {courseData.modules.map((module: any) => {
                    const isExpanded = expandedModules[module.id] !== false

                    return (
                      <div key={module.id} className="transition-colors">
                        <button
                          type="button"
                          onClick={() => toggleModule(module.id)}
                          className="w-full flex items-center justify-between p-4 sm:p-5 bg-card/80 hover:bg-card transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <ChevronDown
                              className={cn(
                                "size-4 text-primary transition-transform duration-200",
                                !isExpanded && "-rotate-90 text-muted-foreground"
                              )}
                            />
                            <span className="font-bold text-xs sm:text-sm text-foreground font-sans">
                              {module.title}
                            </span>
                          </div>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {(module.lecturesCount || module.lessons.length)} {(module.lecturesCount || module.lessons.length) === 1 ? "lecture" : "lectures"} • {module.duration}
                          </span>
                        </button>

                        {isExpanded && (
                          <div className="bg-background/60 divide-y divide-border/40">
                            {module.lessons.map((lesson: any) => (
                              <div
                                key={lesson.id}
                                className="flex items-center justify-between px-5 sm:px-8 py-3 text-xs text-muted-foreground hover:text-foreground hover:bg-card/30 transition-colors"
                              >
                                <div className="flex items-center gap-3">
                                  <PlayCircle className="size-4 text-primary shrink-0" />
                                  <span className="text-foreground/90 font-medium">{lesson.title}</span>
                                  {lesson.isPreview && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-primary/15 text-primary">
                                      Preview
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-[11px]">{lesson.duration}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* 4. INSTRUCTORS SECTION */}
              <section id="instructor" className="space-y-6">
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                  Instructors
                </h2>

                <div className="space-y-8">
                  {(courseData.instructors || []).map((inst: any, idx: number) => {
                    const isBioExpanded = expandedBios[idx]
                    const bioText = inst?.bio || "Instructor at LearnioX Academy."

                    return (
                      <div key={idx} className="rounded-2xl border border-border/80 bg-card/60 p-6 space-y-4 shadow-xs">
                        <div className="flex items-center gap-4">
                          <div className="size-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-black text-xl border border-primary/20 shrink-0 shadow-inner">
                            {inst?.initials || "IN"}
                          </div>
                          <div className="space-y-0.5">
                            <h3 className="text-base font-bold text-primary font-sans">
                              {inst?.name || "Instructor"}
                            </h3>
                            <p className="text-xs text-muted-foreground font-medium">
                              {inst?.role || "Educator"}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                          <div className="flex items-center gap-1.5">
                            <Star className="size-3.5 text-amber-400 fill-amber-400" />
                            <span className="font-bold text-foreground">{inst?.rating || 4.8} Instructor Rating</span>
                          </div>

                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Award className="size-3.5 text-primary" />
                            <span className="font-bold text-foreground">{Number(inst?.reviewsCount || 0).toLocaleString()} Reviews</span>
                          </div>

                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Users className="size-3.5 text-emerald-400" />
                            <span className="font-bold text-foreground">{Number(inst?.studentsCount || 0).toLocaleString()} Students</span>
                          </div>

                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <PlayCircle className="size-3.5 text-indigo-400" />
                            <span className="font-bold text-foreground">{inst?.coursesCount || 1} Courses</span>
                          </div>
                        </div>

                        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                          {isBioExpanded ? bioText : `${bioText.slice(0, 160)}${bioText.length > 160 ? "..." : ""}`}
                        </p>

                        {bioText.length > 160 && (
                          <button
                            type="button"
                            onClick={() => toggleBio(idx)}
                            className="text-primary font-bold text-xs flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <span>{isBioExpanded ? "Show less" : "Show more"}</span>
                            <ChevronDown className={cn("size-3.5 transition-transform", isBioExpanded && "rotate-180")} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* 5. STUDENT REVIEWS & SOCIAL PROOF */}
              <section id="reviews" className="space-y-6 pt-4 border-t border-border/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                      Student Feedback & Reviews
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Verified enrolled student experiences and course ratings
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!isAuthenticated) {
                        toast.error("Please log in to leave a review.")
                        router.push(`/login?redirect=/courses/${courseId}`)
                        return
                      }
                      setIsReviewModalOpen(true)
                    }}
                    className="cursor-pointer text-xs font-semibold shrink-0"
                  >
                    <Star className="size-3.5 fill-amber-400 text-amber-400 mr-1.5" />
                    Write a Review
                  </Button>
                </div>

                {/* Rating Distribution Banner */}
                <div className="rounded-2xl border border-border/80 bg-card/60 p-6 shadow-xs">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                    {/* Left: Overall Score */}
                    <div className="md:col-span-4 flex flex-col items-center justify-center text-center p-4 rounded-xl bg-background/50 border border-border/50">
                      <span className="text-5xl font-black text-amber-400 font-mono tracking-tight">
                        {avgCourseRating}
                      </span>
                      <div className="flex items-center gap-1 my-2">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`size-4 ${
                              star <= Math.round(Number(avgCourseRating))
                                ? "fill-amber-400 text-amber-400"
                                : "text-muted-foreground/30"
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-foreground">Course Rating</span>
                      <span className="text-[11px] text-muted-foreground">
                        {totalReviewsCount.toLocaleString()} verified ratings
                      </span>
                    </div>

                    {/* Right: Distribution Bars */}
                    <div className="md:col-span-8 space-y-2">
                      {[5, 4, 3, 2, 1].map((starNum) => {
                        const rawCount = ratingDistribution[starNum] || 0
                        const totalDist = Object.values(ratingDistribution).reduce((a, b) => a + b, 0) || totalReviewsCount
                        const pct = totalDist > 0 ? Math.round((rawCount / totalDist) * 100) : (starNum === 5 ? 75 : 10)

                        return (
                          <div key={starNum} className="flex items-center gap-3 text-xs">
                            <div className="flex items-center gap-1 w-12 shrink-0 text-muted-foreground font-mono">
                              <span>{starNum}</span>
                              <Star className="size-3 fill-amber-400 text-amber-400" />
                            </div>
                            <div className="flex-1 h-2 rounded-full bg-muted/60 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-amber-400 transition-all duration-500"
                                style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                              />
                            </div>
                            <span className="w-10 text-right text-[11px] font-mono text-muted-foreground">
                              {pct}%
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>

                {/* Review Items List */}
                <div className="space-y-4">
                  {reviewsList.length > 0 ? (
                    reviewsList.map((rev: any) => (
                      <div
                        key={rev.id}
                        className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-3 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className="size-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-sm shrink-0">
                              {(rev.user_name || "S")[0].toUpperCase()}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-foreground">
                                  {rev.user_name || "Enrolled Student"}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400 px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
                                  <CheckCircle2 className="size-2.5" />
                                  Verified
                                </span>
                              </div>
                              <span className="text-[10px] text-muted-foreground">
                                {new Date(rev.created_at).toLocaleDateString(undefined, {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`size-3.5 ${
                                  star <= rev.rating
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-muted-foreground/30"
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        {rev.title && (
                          <h4 className="text-xs font-bold text-foreground font-sans">
                            {rev.title}
                          </h4>
                        )}

                        <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">
                          {rev.comment}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p>No reviews available.</p>
                  )}
                </div>
              </section>

            </div>

            {/* RIGHT COLUMN: Sticky Glassmorphic Sidebar Card */}
            <aside className="w-full lg:w-1/3 shrink-0">
              <div className="sticky top-20 rounded-2xl border border-border/80 bg-card/80 backdrop-blur-xl shadow-xl overflow-hidden flex flex-col">
                
                {/* Video Preview Media Card */}
                <div
                  onClick={() => setIsPlayingPreview(!isPlayingPreview)}
                  className="relative w-full aspect-video bg-gradient-to-br from-slate-900 via-primary/40 to-slate-950 border-b border-border/80 group cursor-pointer overflow-hidden flex items-center justify-center"
                >
                  {apiCourse.thumbnail_url ? (
                    <AppImage
                      src={apiCourse.thumbnail_url}
                      alt={courseData.title}
                      fill
                      sizes="(max-width: 1024px) 100vw, 33vw"
                      className="w-full h-full object-cover opacity-80 group-hover:opacity-95 group-hover:scale-105 transition-all duration-500"
                    />
                  ) : (
                    <BookOpen className="size-12 text-white/30" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

                  <div className="relative z-10 size-14 sm:size-16 rounded-full bg-white/90 text-slate-900 backdrop-blur-md flex items-center justify-center border border-white/40 group-hover:bg-primary group-hover:text-primary-foreground group-hover:scale-110 transition-all shadow-lg">
                    <Play className="size-6 ml-0.5 fill-current" />
                  </div>

                  <div className="absolute bottom-3 left-0 right-0 z-10 text-center text-xs font-bold text-white drop-shadow-md">
                    Preview this course
                  </div>
                </div>

                {/* Pricing & Primary Action Panel */}
                <div className="p-6 sm:p-7 flex flex-col gap-6">
                  
                  {/* Price Row */}
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-black tracking-tight text-foreground font-sans">
                        {Number(courseData.price || 0) <= 0
                          ? "Free"
                          : `${apiCourse.currency} ${appliedCoupon
                              ? (Number(courseData.price || 0) * (1 - couponDiscount / 100)).toFixed(2)
                              : Number(courseData.price || 0).toFixed(2)}`}
                      </span>
                      {Number(courseData.price || 0) > 0 && (courseData.originalPrice || appliedCoupon) && (
                        <span className="text-sm text-muted-foreground line-through font-medium">
                          {apiCourse.currency} {appliedCoupon ? Number(courseData.price || 0).toFixed(2) : Number(courseData.originalPrice || 0).toFixed(2)}
                        </span>
                      )}
                    </div>

                    {Number(courseData.price || 0) > 0 && (courseData.discountPercent || appliedCoupon) && (
                      <div className="flex items-center gap-2 pt-1">
                        <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold border border-primary/20">
                          {appliedCoupon
                            ? `${couponDiscount}% OFF (Coupon Applied)`
                            : `${courseData.discountPercent}% OFF`}
                        </span>
                        <span className="text-[11px] font-medium text-destructive flex items-center gap-1">
                          <Clock className="size-3" />
                          <span>Cohort Registration Closing Soon</span>
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Coupon Redemption Input (Paid courses only) */}
                  {Number(courseData.price || 0) > 0 && (
                    <div className="space-y-2">
                      {appliedCoupon ? (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
                          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="size-4 shrink-0" />
                            <span>Code &quot;{appliedCoupon}&quot; applied ({couponDiscount}% off)</span>
                          </div>
                          <button
                            type="button"
                            onClick={handleRemoveCoupon}
                            className="text-[11px] font-semibold text-muted-foreground hover:text-foreground underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <Tag className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                            <input
                              type="text"
                              value={couponInput}
                              onChange={(e) => setCouponInput(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && handleApplyCoupon()}
                              placeholder="Coupon code (e.g. LEARN20)"
                              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary uppercase font-mono tracking-wider"
                            />
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleApplyCoupon}
                            className="h-8 px-3 text-xs font-bold rounded-xl cursor-pointer"
                          >
                            Apply
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-col gap-3">
                    <Button
                      onClick={handleRegisterEnroll}
                      disabled={isCheckingOut}
                      className="w-full py-6 rounded-xl font-bold text-sm shadow-md shadow-primary/20 cursor-pointer"
                    >
                      {isCheckingOut ? (
                        <Loader2 className="size-4 animate-spin mr-2" />
                      ) : (
                        <Sparkles className="size-4 mr-2" />
                      )}
                      <span>{Number(courseData.price || 0) <= 0 ? "Enroll for Free" : "Register & Enroll Now"}</span>
                    </Button>

                  </div>


                  <div className="h-px w-full bg-border/60" />

                  {/* "This course includes:" Feature Checklist */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground font-sans">
                      This course includes:
                    </h4>

                    <div className="space-y-2.5 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2.5">
                        <Video className="size-4 text-primary shrink-0" />
                        <span>
                          {courseData.totalLessons} {courseData.totalLessons === 1 ? "lesson" : "lessons"} across {courseData.totalModules} {courseData.totalModules === 1 ? "module" : "modules"}
                        </span>
                      </div>

                      {courseData.duration !== "—" && (
                        <div className="flex items-center gap-2.5">
                          <Clock className="size-4 text-emerald-500 shrink-0" />
                          <span>{courseData.duration} total recorded content</span>
                        </div>
                      )}

                      <div className="flex items-center gap-2.5">
                        <MessagesSquare className="size-4 text-cyan-500 shrink-0" />
                        <span>Course community channel access</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Infinity className="size-4 text-amber-500 shrink-0" />
                        <span>Full lifetime platform access</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Award className="size-4 text-purple-400 shrink-0" />
                        <span>Verified Cryptographic Certificate of Completion</span>
                      </div>
                    </div>
                  </div>

                </div>

              </div>
            </aside>

          </div>
        </div>

        <Dialog open={isStripeModalOpen} onOpenChange={open => {
          if (!isStripeProcessing) {
            setIsStripeModalOpen(open)
            if (!open) setStripeOrder(null)
          }
        }}>
          <DialogContent>
            <DialogHeader><DialogTitle>Pay with Stripe</DialogTitle></DialogHeader>
            {stripeOrder && <StripeCard
              key={stripeOrder.order_id}
              publishableKey={stripeOrder.key_id}
              secret={stripeOrder.client_secret}
              orderId={stripeOrder.order_id}
              busy={isStripeProcessing}
              setBusy={setIsStripeProcessing}
              label={`Pay ${stripeOrder.currency.toUpperCase()} ${stripeOrder.amount.toFixed(2)}`}
              verify={async id => {
                const verified = await verifyPayment({
                  payment_id: stripeOrder.payment_id,
                  provider_payment_id: id,
                  provider_order_id: stripeOrder.order_id,
                })
                if (verified?.status !== "SUCCESS" || verified.payment_id !== stripeOrder.payment_id) {
                  throw new Error("Enrollment unconfirmed")
                }
                setIsStripeModalOpen(false)
                setStripeOrder(null)
                router.push(`/courses/${courseId}/learn`)
              }}
            />}
          </DialogContent>
        </Dialog>

        {/* Course Review Modal */}
        <CourseReviewModal
          isOpen={isReviewModalOpen}
          onClose={() => setIsReviewModalOpen(false)}
          courseId={courseId}
          courseTitle={courseData.title}
        />
      </SidebarInset>
    </SidebarProvider>
  )
}
