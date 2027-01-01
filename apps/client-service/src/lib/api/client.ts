import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { ApiResponse } from '@/types/auth';
import { API_ENDPOINTS } from './endpoints';

export const getApiBaseUrl = (): string => {
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL;
  }
  if (typeof window !== 'undefined') {
    if (window.location.port === '3000') {
      return `${window.location.protocol}//${window.location.hostname}/api/v1`;
    }
    return '/api/v1';
  }
  return process.env.INTERNAL_API_URL || 'http://localhost/api/v1';
};

export const apiClient: AxiosInstance = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  withCredentials: true, // Enables automatic HttpOnly dual-cookie credentials
});

const getCookieValue = (name: string): string | null => {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

// Interceptor 1: Attach X-Institution-ID and CSRF token (auth uses HttpOnly cookies)
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    config.baseURL = getApiBaseUrl();
    if (typeof window !== 'undefined') {
      const institutionId = localStorage.getItem('learniox_active_institution_id');
      if (institutionId && config.headers) {
        config.headers['X-Institution-ID'] = institutionId;
      }
      const method = (config.method || 'get').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && config.headers) {
        const csrf = getCookieValue('csrf_token');
        if (csrf) {
          config.headers['X-CSRF-Token'] = csrf;
        }
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor 2: Automatic 401 Token Refresh & Mutex Queue
let isRefreshing = false;
let failedQueue: Array<{ resolve: () => void; reject: (err: any) => void }> = [];

const processQueue = (error: any) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve();
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response.data, // Unwraps outer Axios response to APIResponse<T>
  async (error: AxiosError<ApiResponse>) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

    const isAuthEndpoint =
      originalRequest?.url?.includes('/auth/me') ||
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/signup') ||
      originalRequest?.url?.includes('/auth/logout') ||
      originalRequest?.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint && typeof window !== 'undefined') {
      if (isRefreshing) {
        return new Promise<void>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(() => apiClient(originalRequest));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const csrf = getCookieValue('csrf_token');
        await axios.post<ApiResponse<{ access_token?: string; refresh_token?: string }>>(
          `${getApiBaseUrl()}${API_ENDPOINTS.AUTH.REFRESH}`,
          {},
          {
            withCredentials: true,
            headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
          }
        );

        processQueue(null);
        return apiClient(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr);
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    if (error.response?.data && typeof error.response.data === 'object') {
      const data = error.response.data as Record<string, any>;
      const message =
        (typeof data.message === 'string' && data.message) ||
        (typeof data.detail === 'string' && data.detail) ||
        error.message ||
        'Request failed';
      const enriched = Object.assign(new Error(message), data, {
        status: error.response.status,
        response: error.response,
      });
      return Promise.reject(enriched);
    }

    return Promise.reject(error);
  }
);
