'use client';

import React, { useState, useEffect, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiResponse, requestData } from '@/lib/api';
import { useAppDispatch } from '@/store/store';
import { setActiveInstitution } from '@/store/slices/institutionSlice';
import { toast } from 'sonner';
import {
  Building2,
  Users,
  BookOpen,
  Settings,
  Plus,
  ExternalLink,
  Shield,
  Award,
  BarChart3,
  Loader2,
  ArrowLeft,
  Search,
  Mail,
  UserPlus,
  Globe,
  Sparkles,
  MessagesSquare,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  Trash2,
  Radio,
  Lock,
  Crown,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar';
import { InstitutionSidebar } from '@/components/institution/institution-sidebar';
import { InstitutionNavbar } from '@/components/institution/institution-navbar';
const DiscordCommunityView = dynamic(
  () => import('@/components/institution/discord-community-view').then((m) => m.DiscordCommunityView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
        Loading community workspace…
      </div>
    ),
  }
);
const YouTubeStudioView = dynamic(
  () => import('@/components/institution/studio/youtube-studio-view').then((m) => m.YouTubeStudioView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
        Loading creator studio…
      </div>
    ),
  }
);
const InstitutionAnalyticsView = dynamic(
  () => import('@/components/institution/studio/institution-analytics-view').then((m) => m.InstitutionAnalyticsView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
        Loading analytics…
      </div>
    ),
  }
);
import { useAuth } from '@/hooks/useAuth';
import { useStudioMembershipPlans, useSubscribeMembershipPlan } from '@/hooks/useStudio';
import { cn } from '@/lib/utils';

function InstitutionAdminContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const institutionId = (params?.id as string) || '650df5bf-a541-40e6-91bc-a5b09a1daadc';

  const tabParam = searchParams.get('tab') as 'overview' | 'analytics' | 'members' | 'courses' | 'community' | 'settings' | null;
  const isSetupAgentRequested = searchParams.get('setupAgent') === 'true';
  const studioTabParam = searchParams.get('studioTab');
  const requestedTier = searchParams.get('tier');

  const [activeTab, setActiveTab] = useState<'overview' | 'analytics' | 'members' | 'courses' | 'community' | 'settings'>(
    tabParam && ['overview', 'analytics', 'members', 'courses', 'community', 'settings'].includes(tabParam)
      ? tabParam
      : (isSetupAgentRequested ? 'courses' : 'overview')
  );
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [isInviteOpen, setIsInviteOpen] = useState(false);

  useEffect(() => {
    if (tabParam && ['overview', 'analytics', 'members', 'courses', 'community', 'settings'].includes(tabParam)) {
      setActiveTab(tabParam);
    } else if (isSetupAgentRequested) {
      setActiveTab('courses');
    }
  }, [tabParam, isSetupAgentRequested]);


  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.replace(`/login?redirect=${encodeURIComponent(`/institution/${institutionId}`)}`);
    }
  }, [isAuthLoading, isAuthenticated, router, institutionId]);

  // 1. Fetch Institution Details
  const { data: instData, isLoading: isInstLoading, refetch: retryInstitution } = useQuery({
    queryKey: ['institution-detail', institutionId, user?.id],
    queryFn: () => requestData<{ id: string; name: string; slug: string; owner_id: string; user_role?: string; role?: string; logo_url?: string; description?: string; tagline?: string }>(`/institutions/${institutionId}`),
    enabled: isAuthenticated && Boolean(institutionId),
    retry: false,
  });

  const [profileName, setProfileName] = useState('');
  const [profileSlug, setProfileSlug] = useState('');
  const [profileDescription, setProfileDescription] = useState('');

  useEffect(() => {
    if (!instData) return;
    setProfileName(instData.name || '');
    setProfileSlug(instData.slug || '');
    setProfileDescription(instData.description || '');
  }, [instData]);

  const updateInstitutionProfileMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.patch<any, ApiResponse<any>>(`/institutions/${institutionId}`, {
        name: profileName.trim(),
        slug: profileSlug.trim(),
        description: profileDescription.trim(),
      });
      return response.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['institution-detail', institutionId, user?.id] });
      toast.success('Institution profile saved.');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || error?.message || 'Could not save institution profile.');
    },
  });

  useEffect(() => {
    if (!instData || studioTabParam !== 'billing' || !requestedTier) return;
    router.replace(`/institution/${institutionId}?tab=courses`);
  }, [instData, studioTabParam, requestedTier, router, institutionId]);

  const institutionModulesQuery = useQuery({
    queryKey: ['institution-modules', institutionId],
    queryFn: async () => {
      const response = await apiClient.get<any, ApiResponse<any[]>>(`/institutions/${institutionId}/modules`);
      return Array.isArray(response.data) ? response.data : [];
    },
    enabled: Boolean(institutionId),
  });

  const updateModuleActivationMutation = useMutation({
    mutationFn: async ({ moduleId, enabled }: { moduleId: string; enabled: boolean }) => {
      const response = await apiClient.put<any, ApiResponse<any>>(
        `/institutions/${institutionId}/modules/${moduleId}`,
        { enabled },
      );
      return response.data;
    },
    onSuccess: (modules) => {
      queryClient.setQueryData(['institution-modules', institutionId], modules);
      const aiModule = modules?.find((module: any) => module.id === 'ai.learning');
      toast.success(aiModule?.is_enabled ? 'AI features enabled for this institution.' : 'AI features disabled for this institution.');
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Could not update AI settings.');
    },
  });

  // 2. Fetch Statistics
  const { data: stats } = useQuery({
    queryKey: ['institution-stats', institutionId, user?.id],
    queryFn: () => requestData<{ total_courses: number; total_students: number; total_instructors: number; average_rating: number }>(`/institutions/${institutionId}/statistics`),
    enabled: isAuthenticated && Boolean(institutionId),
    retry: false,
  });


  // 3. Fetch Members
  const { data: membersData, isLoading: isMembersLoading, isError: membersFailed } = useQuery({
    queryKey: ['institution-members', institutionId, user?.id],
    queryFn: () => requestData<{ items: { id: string; name: string; email: string; status: string; role?: string }[] }>(`/institutions/${institutionId}/members?limit=50`),
    enabled: isAuthenticated && Boolean(institutionId),
    retry: false,
  });

  // 4. Fetch Courses
  const { data: coursesData, isError: coursesFailed } = useQuery({
    queryKey: ['institution-courses', institutionId, user?.id],
    queryFn: () => requestData<{ items: any[] }>(`/courses?institution=${institutionId}&page=1&limit=50&status=ALL&visibility=ALL`),
    enabled: isAuthenticated && Boolean(institutionId),
    retry: false,
  });

  // 4. Fetch Institution Membership Plans & Subscription Mutation
  const { data: membershipPlans = [] } = useStudioMembershipPlans(institutionId);
  const subscribePlanMutation = useSubscribeMembershipPlan();
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null);

  // Invite Member Mutation
  const inviteMutation = useMutation({
    mutationFn: async (payload: { email: string }) => {
      const res = await apiClient.post<any, ApiResponse<any>>(
        `/institutions/${institutionId}/members/invite`,
        {
          email: payload.email.trim(),
          message: `Join ${instData?.name || 'our institution'} team on LearnioX`,
        }
      );
      if (!res.data?.invite_token) throw new Error('Invitation link unavailable');
      return res.data.invite_token;
    },
    onSuccess: token => {
      setInviteLink(`${window.location.origin}/join-team#${token}`);
      setInviteEmail('');
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to create invitation';
      toast.error(`Invitation failed: ${msg}`);
    },
  });

  const currentUserRole = (instData?.user_role || instData?.role ||
    (user?.id && user.id === instData?.owner_id ? 'OWNER' : 'MEMBER')).toUpperCase();

  // Set active institution in Redux store
  useEffect(() => {
    if (instData) {
      localStorage.setItem('learniox_active_institution_id', instData.id);
      dispatch(
        setActiveInstitution({
          id: instData.id,
          name: instData.name,
          slug: instData.slug,
          logo_url: instData.logo_url,
          role: currentUserRole,
        })
      );
    }
  }, [instData, currentUserRole, dispatch]);

  const inst = instData;
  const members = membersData?.items || [];
  const courses = coursesData?.items || [];

  // RBAC Role Resolution
  const isAdminOrOwner = ['OWNER', 'ADMIN'].includes(currentUserRole);

  const getTabTitle = () => {
    switch (activeTab) {
      case 'overview':
        return 'Overview';
      case 'analytics':
        return 'Product Analytics & Learning Outcomes';
      case 'courses':
        return 'Course Studio';
      case 'members':
        return 'Team & Members';
      case 'community':
        return 'Community Channels';
      case 'settings':
        return 'Settings & Branding';
      default:
        return 'Studio';
    }
  };


  if (isAuthLoading || !isAuthenticated || isInstLoading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!inst) {
    return (
      <main role="alert" className="grid min-h-svh place-content-center gap-3 text-center">
        <p>Unable to load this institution.</p>
        <button className="underline" onClick={() => void retryInstitution()}>Retry</button>
      </main>
    );
  }

  return (
    <SidebarProvider>
      {coursesFailed && activeTab === 'courses' && <p role="alert">Unable to load courses.</p>}
      {/* 1. DEDICATED INSTITUTION SIDEBAR WITH MULTI-ORG SWITCHER */}
      <InstitutionSidebar
        institution={{
          id: inst.id,
          name: inst.name,
          slug: inst.slug,
          logo_url: inst.logo_url,
          role: currentUserRole,
        }}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      {/* 2. MAIN WORKSPACE INSET & TOP NAVBAR */}
      <SidebarInset className="relative flex min-h-svh flex-1 flex-col min-w-0 max-w-full overflow-hidden bg-background text-foreground">
        
        {/* Top Navbar */}
        <InstitutionNavbar
          institution={{
            id: inst.id,
            name: inst.name,
            slug: inst.slug,
            role: currentUserRole,
          }}
          activeTabTitle={getTabTitle()}
          isAdminOrOwner={isAdminOrOwner}
          onInviteClick={() => { setInviteLink(''); setIsInviteOpen(true); }}
        />

        {/* Content Area */}
        {activeTab === 'community' ? (
          /* FULL-HEIGHT EDGE-TO-EDGE DISCORD WORKSPACE */
          <DiscordCommunityView
            institution={{
              id: inst.id,
              name: inst.name,
              slug: inst.slug,
              logo_url: inst.logo_url,
              role: currentUserRole,
            }}
            courses={courses}
          />
        ) : (
          <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-4 space-y-4">
            
            {/* ========================================================================= */}
            {/* TAB 1: OVERVIEW & ANALYTICS                                               */}
            {/* ========================================================================= */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Metrics Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="text-xs font-semibold">Total Courses</span>
                      <BookOpen className="size-4 text-primary" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-foreground font-sans">
                      {stats?.total_courses ?? '—'}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="text-xs font-semibold">Enrolled Students</span>
                      <Users className="size-4 text-emerald-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-foreground font-sans">
                      {stats?.total_students?.toLocaleString() ?? '—'}
                    </div>
                    <p className="text-[11px] text-muted-foreground">Across all curricula tracks</p>
                  </div>

                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="text-xs font-semibold">Faculty & TAs</span>
                      <Shield className="size-4 text-purple-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-foreground font-sans">
                      {stats?.total_instructors ?? '—'}
                    </div>
                    <p className="text-[11px] text-muted-foreground">Verified educators</p>
                  </div>

                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="text-xs font-semibold">Average Rating</span>
                      <Award className="size-4 text-amber-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-foreground font-sans">
                      {stats?.average_rating ? `${Number(stats.average_rating).toFixed(1)} ★` : '—'}
                    </div>

                    <p className="text-[11px] text-muted-foreground">From verified reviews</p>
                  </div>
                </div>

                {/* Quick Setup Checklist & Recent Activity */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-foreground font-sans flex items-center gap-2">
                      <CheckCircle2 className="size-4 text-primary" />
                      <span>Institution Setup Checklist</span>
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-background border border-border/60">
                        <span className="font-medium text-foreground">1. Custom Branding & Logo Configured</span>
                        <span className="text-emerald-500 font-bold text-[11px]">Completed</span>
                      </div>
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-background border border-border/60">
                        <span className="font-medium text-foreground">2. Course Community Channels Linked</span>
                        <span className="text-emerald-500 font-bold text-[11px]">Active (3 Channels)</span>
                      </div>
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-background border border-border/60">
                        <span className="font-medium text-foreground">3. RBAC Roles & Faculty Assigned</span>
                        <span className="text-emerald-500 font-bold text-[11px]">Verified</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-foreground font-sans flex items-center gap-2">
                      <Clock className="size-4 text-primary" />
                      <span>Recent Institution Activity</span>
                    </h3>
                    <div className="space-y-2 text-xs text-muted-foreground">
                      <p className="p-2.5 rounded-xl bg-background border border-border/60">
                        • <strong className="text-foreground">Dr. Sarah Chen</strong> published Module 4 Docker Compose templates in Full-Stack Microservices.
                      </p>
                      <p className="p-2.5 rounded-xl bg-background border border-border/60">
                        • <strong className="text-foreground">Alex Rivera</strong> launched new live discussion in Applied AI & RAG Community Hub.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Academy All-Access Membership Tiers */}
                {membershipPlans && membershipPlans.length > 0 && (
                  <div className="rounded-2xl border border-purple-500/30 bg-purple-500/5 p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-black text-foreground font-sans flex items-center gap-2">
                          <Crown className="size-5 text-purple-400" />
                          <span>All-Access Academy Membership Passes</span>
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Subscribe to unlock full access to all curricula tracks, Discord mastermind rooms, and live office hours.
                        </p>
                      </div>
                      <span className="rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/30 px-3 py-1 text-xs font-bold uppercase tracking-wider self-start sm:self-auto">
                        Patreon Model
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                      {membershipPlans.map((plan) => (
                        <div
                          key={plan.id}
                          className="rounded-xl border border-border/80 bg-card p-5 space-y-4 flex flex-col justify-between shadow-xs hover:border-purple-500/50 transition-colors"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black uppercase tracking-wider text-purple-400">{plan.name}</span>
                              <span className="text-[10px] font-bold text-muted-foreground uppercase">{plan.billing_cycle}</span>
                            </div>
                            <div className="text-2xl font-black text-foreground font-sans">
                              ₹{Number(plan.price).toLocaleString()}
                              <span className="text-xs font-normal text-muted-foreground ml-1">
                                / {plan.billing_cycle === 'MONTHLY' ? 'month' : plan.billing_cycle === 'YEARLY' ? 'year' : 'lifetime'}
                              </span>
                            </div>
                            {plan.description && (
                              <p className="text-xs text-muted-foreground line-clamp-2">{plan.description}</p>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={subscribingPlanId === plan.id || subscribePlanMutation.isPending}
                            onClick={async () => {
                              try {
                                setSubscribingPlanId(plan.id);
                                await subscribePlanMutation.mutateAsync({ planId: plan.id });
                                toast.success(`Subscribed to ${plan.name}! All academy courses are now unlocked in your dashboard.`);
                              } catch (err: any) {
                                toast.error(err?.response?.data?.message || 'Subscription failed. Please check payment method.');
                              } finally {
                                setSubscribingPlanId(null);
                              }
                            }}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white py-2 px-3 text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-xs active:scale-98"
                          >
                            {subscribingPlanId === plan.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Crown className="size-3.5" />
                            )}
                            <span>Join Academy Pass</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ========================================================================= */}
            {/* TAB 2: PRODUCT ANALYTICS & LEARNING OUTCOMES SCORECARD                   */}
            {/* ========================================================================= */}
            {activeTab === 'analytics' && (
              <InstitutionAnalyticsView institutionId={inst.id} />
            )}

            {/* ========================================================================= */}
            {/* TAB 3: COURSE STUDIO & CURRICULUM (YOUTUBE STUDIO CREATOR COCKPIT)        */}
            {/* ========================================================================= */}
            {activeTab === 'courses' && (

              <YouTubeStudioView
                institution={{
                  id: inst.id,
                  name: inst.name,
                  slug: inst.slug,
                  role: currentUserRole,
                }}
                courses={courses}
                onCoursesChanged={() => queryClient.invalidateQueries({ queryKey: ['institution-courses', institutionId, user?.id] })}
                initialOpenSetupAgent={isSetupAgentRequested}
                initialStudioTab={studioTabParam === 'billing' ? 'billing' : undefined}
                initialPlanCode={requestedTier ?? undefined}
              />
            )}

            {/* ========================================================================= */}
            {/* TAB 3: TEAM & MEMBERS                                                     */}
            {/* ========================================================================= */}
            {activeTab === 'members' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-foreground font-sans">Institution Faculty & Staff</h3>
                    <p className="text-xs text-muted-foreground">Manage RBAC roles and send invitations to educators</p>
                  </div>
                  {isAdminOrOwner && (
                    <button
                      type="button"
                      onClick={() => { setInviteLink(''); setIsInviteOpen(true); }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors cursor-pointer"
                    >
                      <UserPlus className="size-3.5" />
                      <span>Invite Member</span>
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-border/80 bg-card overflow-hidden divide-y divide-border/60">
                  {membersFailed && <p role="alert">Unable to load members.</p>}
                  {isMembersLoading && <p>Loading members…</p>}
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between p-3.5 text-xs">
                      <div className="flex items-center gap-3">
                        <div className="flex size-8 items-center justify-center rounded-full bg-secondary font-bold text-foreground">
                          {m.name?.slice(0, 2).toUpperCase() || 'U'}
                        </div>
                        <div>
                          <div className="font-bold text-foreground">{m.name || 'Faculty Member'}</div>
                          <div className="text-[11px] text-muted-foreground">{m.email}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'rounded-md px-2 py-0.5 text-[10px] font-bold uppercase',
                            m.role === 'OWNER'
                              ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20'
                              : m.role === 'INSTRUCTOR'
                              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                              : 'bg-secondary text-muted-foreground border border-border'
                          )}
                        >
                          {m.role ?? m.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* TAB 5: SETTINGS & BRANDING                                                */}
            {/* ========================================================================= */}
            {activeTab === 'settings' && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-border/80 bg-card p-6 space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-foreground font-sans">Product Modules</h3>
                    <p className="mt-1 text-xs text-muted-foreground">Review this institution’s module lineup. Activation changes are enforced across services as each module becomes configurable.</p>
                  </div>
                  {institutionModulesQuery.data?.map((module: any) => (
                    <div key={module.id} className="flex items-center justify-between gap-4 rounded-xl border border-border/70 p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="text-sm font-semibold text-foreground">{module.name}</div>
                          {!module.tenant_configurable && <Lock className="size-3.5 text-muted-foreground" aria-label="Activation control unavailable" />}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">{module.description}</div>
                        <div className="mt-2 text-[11px] text-muted-foreground">
                          {module.is_enabled ? 'Enabled' : 'Disabled'} · {module.version}
                          {module.dependencies?.length ? ` · Requires ${module.dependencies.join(', ')}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label={`${module.is_enabled ? 'Disable' : 'Enable'} ${module.name}`}
                        aria-checked={Boolean(module.is_enabled)}
                        disabled={!institutionModulesQuery.isSuccess || updateModuleActivationMutation.isPending || !isAdminOrOwner || !module.tenant_configurable}
                        onClick={() => updateModuleActivationMutation.mutate({ moduleId: module.id, enabled: !module.is_enabled })}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${module.is_enabled ? 'bg-primary' : 'bg-muted'}`}
                      >
                        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-transform ${module.is_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                    </div>
                  ))}
                  {!isAdminOrOwner && <p className="text-xs text-muted-foreground">Institution administrators with settings permission can change configurable modules.</p>}
                  {institutionModulesQuery.isError && <p className="text-xs text-destructive">Could not load institution modules.</p>}
                </div>
                <div className="rounded-2xl border border-border/80 bg-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-foreground font-sans">Institution Profile & Branding</h3>
                  
                  <div className="space-y-3 text-xs">
                    <div className="space-y-1">
                      <label className="font-bold text-foreground">Institution Name</label>
                      <input
                        type="text"
                        value={profileName}
                        onChange={(event) => setProfileName(event.target.value)}
                        disabled={user?.id !== inst.owner_id}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-bold text-foreground">Custom Subdomain / Slug</label>
                      <input
                        type="text"
                        value={profileSlug}
                        onChange={(event) => setProfileSlug(event.target.value)}
                        disabled={user?.id !== inst.owner_id}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground font-mono outline-none focus:border-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-bold text-foreground">Description & Tagline</label>
                      <textarea
                        rows={3}
                        value={profileDescription}
                        onChange={(event) => setProfileDescription(event.target.value)}
                        disabled={user?.id !== inst.owner_id}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    {user?.id !== inst.owner_id && <p className="text-xs text-muted-foreground">Only the institution owner can update its profile.</p>}

                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => updateInstitutionProfileMutation.mutate()}
                        disabled={user?.id !== inst.owner_id || updateInstitutionProfileMutation.isPending || !profileName.trim() || !profileSlug.trim()}
                        className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                      >
                        {updateInstitutionProfileMutation.isPending ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* ========================================================================= */}
        {/* INVITE TEAM MEMBER MODAL                                                  */}
        {/* ========================================================================= */}
        {isInviteOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={() => setIsInviteOpen(false)} />
            <div className="relative z-50 w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 animate-in zoom-in-95">
              <div className="flex items-center gap-2">
                <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <UserPlus className="size-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground font-sans">Invite Team Member</h3>
                  <p className="text-xs text-muted-foreground">Invite a member to {inst.name}. No teaching or admin permissions are granted.</p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-foreground">Email Address</label>
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@institution.edu"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-primary font-sans"
                  />
                </div>

                {inviteLink && (
                  <label className="block">Share this private link with the invited person
                    <input className="mt-2 w-full rounded border bg-background p-2" readOnly
                      value={inviteLink} onFocus={e => e.target.select()} />
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsInviteOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer"
                >
                  {inviteLink ? "Done" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => inviteMutation.mutate({ email: inviteEmail })}
                  disabled={!!inviteLink || !inviteEmail.trim() || inviteMutation.isPending}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 cursor-pointer disabled:opacity-40"
                >
                  {inviteMutation.isPending ? 'Creating…' : 'Create invitation link'}
                </button>
              </div>
            </div>
          </div>
        )}

      </SidebarInset>
    </SidebarProvider>
  );
}

export default function InstitutionAdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center bg-background">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <InstitutionAdminContent />
    </Suspense>
  );
}
