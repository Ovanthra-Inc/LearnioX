'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { BrandLogo } from '@/components/layout/brand-logo';
import { NavUser } from '@/components/nav-user';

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
    <div className="min-h-svh flex flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border/80 bg-background/85 px-4 sm:px-6 backdrop-blur-md">
        <Link href="/" className="group flex items-center">
          <BrandLogo size="sm" />
        </Link>
        <NavUser />
      </header>
      <div className="flex-1 px-4 sm:px-6 py-10 sm:py-16">
        <main className="mx-auto max-w-lg space-y-5 rounded-xl border border-border/80 bg-card p-6 sm:p-8 shadow-sm">
          <h1 className="text-2xl font-bold tracking-tight">Team invitation</h1>
          {isLoading || code === undefined || invite.isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading invitation…</p>
            : !code ? <p role="alert" className="text-sm text-destructive">Invalid invitation link.</p>
            : !isAuthenticated ? <Link href={`/login?redirect=${encodeURIComponent(`/join-team#${code}`)}`} className="inline-block text-sm font-medium underline text-primary">Sign in with your invited email, then reopen this link.</Link>
            : join.isSuccess ? <p role="status" className="text-sm font-medium text-primary">You joined {invite.data?.institution_name}.</p>
            : invite.data?.status !== 'PENDING' ? <p role="alert" className="text-sm text-destructive">Invitation unavailable or expired.</p>
            : <>
              <button className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
                disabled={join.isPending} onClick={() => join.mutate()}>
                Join {invite.data.institution_name}
              </button>
              {join.isError && <p role="alert" className="text-sm text-destructive">Unable to join. Check the invited account and link.</p>}
            </>}
        </main>
      </div>
    </div>
  );
}
