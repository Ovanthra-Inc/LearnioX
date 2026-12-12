export { apiClient, getApiBaseUrl } from './api/client';
export { API_ENDPOINTS } from './api/endpoints';
export type { ApiResponse, UserProfile, TokenResponse, RefreshResponse, LoginPayload, SignupPayload } from '@/types/auth';

import { apiClient } from './api/client';
import type { ApiResponse } from '@/types/auth';

// The Axios interceptor returns the API envelope, not an AxiosResponse.
export async function requestData<T>(url: string, options: { method?: 'GET' | 'POST'; data?: unknown } = {}): Promise<T> {
  const envelope = await apiClient.request<unknown, ApiResponse<T>>({ url, ...options });
  if (!envelope.success) {
    throw new Error(envelope.message || 'The request failed');
  }
  return envelope.data;
}
