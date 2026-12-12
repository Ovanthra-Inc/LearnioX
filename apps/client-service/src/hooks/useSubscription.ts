'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import {
  PlatformPlan,
  TenantSubscriptionOverview,
  SubscriptionCheckoutRequest,
  SubscriptionCheckoutResponse,
  PlatformSubscription,
} from '@/types/subscription';

export const subscriptionKeys = {
  all: ['subscription'] as const,
  plans: () => [...subscriptionKeys.all, 'plans'] as const,
  institution: (id: string) => [...subscriptionKeys.all, 'institution', id] as const,
};

/**
 * Fetch public catalog of platform subscription plans.
 */
export function usePlatformPlans() {
  return useQuery<PlatformPlan[]>({
    queryKey: subscriptionKeys.plans(),
    queryFn: async () => {
      const res = await apiClient.get<unknown, ApiResponse<PlatformPlan[]>>('/plans');
      return res.data ?? [];
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

/**
 * Fetch current subscription status, usage quotas, and consumed metrics for an institution.
 */
export function useInstitutionSubscription(institutionId?: string) {
  return useQuery<TenantSubscriptionOverview>({
    queryKey: subscriptionKeys.institution(institutionId ?? ''),
    queryFn: async () => {
      if (!institutionId) throw new Error('Institution ID is required');
      const res = await apiClient.get<unknown, ApiResponse<TenantSubscriptionOverview>>(
        `/institutions/${institutionId}/subscription`
      );
      return res.data;
    },
    enabled: Boolean(institutionId),
    staleTime: 60 * 1000, // 1 minute
  });
}

/**
 * Mutation to upgrade or checkout a subscription plan.
 */
export function useCheckoutSubscription(institutionId: string) {
  const queryClient = useQueryClient();

  return useMutation<SubscriptionCheckoutResponse, Error, SubscriptionCheckoutRequest>({
    mutationFn: async (payload) => {
      const res = await apiClient.post<unknown, ApiResponse<SubscriptionCheckoutResponse>>(
        `/institutions/${institutionId}/subscription/checkout`,
        payload
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: subscriptionKeys.institution(institutionId),
      });
    },
  });
}

/**
 * Mutation to cancel subscription.
 */
export function useCancelSubscription(institutionId: string) {
  const queryClient = useQueryClient();

  return useMutation<PlatformSubscription, Error, { immediate?: boolean; reason?: string }>({
    mutationFn: async (payload) => {
      const res = await apiClient.post<unknown, ApiResponse<PlatformSubscription>>(
        `/institutions/${institutionId}/subscription/cancel`,
        payload
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: subscriptionKeys.institution(institutionId),
      });
    },
  });
}
