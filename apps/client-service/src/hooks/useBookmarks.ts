'use client';

/**
 * useBookmarks.ts — Lesson video-timestamp bookmarks + course-level wishlist.
 *
 * Backend endpoints (all exist in server-service):
 *   POST /lessons/{lesson_id}/bookmarks          → create timestamp bookmark
 *   GET  /lessons/{lesson_id}/bookmarks           → list bookmarks for lesson
 *   PATCH /bookmarks/{bookmark_id}               → update bookmark note
 *   DELETE /bookmarks/{bookmark_id}              → remove bookmark
 *
 * Frontend additions (wishlist/saved courses using bookmark concept at course level):
 *   GET  /users/me/bookmarks                     → all bookmarks (if endpoint exists)
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LessonBookmark {
  id: string;
  lesson_id: string;
  user_id: string;
  timestamp_seconds: number;
  note?: string;
  created_at: string;
}

export interface BookmarkCreatePayload {
  timestamp_seconds: number;
  note?: string;
}

// ---------------------------------------------------------------------------
// Hook: Lesson Bookmarks (timestamp-based, used in the classroom video player)
// ---------------------------------------------------------------------------

export function useLessonBookmarks(lessonId: string) {
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['lesson-bookmarks', lessonId],
    queryFn: async () => {
      if (!lessonId) return [];
      const res = await apiClient.get<any, ApiResponse<LessonBookmark[]>>(
        `/lessons/${lessonId}/bookmarks`
      );
      return res.data || [];
    },
    enabled: Boolean(lessonId),
  });

  const createMutation = useMutation({
    mutationFn: async (payload: BookmarkCreatePayload) => {
      const res = await apiClient.post<any, ApiResponse<LessonBookmark>>(
        `/lessons/${lessonId}/bookmarks`,
        payload
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lesson-bookmarks', lessonId] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ bookmarkId, note }: { bookmarkId: string; note: string }) => {
      const res = await apiClient.patch<any, ApiResponse<LessonBookmark>>(
        `/bookmarks/${bookmarkId}`,
        { note }
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lesson-bookmarks', lessonId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (bookmarkId: string) => {
      await apiClient.delete(`/bookmarks/${bookmarkId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lesson-bookmarks', lessonId] });
    },
  });

  return {
    bookmarks: listQuery.data || [],
    isLoading: listQuery.isLoading,
    createBookmark: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    updateBookmark: updateMutation.mutateAsync,
    deleteBookmark: deleteMutation.mutateAsync,
  };
}

// ---------------------------------------------------------------------------
// Hook: Course Certificate
// ---------------------------------------------------------------------------

export interface Certificate {
  id: string;
  course_id: string;
  user_id: string;
  issued_at: string;
  certificate_url?: string;
  verification_code?: string;
  course_title?: string;
  issuer?: string;
}

export function useCourseCertificate(courseId: string) {
  const queryClient = useQueryClient();

  const certificateQuery = useQuery({
    queryKey: ['course-certificate', courseId],
    queryFn: async () => {
      if (!courseId) return null;
      try {
        const res = await apiClient.get<any, ApiResponse<Certificate>>(
          `/courses/${courseId}/certificate`
        );
        return res.data;
      } catch {
        return null; // Not yet earned
      }
    },
    enabled: Boolean(courseId),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<any, ApiResponse<Certificate>>(
        `/courses/${courseId}/certificate/generate`
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['course-certificate', courseId] });
      queryClient.invalidateQueries({ queryKey: ['my-certificates'] });
    },
  });

  return {
    certificate: certificateQuery.data,
    isLoading: certificateQuery.isLoading,
    generateCertificate: generateMutation.mutateAsync,
    isGenerating: generateMutation.isPending,
  };
}

// ---------------------------------------------------------------------------
// Hook: All My Certificates
// ---------------------------------------------------------------------------

export function useMyCertificates() {
  return useQuery({
    queryKey: ['my-certificates'],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<{ items: Certificate[]; total: number }>>(
          '/users/me/certificates'
        );
        return res.data?.items || [];
      } catch {
        return [];
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Hook: My Enrollments with progress (used in learner dashboard)
// ---------------------------------------------------------------------------

export interface EnrolledCourseWithProgress {
  enrollment_id: string;
  course_id: string;
  course_title: string;
  course_subtitle?: string;
  thumbnail_url?: string;
  institution_name?: string;
  progress_percentage: number;
  completed_lessons: number;
  total_lessons: number;
  status: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  enrolled_at: string;
  last_accessed_at?: string;
}

export function useMyEnrollmentsWithProgress() {
  return useQuery({
    queryKey: ['my-enrollments-progress'],
    queryFn: async () => {
      try {
        const res = await apiClient.get<
          any,
          ApiResponse<{ items: EnrolledCourseWithProgress[]; total: number }>
        >('/users/me/enrollments?include_progress=true&limit=50');
        return res.data?.items || [];
      } catch {
        return [];
      }
    },
  });
}
