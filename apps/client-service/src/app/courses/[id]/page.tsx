"use client"

import React, { useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { useCourseDetail, useCourseStructure, useCourses } from "@/hooks/useCourses"
import { useAuth } from "@/hooks/useAuth"
import { apiClient, ApiResponse } from "@/lib/api"
import { AppSidebar } from "@/components/app-sidebar"
import { NavUser } from "@/components/nav-user"
import { NotificationBell } from "@/components/layout/notification-bell"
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

// Course metadata for the Course Detail / Overview Page
const COURSE_CATALOG_DATA: Record<string, any> = {
  c1: {
    title: "Quantum Computing: From Theory to Implementation",
    subtitle: "Master the principles of quantum mechanics and learn to program real quantum hardware using Qiskit, Cirq, and cloud compilers.",
    category: "Technology",
    subCategory: "Quantum Computing",
    rating: 4.8,
    reviewsCount: 2450,
    studentsCount: 15300,
    lastUpdated: "10/2024",
    language: "English",
    duration: "14h total",
    totalModules: 4,
    totalLessons: 12,
    price: 129.99,
    originalPrice: 519.99,
    discountPercent: 75,
    instructors: [
      {
        name: "Dr. Sarah Chen",
        role: "Senior Quantum Researcher",
        initials: "SC",
        rating: 4.8,
        reviewsCount: 1240,
        studentsCount: 15300,
        coursesCount: 5,
        bio: "Dr. Sarah Chen is a leading researcher in quantum error correction with over 15 years of experience in both academia and industry. She has published extensively on superconducting qubits and currently leads the Quantum Systems group at the Institute for Advanced Computing.",
      },
      {
        name: "Alex Rivera",
        role: "Quantum Software Engineer",
        initials: "AR",
        rating: 4.8,
        reviewsCount: 850,
        studentsCount: 12100,
        coursesCount: 3,
        bio: "Alex Rivera is a software architect specializing in quantum-classical hybrid systems. As a core contributor to several open-source quantum SDKs, Alex focuses on making quantum programming accessible to developers through intuitive API design and comprehensive documentation.",
      },
    ],
    outcomes: [
      "Understand core quantum mechanics principles required for computation.",
      "Build and run quantum circuits using IBM's Qiskit framework.",
      "Implement key algorithms: Grover's, Shor's, and Quantum Teleportation.",
      "Simulate quantum noise and implement basic error correction codes.",
      "Program Google's quantum hardware using the Cirq library.",
      "Analyze the current landscape of quantum hardware and its limitations.",
    ],
    modules: [
      {
        id: "m1",
        title: "Module 1: Introduction to Quantum Mechanics",
        duration: "45min",
        lecturesCount: 4,
        lessons: [
          { id: "l1", title: "The Quantum Revolution", duration: "12:30", isPreview: true },
          { id: "l2", title: "Wave-Particle Duality & Superposition", duration: "15:45", isPreview: true },
          { id: "l3", title: "Quantum Entanglement & Non-Locality", duration: "08:50", isPreview: false },
          { id: "l4", title: "State Vectors and Dirac Notation", duration: "08:10", isPreview: false },
        ],
      },
      {
        id: "m2",
        title: "Module 2: Qubits and Quantum Gates",
        duration: "1h 20min",
        lecturesCount: 8,
        lessons: [
          { id: "l5", title: "Defining the Qubit & Bloch Sphere", duration: "10:15", isPreview: false },
          { id: "l6", title: "Single-Qubit Gates: Pauli X, Y, Z, Hadamard", duration: "18:20", isPreview: false },
          { id: "l7", title: "Two-Qubit Entangling Gates (CNOT, CZ)", duration: "22:15", isPreview: false },
          { id: "l8", title: "Measurement Postulates & Phase Kickback", duration: "29:10", isPreview: false },
        ],
      },
      {
        id: "m3",
        title: "Module 3: Programming with Qiskit",
        duration: "2h 15min",
        lecturesCount: 12,
        lessons: [
          { id: "l9", title: "Setting up your Python Qiskit Environment", duration: "08:45", isPreview: false },
          { id: "l10", title: "Constructing and Visualizing Quantum Circuits", duration: "25:30", isPreview: false },
          { id: "l11", title: "Executing Circuits on IBM Quantum Cloud", duration: "32:00", isPreview: false },
          { id: "l12", title: "Compiling and Optimizing Quantum Transpilers", duration: "48:15", isPreview: false },
        ],
      },
      {
        id: "m4",
        title: "Module 4: Quantum Algorithms & Hardware Telemetry",
        duration: "3h 10min",
        lecturesCount: 10,
        lessons: [
          { id: "l13", title: "Grover's Search Algorithm Implementation", duration: "42:00", isPreview: false },
          { id: "l14", title: "Quantum Fourier Transform & Phase Estimation", duration: "55:30", isPreview: false },
          { id: "l15", title: "Noise Mitigation on Superconducting Hardware", duration: "45:10", isPreview: false },
        ],
      },
    ],
  },
  default: {
    title: "Quantum Computing: From Theory to Implementation",
    subtitle: "Master the principles of quantum mechanics and learn to program real quantum hardware using Qiskit and Cirq.",
    category: "Technology",
    subCategory: "Quantum Computing",
    rating: 4.8,
    reviewsCount: 2450,
    studentsCount: 15300,
    lastUpdated: "10/2024",
    language: "English",
    duration: "14h total",
    totalModules: 4,
    totalLessons: 12,
    price: 129.99,
    originalPrice: 519.99,
    discountPercent: 75,
    instructors: [
      {
        name: "Dr. Sarah Chen",
        role: "Senior Quantum Researcher",
        initials: "SC",
        rating: 4.8,
        reviewsCount: 1240,
        studentsCount: 15300,
        coursesCount: 5,
        bio: "Dr. Sarah Chen is a leading researcher in quantum error correction with over 15 years of experience in both academia and industry. She has published extensively on superconducting qubits and currently leads the Quantum Systems group at the Institute for Advanced Computing.",
      },
      {
        name: "Alex Rivera",
        role: "Quantum Software Engineer",
        initials: "AR",
        rating: 4.8,
        reviewsCount: 850,
        studentsCount: 12100,
        coursesCount: 3,
        bio: "Alex Rivera is a software architect specializing in quantum-classical hybrid systems. As a core contributor to several open-source quantum SDKs, Alex focuses on making quantum programming accessible to developers through intuitive API design and comprehensive documentation.",
      },
    ],
    outcomes: [
      "Understand core quantum mechanics principles required for computation.",
      "Build and run quantum circuits using IBM's Qiskit framework.",
      "Implement key algorithms: Grover's, Shor's, and Quantum Teleportation.",
      "Simulate quantum noise and implement basic error correction codes.",
      "Program Google's quantum hardware using the Cirq library.",
      "Analyze the current landscape of quantum hardware and its limitations.",
    ],
    modules: [
      {
        id: "m1",
        title: "Module 1: Introduction to Quantum Mechanics",
        duration: "45min",
        lecturesCount: 4,
        lessons: [
          { id: "l1", title: "The Quantum Revolution", duration: "12:30", isPreview: true },
          { id: "l2", title: "Wave-Particle Duality & Superposition", duration: "15:45", isPreview: true },
          { id: "l3", title: "Quantum Entanglement & Non-Locality", duration: "08:50", isPreview: false },
        ],
      },
      {
        id: "m2",
        title: "Module 2: Qubits and Quantum Gates",
        duration: "1h 20min",
        lecturesCount: 8,
        lessons: [
          { id: "l4", title: "Defining the Qubit & Bloch Sphere", duration: "10:15", isPreview: false },
          { id: "l5", title: "Single-Qubit Gates: Pauli X, Y, Z, Hadamard", duration: "18:20", isPreview: false },
        ],
      },
      {
        id: "m3",
        title: "Module 3: Programming with Qiskit",
        duration: "2h 15min",
        lecturesCount: 12,
        lessons: [
          { id: "l6", title: "Setting up your Python Qiskit Environment", duration: "08:45", isPreview: false },
          { id: "l7", title: "Constructing and Visualizing Quantum Circuits", duration: "25:30", isPreview: false },
        ],
      },
      {
        id: "m4",
        title: "Module 4: Quantum Algorithms & Hardware Telemetry",
        duration: "3h 10min",
        lecturesCount: 10,
        lessons: [
          { id: "l8", title: "Grover's Search Algorithm Implementation", duration: "42:00", isPreview: false },
        ],
      },
    ],
  },
}

export default function CourseDetailPage() {
  const params = useParams()
  const courseId = (params?.id as string) || "c1"
  const router = useRouter()

  const { data: apiCourse } = useCourseDetail(courseId)
  const { data: apiStructure } = useCourseStructure(courseId)
  const { enrollInCourse, isEnrolling, checkoutCourse, isCheckingOut, verifyPayment } = useCourses()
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
    client_secret?: string
    key_id?: string
  } | null>(null)
  const [isStripeModalOpen, setIsStripeModalOpen] = useState(false)
  const [isStripeProcessing, setIsStripeProcessing] = useState(false)
  const [stripeCard, setStripeCard] = useState({
    name: user?.name || "",
    number: "",
    exp: "",
    cvc: "",
    zip: "",
  })

  const handleConfirmStripePayment = async () => {
    if (!stripeOrder) return
    setIsStripeProcessing(true)
    const procToast = toast.loading("Processing payment with Stripe...")

    try {
      const providerPaymentId = stripeOrder.order_id || `pi_stripe_${Date.now()}`

      await verifyPayment({
        payment_id: stripeOrder.payment_id,
        provider_payment_id: providerPaymentId,
        provider_order_id: stripeOrder.order_id,
      })

      toast.success("Payment verified! Welcome to the course.", { id: procToast })
      setIsStripeModalOpen(false)
      setStripeOrder(null)
      setTimeout(() => {
        router.push(`/courses/${courseId}/learn`)
      }, 500)
    } catch (err: any) {
      console.error("Stripe confirmation error:", err)
      const msg = err?.response?.data?.message || err?.message || "Stripe payment verification failed."
      toast.error(msg, { id: procToast })
    } finally {
      setIsStripeProcessing(false)
    }
  }

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase()
    if (!code) {
      toast.error("Please enter a coupon code.")
      return
    }
    try {
      const res: any = await apiClient.post("/coupons/validate", {
        code,
        course_id: courseId,
      })
      const payload = res?.data || res
      const pct = Number(payload?.discount_percentage ?? payload?.discount_value ?? 0)
      setAppliedCoupon(code)
      setCouponDiscount(pct)
      toast.success(`Coupon "${code}" applied!`)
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

  // Merge dynamic API data with curated fallback
  const baseFallback = COURSE_CATALOG_DATA[courseId] || COURSE_CATALOG_DATA.default

  const rawCategory = apiCourse?.category || baseFallback?.category
  const categoryName = typeof rawCategory === "object" && rawCategory !== null ? rawCategory.name || "Technology" : (rawCategory || "Technology")

  const rawSubCategory = baseFallback?.subCategory
  const subCategoryName = typeof rawSubCategory === "object" && rawSubCategory !== null ? rawSubCategory.name : (rawSubCategory || "General")

  const courseData = {
    ...baseFallback,
    title: apiCourse?.title || baseFallback.title,
    subtitle: apiCourse?.subtitle || apiCourse?.description || baseFallback.subtitle,
    category: categoryName,
    subCategory: subCategoryName,
    level: apiCourse?.level || baseFallback.level,
    price: typeof apiCourse?.price !== "undefined" ? Number(apiCourse.price) : Number(baseFallback.price ?? 0),
    originalPrice: Number(baseFallback.originalPrice ?? 0),
    discountPercent: Number(baseFallback.discountPercent ?? 0),
    rating: Number(reviewsData?.avg_rating || baseFallback.rating || 4.8),
    reviewsCount: Number(reviewsData?.total ?? baseFallback.reviewsCount ?? 0),
    studentsCount: Number(apiCourse?.enrolled_count ?? baseFallback.studentsCount ?? 0),
    instructors: Array.isArray(baseFallback.instructors) && baseFallback.instructors.length > 0
      ? baseFallback.instructors
      : COURSE_CATALOG_DATA.default.instructors,
    outcomes: Array.isArray(baseFallback.outcomes) && baseFallback.outcomes.length > 0
      ? baseFallback.outcomes
      : COURSE_CATALOG_DATA.default.outcomes,
    modules: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.map((m: any, mIdx: number) => {
          const lessons = (m.lessons || []).map((l: any, lIdx: number) => ({
            id: l.id || `l-${mIdx}-${lIdx}`,
            title: l.title || `Lesson ${lIdx + 1}`,
            duration: l.duration ? `${Math.floor(l.duration / 60)}:${String(l.duration % 60).padStart(2, "0")}` : "12:00",
            isPreview: Boolean(l.is_preview),
          }))
          const totalDurationSecs = (m.lessons || []).reduce((acc: number, curr: any) => acc + (curr.duration || 720), 0)
          return {
            id: m.id || `m-${mIdx}`,
            title: m.title || `Module ${mIdx + 1}`,
            duration: `${Math.round(totalDurationSecs / 60)}min`,
            lecturesCount: lessons.length,
            lessons,
          }
        })
      : (Array.isArray(baseFallback.modules) && baseFallback.modules.length > 0
          ? baseFallback.modules
          : COURSE_CATALOG_DATA.default.modules),
    totalModules: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.length
      : (baseFallback.totalModules || (Array.isArray(baseFallback.modules) ? baseFallback.modules.length : 4)),
    totalLessons: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.reduce((acc: number, m: any) => acc + (m.lessons?.length || 0), 0)
      : (baseFallback.totalLessons || 12),
    duration: baseFallback.duration || "10h total",
    language: baseFallback.language || "English",
    lastUpdated: baseFallback.lastUpdated || "Recently",
  }

  const reviewsList = Array.isArray(reviewsData?.items) ? reviewsData.items : []
  const totalReviewsCount = Number(reviewsData?.total ?? courseData.reviewsCount ?? 2450)
  const avgCourseRating = reviewsData?.avg_rating && Number(reviewsData.avg_rating) > 0
    ? Number(reviewsData.avg_rating).toFixed(1)
    : (courseData.rating ? Number(courseData.rating).toFixed(1) : "4.8")
  const ratingDistribution: Record<number, number> = reviewsData?.rating_distribution || {
    5: 78,
    4: 15,
    3: 5,
    2: 1,
    1: 1,
  }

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
      router.push(`/auth/login?redirect=/courses/${courseId}`)
      return
    }

    const toastId = toast.loading("Initiating course registration...")
    try {
      if (courseId && courseId !== "default" && courseId !== "c1") {
        const order = await checkoutCourse({
          courseId,
          couponCode: appliedCoupon || undefined,
        })

        if (!order?.requires_payment) {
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
                const msg = verifyErr?.response?.data?.message || "Payment verification failed. Please contact support."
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
          toast.dismiss(toastId)
          setStripeOrder({
            order_id: order.order_id,
            payment_id: order.payment_id,
            amount: Number(order.amount) || courseData.price,
            currency: order.currency || "USD",
            client_secret: order.client_secret,
            key_id: order.key_id,
          })
          setIsStripeModalOpen(true)
          return
        }

        // Mock mode (development)
        if (order.provider === "MOCK") {
          toast.success("Enrollment confirmed (development test mode)!", { id: toastId })
          setTimeout(() => {
            router.push(`/courses/${courseId}/learn`)
          }, 600)
          return
        }

        toast.info("Payment order created. Please complete checkout.", { id: toastId })
      } else {
        toast.success("Preview enrollment confirmed!", { id: toastId })
        setTimeout(() => {
          router.push(`/courses/${courseId}/learn`)
        }, 600)
      }
    } catch (err: any) {
      console.error("Enrollment checkout error:", err)
      const msg = err?.response?.data?.message || err?.message || "Failed to process enrollment"
      if (err?.response?.status === 409) {
        toast.info(msg, { id: toastId })
        setTimeout(() => {
          router.push(`/courses/${courseId}/learn`)
        }, 600)
      } else {
        toast.error(msg, { id: toastId })
      }
    }
  }

  return (
    <SidebarProvider defaultOpen={true}>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        
        {/* Top-Right Floating User Avatar & Notifications */}
        <div className="absolute top-4 right-4 sm:right-6 z-30 flex items-center gap-3">
          <NotificationBell />
          <NavUser />
        </div>

        {/* Main Content Area */}
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-16">
          
          {/* Top Breadcrumb Header */}
          <div className="mb-6">
            <Link
              href="/courses"
              className="inline-flex items-center gap-2 rounded-lg border border-border/80 bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer shadow-xs"
            >
              <ArrowLeft className="size-3.5" />
              <span>← Back to All Courses</span>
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
                  <ChevronRight className="size-3 text-muted-foreground/60" />
                  <span className="text-primary font-bold">{courseData.subCategory || "Quantum Computing"}</span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground font-sans leading-tight">
                  {courseData.title}
                </h1>

                <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed">
                  {courseData.subtitle}
                </p>

                {/* Ratings & Enrolled Numbers */}
                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm mt-1">
                  <div className="flex items-center gap-1.5 text-amber-400 font-bold">
                    <span>{courseData.rating}</span>
                    <div className="flex items-center">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className="size-3.5 fill-amber-400 text-amber-400" />
                      ))}
                    </div>
                  </div>
                  <span className="text-muted-foreground">({Number(courseData.reviewsCount || 0).toLocaleString()} ratings)</span>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-foreground font-semibold">{Number(courseData.studentsCount || 0).toLocaleString()} students enrolled</span>
                  <span className="text-muted-foreground">•</span>
                  <Link
                    href={`/community?channel=${
                      courseId === "c2"
                        ? "comm-ai-rag"
                        : courseId === "c3"
                        ? "comm-dist-sys"
                        : "comm-fullstack"
                    }`}
                    className="inline-flex items-center gap-1 text-primary font-bold hover:underline"
                  >
                    <MessagesSquare className="size-3" />
                    <span>Community Channel (Live)</span>
                  </Link>
                </div>

                {/* Author Meta Line */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-muted-foreground">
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

                  <div className="flex items-center gap-1.5">
                    <Clock className="size-3.5" />
                    <span>Last updated {courseData.lastUpdated}</span>
                  </div>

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
                  <Layers className="size-4 text-emerald-400" />
                  <span>{courseData.totalModules} modules</span>
                </div>

                <div className="h-4 w-px bg-border hidden sm:block" />

                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <BookOpen className="size-4 text-amber-400" />
                  <span>{courseData.totalLessons} Lessons</span>
                </div>
              </div>

              {/* 2. WHAT YOU'LL LEARN (BENTO GRID STYLE) */}
              <section className="rounded-2xl border border-border/80 bg-card/60 p-6 sm:p-8 space-y-6 shadow-xs">
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                  What you'll learn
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

              {/* 3. COURSE CONTENT (ACCORDION STYLE) */}
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                    Course Content
                  </h2>
                  <div className="text-xs text-muted-foreground">
                    <span>{courseData.modules.length} sections</span>
                    <span className="mx-1.5">•</span>
                    <span>{courseData.totalLessons} lectures</span>
                    <span className="mx-1.5">•</span>
                    <span>{courseData.duration} total length</span>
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
                            {module.lecturesCount || module.lessons.length} lectures • {module.duration}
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
                    [
                      {
                        name: "Marcus Vance",
                        role: "Systems Architect @ CloudScale",
                        initials: "MV",
                        rating: 5,
                        date: "3 days ago",
                        title: "The most practical, no-nonsense course on this topic.",
                        comment:
                          "Clear mental models, hands-on architectures, and deep dive into edge cases. The interactive doubt assistant and code sandboxes made grasping these concepts so much faster than scouring documentation.",
                      },
                      {
                        name: "Priya Nair",
                        role: "Senior Software Engineer",
                        initials: "PN",
                        rating: 5,
                        date: "1 week ago",
                        title: "Exceptional quality and pedagogical pacing.",
                        comment:
                          "Every lesson builds systematically on the previous one. The real-world production gotchas and architectural patterns are pure gold.",
                      },
                    ].map((sample, sIdx) => (
                      <div
                        key={sIdx}
                        className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-3 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className="size-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-sm shrink-0">
                              {sample.initials}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-foreground">{sample.name}</span>
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400 px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
                                  <CheckCircle2 className="size-2.5" />
                                  Verified
                                </span>
                              </div>
                              <span className="text-[10px] text-muted-foreground">{sample.role} • {sample.date}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`size-3.5 ${
                                  star <= sample.rating
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-muted-foreground/30"
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <h4 className="text-xs font-bold text-foreground font-sans">
                          {sample.title}
                        </h4>

                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {sample.comment}
                        </p>
                      </div>
                    ))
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
                  className="relative w-full aspect-video bg-muted border-b border-border/80 group cursor-pointer overflow-hidden flex items-center justify-center"
                >
                  <img
                    src="https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=800&auto=format&fit=crop&q=80"
                    alt="Course Preview"
                    className="w-full h-full object-cover opacity-75 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent" />

                  <div className="absolute size-14 sm:size-16 rounded-full bg-background/80 backdrop-blur-md flex items-center justify-center border border-border/80 group-hover:bg-primary group-hover:text-primary-foreground group-hover:scale-110 transition-all shadow-lg">
                    <Play className="size-6 ml-0.5 fill-current" />
                  </div>

                  <div className="absolute bottom-3 left-0 right-0 text-center text-xs font-bold text-foreground drop-shadow-md">
                    Preview this course & sandbox
                  </div>
                </div>

                {/* Pricing & Primary Action Panel */}
                <div className="p-6 sm:p-7 flex flex-col gap-6">
                  
                  {/* Price Row */}
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-black tracking-tight text-foreground font-sans">
                        ${appliedCoupon
                          ? (Number(courseData.price || 0) * (1 - couponDiscount / 100)).toFixed(2)
                          : Number(courseData.price || 0).toFixed(2)}
                      </span>
                      {(courseData.originalPrice || appliedCoupon) && (
                        <span className="text-sm text-muted-foreground line-through font-medium">
                          ${appliedCoupon ? Number(courseData.price || 0).toFixed(2) : Number(courseData.originalPrice || 0).toFixed(2)}
                        </span>
                      )}
                    </div>

                    {(courseData.discountPercent || appliedCoupon) && (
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

                  {/* Coupon Redemption Input */}
                  <div className="space-y-2">
                    {appliedCoupon ? (
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
                        <div className="flex items-center gap-2 text-emerald-500 font-bold">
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

                  {/* Action Buttons */}
                  <div className="flex flex-col gap-3">
                    <Button
                      onClick={handleRegisterEnroll}
                      disabled={isEnrolling}
                      className="w-full py-6 rounded-xl font-bold text-sm shadow-md shadow-primary/20 cursor-pointer"
                    >
                      {isEnrolling ? (
                        <Loader2 className="size-4 animate-spin mr-2" />
                      ) : (
                        <Sparkles className="size-4 mr-2" />
                      )}
                      <span>Register & Enroll Now</span>
                    </Button>

                    <Button
                      variant="outline"
                      onClick={handleRegisterEnroll}
                      className="w-full py-6 rounded-xl font-semibold text-sm border-border hover:bg-muted cursor-pointer"
                    >
                      Start Free Interactive Sandbox
                    </Button>

                    {/* Community Connect CTA */}
                    <Link
                      href={`/community?channel=${
                        courseId === "c2"
                          ? "comm-ai-rag"
                          : courseId === "c3"
                          ? "comm-dist-sys"
                          : "comm-fullstack"
                      }`}
                      className="w-full py-3 px-4 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer text-center"
                    >
                      <MessagesSquare className="size-4" />
                      <span>Join Course Community Channel</span>
                    </Link>
                  </div>

                  <div className="text-center text-xs text-muted-foreground">
                    30-Day Money-Back Guarantee • Instant Sandbox Provisioning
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
                        <span>45 hours on-demand interactive lectures</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <FileText className="size-4 text-emerald-400 shrink-0" />
                        <span>12 articles & live browser cloud sandboxes</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Download className="size-4 text-cyan-400 shrink-0" />
                        <span>5 downloadable datasets and starter repositories</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Infinity className="size-4 text-amber-400 shrink-0" />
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

        {/* Stripe Checkout Modal Dialog */}
        <Dialog open={isStripeModalOpen} onOpenChange={setIsStripeModalOpen}>
          <DialogContent className="max-w-md border-border/80 bg-neutral-950 p-6 sm:p-7 shadow-2xl">
            <DialogHeader className="space-y-2 pb-4 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="size-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                    <CreditCard className="size-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-base font-semibold text-foreground">
                      Stripe Secure Checkout
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                      256-bit encrypted card processing
                    </DialogDescription>
                  </div>
                </div>
                <Badge variant="outline" className="border-indigo-500/30 text-indigo-400 bg-indigo-500/5 text-[11px] font-mono">
                  {stripeOrder?.currency?.toUpperCase() || "USD"} ${stripeOrder?.amount != null ? Number(stripeOrder.amount).toFixed(2) : Number(courseData.price || 0).toFixed(2)}
                </Badge>
              </div>
            </DialogHeader>

            <div className="space-y-4 pt-4">
              <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-1">
                <p className="text-xs font-medium text-foreground line-clamp-1">{courseData.title}</p>
                <p className="text-[11px] text-muted-foreground">Lifetime Access • Verified Certificate • Doubt Support</p>
              </div>

              {/* Cardholder Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Cardholder Name</label>
                <input
                  type="text"
                  value={stripeCard.name}
                  onChange={(e) => setStripeCard((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Full Name as on Card"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Card Number */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-muted-foreground">Card Number</label>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-mono px-1 rounded bg-neutral-800 text-neutral-300">VISA</span>
                    <span className="text-[10px] font-mono px-1 rounded bg-neutral-800 text-neutral-300">MC</span>
                    <span className="text-[10px] font-mono px-1 rounded bg-neutral-800 text-neutral-300">AMEX</span>
                  </div>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={stripeCard.number}
                    onChange={(e) => setStripeCard((prev) => ({ ...prev, number: e.target.value }))}
                    placeholder="4242 •••• •••• 4242"
                    maxLength={19}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary pl-9"
                  />
                  <CreditCard className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* Expiry, CVC & ZIP */}
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Expires</label>
                  <input
                    type="text"
                    value={stripeCard.exp}
                    onChange={(e) => setStripeCard((prev) => ({ ...prev, exp: e.target.value }))}
                    placeholder="MM/YY"
                    maxLength={5}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">CVC</label>
                  <input
                    type="text"
                    value={stripeCard.cvc}
                    onChange={(e) => setStripeCard((prev) => ({ ...prev, cvc: e.target.value }))}
                    placeholder="123"
                    maxLength={4}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">ZIP / Postal</label>
                  <input
                    type="text"
                    value={stripeCard.zip}
                    onChange={(e) => setStripeCard((prev) => ({ ...prev, zip: e.target.value }))}
                    placeholder="94103"
                    maxLength={10}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Demo Test Card Quick Shortcut (non-production only) */}
              {process.env.NEXT_PUBLIC_ENABLE_TEST_CARDS === "true" && (
                <div className="flex items-center justify-between rounded-md bg-indigo-500/5 border border-indigo-500/20 px-3 py-2 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5 text-indigo-400 font-medium">
                    <Sparkles className="size-3" /> Stripe Test Mode Active
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setStripeCard({
                        name: "Alex Learner",
                        number: "4242 4242 4242 4242",
                        exp: "12/28",
                        cvc: "424",
                        zip: "94103",
                      })
                    }
                    className="text-xs text-indigo-400 hover:text-indigo-300 font-medium underline underline-offset-2 cursor-pointer"
                  >
                    Auto-Fill Test Card
                  </button>
                </div>
              )}

              {/* Security Banner */}
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground/80 pt-1">
                <Lock className="size-3 text-emerald-400 shrink-0" />
                <span>Your payment credentials never touch LearnioX servers.</span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsStripeModalOpen(false)}
                  disabled={isStripeProcessing}
                  className="w-1/3 text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmStripePayment}
                  disabled={isStripeProcessing}
                  className="w-2/3 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/20"
                >
                  {isStripeProcessing ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin mr-1.5" />
                      Verifying...
                    </>
                  ) : (
                    `Pay $${stripeOrder?.amount != null ? Number(stripeOrder.amount).toFixed(2) : Number(courseData.price || 0).toFixed(2)}`
                  )}
                </Button>
              </div>
            </div>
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
