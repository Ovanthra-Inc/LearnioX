'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';

export interface DiscussionItem {
  id: string;
  lesson_id: string;
  course_id: string;
  user_id: string;
  user_name?: string;
  user_avatar?: string;
  parent_id?: string;
  content: string;
  is_resolved: boolean;
  upvotes: number;
  created_at: string;
  replies?: DiscussionItem[];
}

export interface CreateDiscussionPayload {
  course_id: string;
  lesson_id: string;
  content: string;
  parent_id?: string;
}

export function useLessonDiscussions(lessonId?: string, courseId?: string) {
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['lesson-discussions', lessonId],
    queryFn: async () => {
      if (!lessonId) return [];
      try {
        const res = await apiClient.get<any, ApiResponse<{ items: DiscussionItem[]; total: number }>>(
          `/discussions/lessons/${lessonId}`
        );
        return res.data?.items || [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(lessonId),
  });

  const createMutation = useMutation({
    mutationFn: async (payload: { content: string; parent_id?: string }) => {
      if (!lessonId || !courseId) throw new Error('Missing lesson or course identifier');
      const res = await apiClient.post<any, ApiResponse<DiscussionItem>>(
        '/discussions',
        {
          lesson_id: lessonId,
          course_id: courseId,
          content: payload.content,
          parent_id: payload.parent_id,
        }
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lesson-discussions', lessonId] });
    },
  });

  return {
    discussions: listQuery.data || [],
    isLoading: listQuery.isLoading,
    refetch: listQuery.refetch,
    postDiscussion: createMutation.mutateAsync,
    isPending: createMutation.isPending,
  };
}
