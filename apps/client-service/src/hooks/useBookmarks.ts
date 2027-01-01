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

import { useCallback, useSyncExternalStore } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';

// ---------------------------------------------------------------------------
// Course Wishlist Bookmarks (shared client store backed by localStorage)
// ---------------------------------------------------------------------------

const COURSE_BOOKMARKS_STORAGE_KEY = 'learniox_bookmarked_courses';
const EMPTY_BOOKMARKS: string[] = [];
const bookmarkListeners = new Set<() => void>();
let cachedBookmarksRaw: string | null | undefined;
let cachedBookmarks: string[] = EMPTY_BOOKMARKS;

function readCourseBookmarksSnapshot(): string[] {
  if (typeof window === 'undefined') return EMPTY_BOOKMARKS;
  try {
    const raw = window.localStorage.getItem(COURSE_BOOKMARKS_STORAGE_KEY);
    if (raw === cachedBookmarksRaw) return cachedBookmarks;
    cachedBookmarksRaw = raw;
    const parsed = raw ? JSON.parse(raw) : EMPTY_BOOKMARKS;
    cachedBookmarks = Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : EMPTY_BOOKMARKS;
    return cachedBookmarks;
  } catch {
    return EMPTY_BOOKMARKS;
  }
}

function subscribeCourseBookmarks(listener: () => void): () => void {
  bookmarkListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COURSE_BOOKMARKS_STORAGE_KEY) {
      cachedBookmarksRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
  return () => {
    bookmarkListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

function writeCourseBookmarks(next: string[]) {
  cachedBookmarksRaw = JSON.stringify(next);
  cachedBookmarks = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COURSE_BOOKMARKS_STORAGE_KEY, cachedBookmarksRaw);
    } catch {
      // ignore storage quota errors; keep in-memory cache in sync
    }
  }
  bookmarkListeners.forEach((listener) => listener());
}

export function useCourseBookmarks() {
  const bookmarkedIds = useSyncExternalStore(
    subscribeCourseBookmarks,
    readCourseBookmarksSnapshot,
    () => EMPTY_BOOKMARKS
  );

  const isBookmarked = useCallback(
    (courseId: string) => bookmarkedIds.includes(courseId),
    [bookmarkedIds]
  );

  const toggleCourseBookmark = useCallback((courseId: string): boolean => {
    const current = readCourseBookmarksSnapshot();
    const exists = current.includes(courseId);
    const next = exists ? current.filter((id) => id !== courseId) : [...current, courseId];
    writeCourseBookmarks(next);
    return !exists;
  }, []);

  return {
    bookmarkedIds,
    isBookmarked,
    toggleCourseBookmark,
  };
}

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
  pdf_url?: string;
  verification_code?: string;
  course_title?: string;
  issuer?: string;
}

export function useCourseCertificate(courseId: string) {
  const queryClient = useQueryClient();

  const certificateQuery = useMyCertificates();

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<any, ApiResponse<Certificate>>(
        `/certificates/courses/${courseId}/claim`
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['course-certificate', courseId] });
      queryClient.invalidateQueries({ queryKey: ['my-certificates'] });
    },
  });

  return {
    certificate: certificateQuery.data?.find(cert => cert.course_id === courseId),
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
      const res = await apiClient.get<unknown, ApiResponse<(Certificate & {certificate_number: string})[]>>('/certificates/me');
      return res.data.map(cert => ({
        ...cert,
        certificate_url: new URL('/cert/' + encodeURIComponent(cert.certificate_number), window.location.origin).href,
        verification_code: cert.certificate_number,
      }));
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
