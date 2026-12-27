'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

type Invite = { institution_name: string; institution_id: string; status: string };

export default function JoinTeam() {
  const { isAuthenticated, isLoading } = useAuth();
  const [code, setCode] = useState<string>();
  useEffect(() => {
    const value = window.location.hash.slice(1);
    setCode(/^[\w-]{43}$/.test(value) ? value : '');
  }, []);
  const invite = useQuery({
    queryKey: ['team-invite', code],
    enabled: !!code && isAuthenticated,
    retry: false,
    gcTime: 0,
    queryFn: async () => (await apiClient.get<unknown, ApiResponse<Invite>>(`/invites/${code}`)).data,
  });
  const join = useMutation({
    mutationFn: () => apiClient.post(`/invites/${code}/accept`, {}),
    onSuccess: () => window.history.replaceState(window.history.state, '', '/join-team'),
  });
  return (
    <main className="mx-auto max-w-lg space-y-5 p-8">
      <h1 className="text-2xl font-bold">Team invitation</h1>
      {isLoading || code === undefined || invite.isLoading ? <p role="status">Loading invitation…</p>
        : !code ? <p role="alert">Invalid invitation link.</p>
        : !isAuthenticated ? <Link href={`/login?redirect=${encodeURIComponent(`/join-team#${code}`)}`} className="underline text-primary">Sign in with your invited email, then reopen this link.</Link>
        : join.isSuccess ? <p role="status">You joined {invite.data?.institution_name}.</p>
        : invite.data?.status !== 'PENDING' ? <p role="alert">Invitation unavailable or expired.</p>
        : <>
          <button className="rounded-xl bg-primary px-5 py-3 text-primary-foreground"
            disabled={join.isPending} onClick={() => join.mutate()}>
            Join {invite.data.institution_name}
          </button>
          {join.isError && <p role="alert">Unable to join. Check the invited account and link.</p>}
        </>}
    </main>
  );
}
