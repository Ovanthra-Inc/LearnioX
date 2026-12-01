"use client"

import { useQuery } from "@tanstack/react-query"
import { apiClient, ApiResponse } from "@/lib/api"
import { Course } from "@/hooks/useCourses"

export interface ActiveLearningProgress {
  course_id: string
  course_title: string
  course_subtitle?: string
  thumbnail_url?: string
  last_lesson_id?: string
  last_lesson_title?: string
  last_position?: number
  progress_percentage: number
  total_lessons?: number
  completed_lessons?: number
  streak_days: number
  weekly_hours_spent: number
  weekly_hours_target: number
}

import { useAppSelector } from "@/store/store"

export function useLearningProgress() {
  const hasToken = useAppSelector((state) => state.auth.isAuthenticated)

  const { data: continueLearningData, isLoading: isContinueLoading } = useQuery({
    queryKey: ["continue-learning"],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<any>>("/users/me/continue-learning")
        return res.data
      } catch {
        return null
      }
    },
    enabled: hasToken,
  })

  const { data: coursesData, isLoading: isCoursesLoading } = useQuery({
    queryKey: ["dashboard-courses"],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<{ items: Course[]; total: number }>>("/courses?limit=10")
        return res.data?.items || []
      } catch {
        return []
      }
    },
  })

  const liveItem = continueLearningData?.items?.[0]
  const activeCourseProgress: ActiveLearningProgress | null = liveItem
    ? {
        course_id: liveItem.course_id,
        course_title: liveItem.course_title,
        course_subtitle: liveItem.course_subtitle || "Enrolled Track",
        thumbnail_url: liveItem.thumbnail_url,
        last_lesson_id: liveItem.last_lesson_id,
        last_lesson_title: liveItem.last_lesson_title || "Next Lesson",
        last_position: liveItem.last_position || 0,
        progress_percentage: Math.min(100, Math.max(0, Math.round(liveItem.progress_percentage || 0))),
        total_lessons: liveItem.total_lessons || 12,
        completed_lessons: liveItem.completed_lessons || Math.round(((liveItem.progress_percentage || 0) / 100) * 12),
        streak_days: liveItem.streak_days ?? (liveItem.progress_percentage > 0 ? 1 : 0),
        weekly_hours_spent: liveItem.weekly_hours_spent || 0,
        weekly_hours_target: liveItem.weekly_hours_target || 5.0,
      }
    : null

  return {
    activeCourse: activeCourseProgress,
    courses: coursesData && coursesData.length > 0 ? coursesData : DEFAULT_COURSES,
    isLoading: isContinueLoading || isCoursesLoading,
  }
}

export const DEFAULT_COURSES: Course[] = [
  {
    id: "c1",
    institution_id: "inst-1",
    title: "Full-Stack Architecture & Microservices Mastery",
    slug: "full-stack-architecture",
    subtitle: "Build resilient multi-tenant SaaS platforms with Next.js, Python FastAPI, PostgreSQL and Redis.",
    level: "INTERMEDIATE",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 8,
    total_lessons: 32,
    created_at: new Date().toISOString(),
  },
  {
    id: "c2",
    institution_id: "inst-1",
    title: "Applied AI, LLMs & Retrieval Augmented Generation (RAG)",
    slug: "applied-ai-llm-rag",
    subtitle: "Enterprise vectors, embeddings, LangChain pipelines, fine-tuning and agentic AI systems.",
    level: "ADVANCED",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 6,
    total_lessons: 24,
    created_at: new Date().toISOString(),
  },
  {
    id: "c3",
    institution_id: "inst-2",
    title: "Distributed Systems & Cloud DevOps Engineering",
    slug: "distributed-systems-devops",
    subtitle: "Kubernetes orchestration, CI/CD automated deployments, Nginx ingress proxy and observability.",
    level: "ALL LEVELS",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 7,
    total_lessons: 28,
    created_at: new Date().toISOString(),
  },
  {
    id: "c4",
    institution_id: "inst-2",
    title: "High Performance Database Design & Indexing",
    slug: "high-performance-database-design",
    subtitle: "PostgreSQL 16 tuning, async SQLAlchemy sessions, connection pooling, query plans and caching.",
    level: "INTERMEDIATE",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 5,
    total_lessons: 18,
    created_at: new Date().toISOString(),
  },
]
