'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiResponse, apiClient, requestData } from '@/lib/api';

export interface CoursePurchaseRecord {
  purchase_id: string;
  user_id: string;
  course_id: string;
  payment_id?: string | null;
  amount: number | string;
  currency: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED' | string;
  created_at: string;
}

export interface MemberSubscriptionRecord {
  subscription_id: string;
  user_id: string;
  plan_id: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'PENDING' | string;
  started_at: string;
  expires_at?: string | null;
  cancelled_at?: string | null;
}

export interface PaymentDetailRecord {
  id: string;
  provider: string;
  provider_payment_id: string;
  amount: number | string;
  currency: string;
  status: string;
  payment_method: string;
  created_at: string;
}

export interface ManagedInstitutionRecord {
  id: string;
  name: string;
  slug: string;
  role?: string;
}

export const billingKeys = {
  all: ['billing'] as const,
  purchases: () => [...billingKeys.all, 'purchases'] as const,
  subscriptions: () => [...billingKeys.all, 'subscriptions'] as const,
  payment: (paymentId: string) => [...billingKeys.all, 'payment', paymentId] as const,
  myInstitutions: () => ['my-institutions'] as const,
};

export function useMyPurchases(enabled = true) {
  return useQuery<CoursePurchaseRecord[]>({
    queryKey: billingKeys.purchases(),
    queryFn: async () => {
      return (await requestData<CoursePurchaseRecord[]>('/users/me/purchases')) ?? [];
    },
    enabled,
    staleTime: 60_000,
  });
}

export function useMyMemberSubscriptions(enabled = true) {
  return useQuery<MemberSubscriptionRecord[]>({
    queryKey: billingKeys.subscriptions(),
    queryFn: async () => {
      return (await requestData<MemberSubscriptionRecord[]>('/users/me/subscriptions')) ?? [];
    },
    enabled,
    staleTime: 60_000,
  });
}

export function useCancelMemberSubscription() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, string>({
    mutationFn: async (subscriptionId) => {
      const envelope = await apiClient.delete<unknown, ApiResponse<null>>(
        `/subscriptions/${subscriptionId}`
      );
      if (!envelope.success) {
        throw new Error(envelope.message || 'Could not cancel subscription');
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.subscriptions() });
    },
  });
}

export function usePaymentDetail(paymentId?: string | null) {
  return useQuery<PaymentDetailRecord>({
    queryKey: billingKeys.payment(paymentId ?? ''),
    queryFn: async () => {
      return requestData<PaymentDetailRecord>(`/payments/${paymentId}`);
    },
    enabled: Boolean(paymentId),
    staleTime: 5 * 60_000,
  });
}

export function useMyInstitutionsForBilling(enabled = true) {
  return useQuery<ManagedInstitutionRecord[]>({
    queryKey: billingKeys.myInstitutions(),
    queryFn: async () => {
      const data = await requestData<
        ManagedInstitutionRecord[] | { items?: ManagedInstitutionRecord[] }
      >('/institutions/my');
      if (Array.isArray(data)) return data;
      return data?.items ?? [];
    },
    enabled,
    staleTime: 60_000,
  });
}
