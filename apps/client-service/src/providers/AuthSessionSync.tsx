'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { requestData } from '@/lib/api';
import { API_ENDPOINTS } from '@/lib/api/endpoints';
import { useAppDispatch, useAppSelector } from '@/store/store';
import { setUser, setLoading, logout as logoutAction } from '@/store/slices/authSlice';
import { clearInstitutions } from '@/store/slices/institutionSlice';
import type { UserProfile } from '@/types/auth';

/**
 * Single centralized bridge syncing React Query's `['auth', 'me']` session
 * into Redux so individual `useAuth()` consumers don't duplicate dispatch effects.
 */
export function AuthSessionSync() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.user);
  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated);

  const { data: profileData, isError, error } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const profile = await requestData<UserProfile>(API_ENDPOINTS.AUTH.ME);
      if (!profile?.id) throw new Error('Invalid session response');
      return profile;
    },
    retry: false,
    staleTime: 1000 * 60 * 5,
  });

  const status = (error as { response?: { status?: number }; status?: number })?.response?.status
    ?? (error as { status?: number })?.status;

  useEffect(() => {
    if (isError) {
      if (status === 401) {
        if (isAuthenticated || currentUser !== null) {
          dispatch(logoutAction());
          dispatch(clearInstitutions());
        } else {
          dispatch(setLoading(false));
        }
        if (typeof window !== 'undefined') {
          localStorage.removeItem('learniox_active_institution_id');
        }
      } else {
        dispatch(setLoading(false));
      }
      return;
    }

    if (profileData && (!isAuthenticated || currentUser?.id !== profileData.id || currentUser !== profileData)) {
      dispatch(setUser({ user: profileData }));
    }
  }, [profileData, isError, status, dispatch, currentUser, isAuthenticated]);

  return null;
}
