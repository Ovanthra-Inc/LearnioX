'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { requestData } from '@/lib/api';
import {
  PlatformPlan,
  TenantSubscriptionOverview,
  SubscriptionCheckoutRequest,
  SubscriptionCheckoutResponse,
  SubscriptionPaymentVerificationRequest,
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
      return (await requestData<PlatformPlan[]>('/plans')) ?? [];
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
      return requestData<TenantSubscriptionOverview>(
        `/institutions/${institutionId}/subscription`
      );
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
      return requestData<SubscriptionCheckoutResponse>(
        `/institutions/${institutionId}/subscription/checkout`,
        { method: 'POST', data: payload }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: subscriptionKeys.institution(institutionId),
      });
    },
  });
}

export function useVerifySubscriptionPayment(institutionId: string) {
  const queryClient = useQueryClient();

  return useMutation<SubscriptionCheckoutResponse, Error, SubscriptionPaymentVerificationRequest>({
    mutationFn: async ({ payment_id, ...verification }) => {
      return requestData<SubscriptionCheckoutResponse>(
        `/institutions/${institutionId}/subscription/payments/${payment_id}/verifications`,
        { method: 'POST', data: verification }
      );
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
      return requestData<PlatformSubscription>(
        `/institutions/${institutionId}/subscription/cancel`,
        { method: 'POST', data: payload }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: subscriptionKeys.institution(institutionId),
      });
    },
  });
}
