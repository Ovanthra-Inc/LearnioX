'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';

export interface ExperimentAssignment {
  experiment_key: string;
  variant_id: string;
  payload: Record<string, any>;
  in_experiment: boolean;
}

export function useExperiment(experimentKey: string, tenantId?: string) {
  const hasLoggedExposure = useRef(false);

  const anonymousId = typeof window !== 'undefined' ? localStorage.getItem('learniox_anon_id') || undefined : undefined;

  const { data, isLoading, error } = useQuery({
    queryKey: ['experiment-assignment', experimentKey, anonymousId],
    queryFn: async () => {
      const params = anonymousId ? `?anonymous_id=${encodeURIComponent(anonymousId)}` : '';
      const res = await apiClient.get<any, ApiResponse<ExperimentAssignment>>(`/experiments/${experimentKey}/assignment${params}`);
      return res.data;
    },
    staleTime: 1000 * 60 * 30, // 30 minutes deterministic cache
  });

  const variantId = data?.variant_id || 'control';
  const payload = data?.payload || {};
  const inExperiment = data?.in_experiment ?? false;

  useEffect(() => {
    if (data && !hasLoggedExposure.current && typeof window !== 'undefined') {
      hasLoggedExposure.current = true;
      apiClient
        .post(`/experiments/${experimentKey}/exposure`, {
          variant_id: data.variant_id,
          anonymous_id: anonymousId,
          tenant_id: tenantId,
        })
        .catch(() => {
          // Non-blocking impression logging failure
        });
    }
  }, [data, experimentKey, anonymousId, tenantId]);

  return {
    variantId,
    payload,
    inExperiment,
    isLoading,
    error,
  };
}
