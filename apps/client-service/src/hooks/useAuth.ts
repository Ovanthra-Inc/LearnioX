'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, requestData } from '@/lib/api';
import { API_ENDPOINTS } from '@/lib/api/endpoints';
import { useAppDispatch, useAppSelector } from '@/store/store';
import { setUser, setLoading, logout as logoutAction } from '@/store/slices/authSlice';
import { clearInstitutions } from '@/store/slices/institutionSlice';
import {
  UserProfile,
  TokenResponse,
  LoginPayload,
  SignupPayload,
  ForgotPasswordPayload,
  ResetPasswordPayload,
} from '@/types/auth';
import { useEffect } from 'react';

export function useAuth() {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { user, isAuthenticated, loading } = useAppSelector((state) => state.auth);

  // Fetch authenticated user profile using HttpOnly cookie or Bearer token
  const { data: profileData, isLoading: isProfileLoading, isError, error, refetch } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const profile = await requestData<UserProfile>(API_ENDPOINTS.AUTH.ME);
      if (!profile?.id) throw new Error('Invalid session response');
      return profile;
    },
    retry: false,
    staleTime: 1000 * 60 * 5, // 5 minutes cache
  });

  const status = (error as any)?.response?.status ?? (error as any)?.status;
  useEffect(() => {
    if (isError) {
      if (status === 401) {
        dispatch(logoutAction());
        dispatch(clearInstitutions());
        if (typeof window !== 'undefined') {
          localStorage.removeItem('learniox_active_institution_id');
        }
      } else {
        dispatch(setLoading(false));
      }
    } else if (profileData) {
      dispatch(setUser({ user: profileData }));
    }
  }, [profileData, isError, status, dispatch]);

  // Google OAuth URL fetcher
  const fetchGoogleAuthUrl = async (options?: {
    codeChallenge?: string;
    codeChallengeMethod?: string;
  }) => {
    const params = new URLSearchParams();
    if (options?.codeChallenge) {
      params.set('code_challenge', options.codeChallenge);
      params.set('code_challenge_method', options.codeChallengeMethod || 'S256');
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res: any = await apiClient.get(`${API_ENDPOINTS.AUTH.GOOGLE_AUTH}${qs}`);
    const url = res?.data?.url || res?.url || (typeof res === 'string' ? res : null);
    if (!url) {
      throw new Error(res?.message || 'Server did not return a valid Google authentication URL');
    }
    return url;
  };

  // Google Callback code exchange mutation (POST body keeps code/verifier out of URL logs)
  const loginWithCodeMutation = useMutation({
    mutationFn: async (
      input: string | { code: string; state?: string; codeVerifier?: string }
    ) => {
      const code = typeof input === 'string' ? input : input.code;
      const state = typeof input === 'string' ? undefined : input.state;
      const codeVerifier = typeof input === 'string' ? undefined : input.codeVerifier;
      const res: any = await apiClient.post(API_ENDPOINTS.AUTH.GOOGLE_CALLBACK, {
        code,
        state: state || undefined,
        code_verifier: codeVerifier || undefined,
      });
      const payload = res?.data || res;
      if (!payload?.access_token) {
        throw new Error(res?.message || 'Failed to exchange authorization code for session tokens');
      }
      return payload;
    },
    onSuccess: (data) => {
      if (data.user) {
        dispatch(setUser({ user: data.user }));
      }
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });

  // Email & Password Signup mutation
  const signupWithEmailMutation = useMutation({
    mutationFn: async (data: SignupPayload) => {
      const res: any = await apiClient.post(API_ENDPOINTS.AUTH.SIGNUP, data);
      return res?.data || res;
    },
    onSuccess: (data) => {
      if (data?.user) {
        dispatch(setUser({ user: data.user }));
      }
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });

  // Email & Password Login mutation
  const loginWithEmailMutation = useMutation({
    mutationFn: async (data: LoginPayload) => {
      const res: any = await apiClient.post(API_ENDPOINTS.AUTH.LOGIN, data);
      const payload = res?.data || res;
      if (!payload?.user && !payload?.access_token) {
        throw new Error(res?.message || 'Login failed');
      }
      return payload;
    },
    onSuccess: (data) => {
      if (data.user) {
        dispatch(setUser({ user: data.user }));
      }
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });

  // Email Verification mutation
  const verifyEmailMutation = useMutation({
    mutationFn: async (token: string) => {
      const res: any = await apiClient.post(
        `${API_ENDPOINTS.AUTH.VERIFY_EMAIL}?token=${encodeURIComponent(token)}`
      );
      return res?.data || res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });

  // Resend Email Verification mutation
  const resendVerificationMutation = useMutation({
    mutationFn: async (email: string) => {
      const res: any = await apiClient.post(
        `${API_ENDPOINTS.AUTH.RESEND_VERIFICATION}?email=${encodeURIComponent(email)}`
      );
      return res?.data || res;
    },
  });

  // Forgot Password mutation
  const forgotPasswordMutation = useMutation({
    mutationFn: async (email: string) => {
      const res: any = await apiClient.post(API_ENDPOINTS.AUTH.FORGOT_PASSWORD, { email });
      return res?.data || res;
    },
  });

  // Reset Password mutation
  const resetPasswordMutation = useMutation({
    mutationFn: async (data: ResetPasswordPayload) => {
      const res: any = await apiClient.post(API_ENDPOINTS.AUTH.RESET_PASSWORD, data);
      return res?.data || res;
    },
  });

  // Logout mutation
  const logoutMutation = useMutation({
    mutationFn: async () => {
      await queryClient.cancelQueries();
      await apiClient.post(API_ENDPOINTS.AUTH.LOGOUT, {}).catch(() => {});
    },
    onSettled: () => {
      dispatch(logoutAction());
      dispatch(clearInstitutions());
      if (typeof window !== 'undefined') {
        localStorage.removeItem('learniox_active_institution_id');
      }
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      });
      queryClient.setQueryData(['auth', 'me'], null);
    },
  });

  return {
    user,
    isAuthenticated,
    isLoading: loading || isProfileLoading,
    sessionUnavailable: isError && status !== 401,
    retrySession: refetch,
    fetchGoogleAuthUrl,
    loginWithCode: loginWithCodeMutation.mutateAsync,
    isLoggingIn: loginWithCodeMutation.isPending,
    signupWithEmail: signupWithEmailMutation.mutateAsync,
    isSigningUp: signupWithEmailMutation.isPending,
    loginWithEmail: loginWithEmailMutation.mutateAsync,
    isAuthenticating: loginWithEmailMutation.isPending,
    verifyEmail: verifyEmailMutation.mutateAsync,
    isVerifyingEmail: verifyEmailMutation.isPending,
    resendVerification: resendVerificationMutation.mutateAsync,
    isResendingVerification: resendVerificationMutation.isPending,
    forgotPassword: forgotPasswordMutation.mutateAsync,
    isSendingReset: forgotPasswordMutation.isPending,
    resetPassword: resetPasswordMutation.mutateAsync,
    isResettingPassword: resetPasswordMutation.isPending,
    logout: logoutMutation.mutateAsync,
  };
}
