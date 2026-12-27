'use client';

/**
 * useStudio.ts — Studio hooks that wire the Academy Studio UI to real backend APIs.
 *
 * Replaces SEED_STUDIO_LECTURES / SEED_STUDIO_LIVE_STREAMS with live data from:
 *   GET /analytics/institutions/{id}   → Institution-level analytics
 *   GET /analytics/courses/{id}        → Per-course analytics
 *   GET /courses/{id}/structure        → Modules + lessons (mapped to StudioLecture[])
 *   GET /live/classrooms?institution_id={id} → Active/upcoming live sessions
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import { StudioLecture, StudioLiveStream, VideoVisibility } from '@/types/studio';

// ---------------------------------------------------------------------------
// Types matching backend schemas
// ---------------------------------------------------------------------------

export interface InstitutionAnalytics {
  institution_id: string;
  total_courses: number;
  total_published_courses: number;
  total_students: number;
  total_enrollments: number;
  active_enrollments: number;
  completed_enrollments: number;
  total_revenue: number;
  currency: string;
  recent_enrollments_count_7d: number;
  recent_revenue_7d: number;
}

export interface CourseAnalytics {
  course_id: string;
  total_enrollments: number;
  active_enrollments: number;
  completed_enrollments: number;
  completion_rate: number;
  average_rating: number;
  total_revenue: number;
  currency: string;
  watch_time_hours: number;
}

export interface StudioCourse {
  id: string;
  title: string;
  level?: string;
  status: string;
  access_type: string;
  price: number;
  thumbnail_url?: string;
  enrolled_count?: number;
  created_at: string;
  total_lessons?: number;
  total_modules?: number;
}

export interface StudioLiveClassroom {
  id: string;
  title: string;
  description?: string;
  course_id?: string;
  course_title?: string;
  status: 'LIVE_NOW' | 'UPCOMING' | 'ENDED' | 'SCHEDULED';
  scheduled_start_time?: string;
  actual_start_time?: string;
  stream_key?: string;
  max_participants: number;
  current_participants?: number;
  instructor_name?: string;
}

// ---------------------------------------------------------------------------
// Hook: Institution Analytics
// ---------------------------------------------------------------------------

export function useInstitutionAnalytics(institutionId: string) {
  return useQuery({
    queryKey: ['institution-analytics', institutionId],
    queryFn: async () => {
      if (!institutionId) return null;
      const res = await apiClient.get<any, ApiResponse<InstitutionAnalytics>>(
        `/analytics/institutions/${institutionId}`
      );
      return res.data;
    },
    enabled: Boolean(institutionId),
    staleTime: 5 * 60 * 1000, // 5 minutes — analytics can be slightly stale
  });
}

// ---------------------------------------------------------------------------
// Hook: Course Analytics
// ---------------------------------------------------------------------------

export function useCourseAnalytics(courseId: string) {
  return useQuery({
    queryKey: ['course-analytics', courseId],
    queryFn: async () => {
      if (!courseId) return null;
      const res = await apiClient.get<any, ApiResponse<CourseAnalytics>>(
        `/analytics/courses/${courseId}`
      );
      return res.data;
    },
    enabled: Boolean(courseId),
    staleTime: 5 * 60 * 1000,
  });
}

// ---------------------------------------------------------------------------
// Hook: Studio Course List (Institution's courses with structure)
// ---------------------------------------------------------------------------

export function useStudioCourses(institutionId: string) {
  return useQuery({
    queryKey: ['studio-courses', institutionId],
    queryFn: async () => {
      if (!institutionId) return [];
      const res = await apiClient.get<
        any,
        ApiResponse<{ items: StudioCourse[]; total: number }>
      >(`/courses?institution=${institutionId}&status=ALL&visibility=ALL&limit=100&page=1`);
      return res.data?.items || [];
    },
    enabled: Boolean(institutionId),
    staleTime: 2 * 60 * 1000,
  });
}

// ---------------------------------------------------------------------------
// Hook: Studio Lectures — Derives from course structure API
// Maps StructureLesson → StudioLecture for the YouTube Studio view
// ---------------------------------------------------------------------------

export function useStudioLectures(institutionId: string) {
  const { data: courses = [], isLoading: isLoadingCourses } =
    useStudioCourses(institutionId);

  const lecturesQuery = useQuery({
    queryKey: ['studio-lectures', institutionId, courses.map((c: StudioCourse) => c.id)],
    queryFn: async (): Promise<StudioLecture[]> => {
      if (!courses.length) return [];

      // Fetch structure for all courses in parallel (max 10 courses)
      const courseSlice = courses.slice(0, 10);
      const structureResults = await Promise.allSettled(
        courseSlice.map(async (course: StudioCourse) => {
          try {
            const res = await apiClient.get<any, ApiResponse<{ modules: any[] }>>(
              `/courses/${course.id}/structure`
            );
            return { course, modules: res.data?.modules || [] };
          } catch {
            return { course, modules: [] };
          }
        })
      );

      const lectures: StudioLecture[] = [];
      for (const result of structureResults) {
        if (result.status !== 'fulfilled') continue;
        const { course, modules } = result.value;

        for (const mod of modules) {
          for (const lesson of mod.lessons || []) {
            lectures.push({
              id: lesson.id,
              title: lesson.title,
              description: lesson.description || '',
              duration: lesson.duration
                ? `${Math.floor(lesson.duration / 60)}:${String(lesson.duration % 60).padStart(2, '0')}`
                : '0:00',
              durationSeconds: lesson.duration || 0,
              thumbnailUrl:
                course.thumbnail_url ||
                'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=600&auto=format&fit=crop&q=80',
              courseId: course.id,
              courseTitle: course.title,
              moduleId: mod.id,
              moduleTitle: mod.title,
              visibility: (lesson.visibility || 'ENROLLED_ONLY') as VideoVisibility,
              status: lesson.status === 'PUBLISHED' ? 'READY' : 'DRAFT',
              createdAt: lesson.created_at
                ? new Date(lesson.created_at).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : 'Recently uploaded',
              viewsCount: 0,
              doubtsCount: 0,
              completionRate: 0,
              rating: 0,
              hasSubtitles: false,
              hasSandbox: lesson.lesson_type === 'SANDBOX',
              hasQuiz: lesson.lesson_type === 'QUIZ',
            });
          }
        }
      }

      return lectures;
    },
    enabled: Boolean(institutionId) && courses.length > 0,
    staleTime: 2 * 60 * 1000,
  });

  return {
    lectures: lecturesQuery.data || [],
    isLoading: isLoadingCourses || lecturesQuery.isLoading,
    error: lecturesQuery.error,
  };
}

// ---------------------------------------------------------------------------
// Hook: Studio Live Streams — From live-service classrooms
// ---------------------------------------------------------------------------

export function useStudioLiveStreams(institutionId: string) {
  return useQuery({
    queryKey: ['studio-live-streams', institutionId],
    queryFn: async (): Promise<StudioLiveStream[]> => {
      if (!institutionId) return [];
      try {
        const res = await apiClient.get<any, ApiResponse<{ items: StudioLiveClassroom[] }>>(
          `/live/classrooms?institution_id=${institutionId}&limit=20`
        );
        const items = res.data?.items || [];

        return items.map((session: StudioLiveClassroom): StudioLiveStream => ({
          id: session.id,
          title: session.title,
          description: session.description || '',
          scheduledStartTime: session.scheduled_start_time
            ? new Date(session.scheduled_start_time).toLocaleString('en-US', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })
            : 'TBD',
          actualStartTime: session.actual_start_time
            ? `Started at ${new Date(session.actual_start_time).toLocaleTimeString()}`
            : undefined,
          status:
            session.status === 'LIVE_NOW'
              ? 'LIVE_NOW'
              : session.status === 'ENDED'
              ? 'ENDED'
              : 'UPCOMING',
          thumbnailUrl:
            'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80',
          courseId: session.course_id || '',
          courseTitle: session.course_title || 'Live Session',
          streamKey: session.stream_key || '',
          streamUrl: `rtmp://live.learniox.com/app`,
          currentViewers: session.current_participants || 0,
          peakViewers: session.max_participants,
          chatMessageCount: 0,
          latencyMode: 'LOW',
          resolution: '1080p60',
          bitrateKbps: 4500,
          fps: 60,
          instructorName: session.instructor_name || 'Instructor',
        }));
      } catch {
        // live-service may be unavailable in dev — return empty gracefully
        return [];
      }
    },
    enabled: Boolean(institutionId),
    staleTime: 30 * 1000, // 30s — live streams change frequently
    refetchInterval: 60 * 1000, // auto-refresh every 60s
  });
}

// ---------------------------------------------------------------------------
// Mutation: Delete a lesson from studio
// ---------------------------------------------------------------------------

export function useDeleteLesson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (lessonId: string) => {
      await apiClient.delete(`/lessons/${lessonId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-lectures'] });
      queryClient.invalidateQueries({ queryKey: ['course-structure'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Mutation: Update lesson visibility
// ---------------------------------------------------------------------------

export function useUpdateLessonVisibility() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lessonId,
      visibility,
    }: {
      lessonId: string;
      visibility: string;
    }) => {
      const res = await apiClient.patch<any, ApiResponse<any>>(
        `/lessons/${lessonId}/visibility`,
        { visibility }
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-lectures'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Studio Coupons (Promotions) Types & Hooks
// ---------------------------------------------------------------------------

export interface StudioCoupon {
  id: string;
  institution_id: string;
  code: string;
  discount_type: 'PERCENTAGE' | 'FIXED';
  discount_value: number;
  max_usage: number;
  used_count: number;
  expires_at?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface CreateCouponPayload {
  code: string;
  discount_type: 'PERCENTAGE' | 'FIXED';
  discount_value: number;
  max_usage: number;
  expires_at?: string | null;
}

export function useStudioCoupons(institutionId: string) {
  return useQuery({
    queryKey: ['studio-coupons', institutionId],
    queryFn: async () => {
      if (!institutionId) return [];
      const res = await apiClient.get<any, ApiResponse<StudioCoupon[]>>(
        `/coupons?institution_id=${institutionId}`
      );
      return res.data || [];
    },
    enabled: Boolean(institutionId),
  });
}

export function useCreateCoupon(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateCouponPayload) => {
      const res = await apiClient.post<any, ApiResponse<StudioCoupon>>(
        `/coupons?institution_id=${institutionId}`,
        payload
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-coupons', institutionId] });
    },
  });
}

export function useDeleteCoupon(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (couponId: string) => {
      await apiClient.delete(`/coupons/${couponId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-coupons', institutionId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Studio Membership Plans Types & Hooks
// ---------------------------------------------------------------------------

export interface StudioMembershipPlan {
  id: string;
  institution_id: string;
  name: string;
  description?: string | null;
  price: number;
  billing_cycle: 'MONTHLY' | 'YEARLY' | 'LIFETIME';
  is_active: boolean;
  course_ids: string[];
  created_at: string;
}

export interface CreateMembershipPlanPayload {
  name: string;
  description?: string;
  price: number;
  billing_cycle: 'MONTHLY' | 'YEARLY' | 'LIFETIME';
}

export function useStudioMembershipPlans(institutionId: string) {
  return useQuery({
    queryKey: ['studio-membership-plans', institutionId],
    queryFn: async () => {
      if (!institutionId) return [];
      const res = await apiClient.get<any, ApiResponse<StudioMembershipPlan[]>>(
        `/institutions/${institutionId}/membership-plans`
      );
      return res.data || [];
    },
    enabled: Boolean(institutionId),
  });
}

export function useCreateMembershipPlan(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateMembershipPlanPayload) => {
      const res = await apiClient.post<any, ApiResponse<StudioMembershipPlan>>(
        `/institutions/${institutionId}/membership-plans`,
        payload
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-membership-plans', institutionId] });
    },
  });
}

export function useDeleteMembershipPlan(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (planId: string) => {
      await apiClient.delete(`/membership-plans/${planId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-membership-plans', institutionId] });
    },
  });
}

export function useSubscribeMembershipPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ planId, couponCode }: { planId: string; couponCode?: string }) => {
      const res = await apiClient.post<any, ApiResponse<any>>(
        `/membership-plans/${planId}/subscribe`,
        { coupon_code: couponCode || null }
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-learning-courses'] });
      queryClient.invalidateQueries({ queryKey: ['user-subscriptions'] });
    },
  });
}

// ---------------------------------------------------------------------------
// 7. Institution-Scoped Tracks & Taxonomy Hooks
// ---------------------------------------------------------------------------

export interface StudioTrack {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon_name?: string;
  color_token?: string;
  institution_id?: string;
  parent_id?: string;
}

export interface CreateStudioTrackPayload {
  name: string;
  description?: string;
  icon_name?: string;
  color_token?: string;
  institution_id: string;
}

export function useStudioTracks(institutionId: string) {
  return useQuery({
    queryKey: ['studio-tracks', institutionId],
    queryFn: async () => {
      if (!institutionId) return [];
      const res = await apiClient.get<any, ApiResponse<StudioTrack[]>>('/categories', {
        params: { institution_id: institutionId, include_global: true },
      });
      return res.data || [];
    },
    enabled: Boolean(institutionId),
  });
}

export function useCreateStudioTrack(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateStudioTrackPayload) => {
      const res = await apiClient.post<any, ApiResponse<StudioTrack>>('/categories', payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-tracks', institutionId] });
      queryClient.invalidateQueries({ queryKey: ['course-categories'] });
      queryClient.invalidateQueries({ queryKey: ['institution-categories', institutionId] });
    },
  });
}

export function useDeleteStudioTrack(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (trackId: string) => {
      await apiClient.delete(`/categories/${trackId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-tracks', institutionId] });
      queryClient.invalidateQueries({ queryKey: ['course-categories'] });
      queryClient.invalidateQueries({ queryKey: ['institution-categories', institutionId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Institution Operations Automations Hooks
// ---------------------------------------------------------------------------

import type {
  AutomationRecipe,
  AutomationExecutionLog,
  AutomationStats,
  AutomationTriggerResponse,
} from '@/types/automations';

export function useStudioAutomations(institutionId: string) {
  return useQuery({
    queryKey: ['studio-automations', institutionId],
    queryFn: async () => {
      if (!institutionId) return [];
      const res = await apiClient.get<any, ApiResponse<AutomationRecipe[]>>(
        `/institutions/${institutionId}/automations`
      );
      return res.data || [];
    },
    enabled: Boolean(institutionId),
  });
}

export function useStudioAutomationStats(institutionId: string) {
  return useQuery({
    queryKey: ['studio-automation-stats', institutionId],
    queryFn: async () => {
      if (!institutionId) return null;
      const res = await apiClient.get<any, ApiResponse<AutomationStats>>(
        `/institutions/${institutionId}/automations/stats`
      );
      return res.data || null;
    },
    enabled: Boolean(institutionId),
  });
}

export function useStudioAutomationLogs(institutionId: string) {
  return useQuery({
    queryKey: ['studio-automation-logs', institutionId],
    queryFn: async () => {
      if (!institutionId) return [];
      const res = await apiClient.get<any, ApiResponse<AutomationExecutionLog[]>>(
        `/institutions/${institutionId}/automations/logs`
      );
      return res.data || [];
    },
    enabled: Boolean(institutionId),
    refetchInterval: 15 * 1000, // auto-refresh log every 15s
  });
}

export function useUpdateAutomation(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      automationId,
      payload,
    }: {
      automationId: string;
      payload: { is_enabled?: boolean; autonomy_level?: string; config?: Record<string, any> };
    }) => {
      const res = await apiClient.put<any, ApiResponse<AutomationRecipe>>(
        `/institutions/${institutionId}/automations/${automationId}`,
        payload
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-automations', institutionId] });
      queryClient.invalidateQueries({ queryKey: ['studio-automation-stats', institutionId] });
    },
  });
}

export function useTriggerAutomation(institutionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      automationId,
      dryRun = false,
      payload = {},
    }: {
      automationId: string;
      dryRun?: boolean;
      payload?: Record<string, any>;
    }) => {
      const res = await apiClient.post<any, ApiResponse<AutomationTriggerResponse>>(
        `/institutions/${institutionId}/automations/${automationId}/trigger`,
        { dry_run: dryRun, payload }
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['studio-automation-logs', institutionId] });
      queryClient.invalidateQueries({ queryKey: ['studio-automation-stats', institutionId] });
    },
  });
}

