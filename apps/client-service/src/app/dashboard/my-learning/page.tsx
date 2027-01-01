'use client';

/**
 * /dashboard/my-learning — Learner Command Center
 *
 * Wires:
 *   - GET /users/me/enrollments?include_progress=true → enrolled courses
 *   - GET /certificates/me                      → earned certificates
 *   - GET /users/me/continue-learning                 → resume learning
 *
 * Shows: Continue watching, enrolled courses with progress, and earned certificates.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useMyEnrollments } from '@/hooks/useCourses';
import { useCourseCertificate, useMyCertificates } from '@/hooks/useBookmarks';
import { AppSidebar } from '@/components/app-sidebar';
import { AppTopBar } from '@/components/layout/app-top-bar';
import { AppImage } from '@/components/ui/app-image';
import { NavUser } from '@/components/nav-user';
import { NotificationBell } from '@/components/layout/notification-bell';
import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar';
import {
  BookOpen,
  Award,
  Clock,
  CheckCircle2,
  Play,
  Loader2,
  ArrowRight,
  GraduationCap,
  Compass,
  TrendingUp,
  ExternalLink,
  Download,
  Share2,
  Sparkles,
  Star,
} from 'lucide-react';
import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Inline Certificate Card
// ---------------------------------------------------------------------------
function CertificateCard({ cert }: { cert: any }) {
  return (
    <div className="group relative flex flex-col gap-3 rounded-xl border border-border bg-gradient-to-br from-card to-amber-500/5 p-4 hover:border-amber-500/40 transition-all shadow-xs hover:shadow-sm">
      {/* Decoration */}
      <div className="absolute top-0 right-0 size-16 rounded-br-xl overflow-hidden opacity-10">
        <div className="absolute inset-0 bg-gradient-to-br from-amber-400 to-yellow-600" />
      </div>

      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20">
          <Award className="size-5 text-amber-500" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black text-foreground truncate">
            {cert.course_title || 'Course Certificate'}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            Issued {cert.issued_at ? new Date(cert.issued_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'Recently'}
          </p>
          {cert.issuer && (
            <p className="text-[10px] text-amber-500/80 font-semibold mt-0.5">{cert.issuer}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {cert.certificate_url && (
          <a
            href={cert.certificate_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-[10px] font-bold text-amber-500 hover:text-amber-400 transition-colors"
          >
            <ExternalLink className="size-3" />
            View Certificate
          </a>
        )}
        {cert.pdf_url && (
          <a
            href={cert.pdf_url}
            className="flex items-center gap-1 text-[10px] font-bold text-amber-500 hover:text-amber-400 transition-colors"
          >
            <Download className="size-3" />
            Download Certificate
          </a>
        )}
        <button
          type="button"
          onClick={() => {
            const text = `I earned a certificate for "${cert.course_title}" on LearnioX! 🎓`;
            if (navigator.share) {
              navigator.share({ text, url: cert.certificate_url || window.location.href });
            } else {
              navigator.clipboard.writeText(cert.certificate_url || window.location.href);
            }
          }}
          className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground hover:text-foreground transition-colors"
        >
          <Share2 className="size-3" />
          Share
        </button>
      </div>

      {cert.verification_code && (
        <p className="text-[9px] font-mono text-muted-foreground/60 border-t border-border/60 pt-2">
          Verification: {cert.verification_code}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inline Enrolled Course Card
// ---------------------------------------------------------------------------
function EnrolledCourseCard({ enrollment }: { enrollment: any }) {
  const course = enrollment.course || enrollment;
  const progress = enrollment.progress_percentage || 0;
  const isCompleted = enrollment.status === 'COMPLETED' || progress >= 100;
  const courseId = enrollment.course_id || course.id;

  const claim = useCourseCertificate(courseId);
  return (
    <article
      className="group flex flex-col sm:flex-row gap-3 rounded-xl border border-border bg-card hover:border-primary/30 hover:bg-card/80 transition-all shadow-xs p-3"
    >
      {/* Thumbnail */}
      <div className="relative aspect-video sm:aspect-auto sm:w-40 sm:h-24 rounded-lg bg-secondary overflow-hidden shrink-0 border border-border/60">
        {course.thumbnail_url ? (
          <AppImage
            src={course.thumbnail_url}
            alt={course.title}
            fill
            sizes="(max-width: 640px) 100vw, 160px"
            className="size-full object-cover"
          />
        ) : (
          <div className="size-full flex items-center justify-center bg-gradient-to-br from-primary/20 to-purple-500/10">
            <BookOpen className="size-8 text-primary/40" />
          </div>
        )}
        {isCompleted && (
          <div className="absolute inset-0 bg-emerald-500/20 flex items-center justify-center">
            <CheckCircle2 className="size-8 text-emerald-500" />
          </div>
        )}
        {!isCompleted && (
          <div className="absolute bottom-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-black/80 text-white opacity-0 group-hover:opacity-100 transition-opacity">
            <Play className="size-3 fill-current ml-0.5" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex flex-col justify-between flex-1 min-w-0 py-0.5">
        <div>
          <p className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">
            <Link href={`/courses/${courseId}/learn`}>{course.title || enrollment.course_title || 'View course'}</Link>
          </p>
          {course.institution?.name && (
            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
              {course.institution.name}
            </p>
          )}
        </div>

        {/* Progress bar */}
        <div className="space-y-1 mt-2">
          <div className="flex items-center justify-between text-[10px]">
            <span className={cn(
              "font-semibold",
              isCompleted ? "text-emerald-500" : "text-muted-foreground"
            )}>
              {isCompleted ? "Completed ✓" : `${Math.round(progress)}% complete`}
            </span>
            {!isCompleted && (
              <span className="text-muted-foreground text-[10px]">
                {enrollment.completed_lessons ?? '?'}/{enrollment.total_lessons ?? '?'} lessons
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                isCompleted ? "bg-emerald-500" : "bg-primary"
              )}
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
        </div>

        {/* Quick Review / Rate trigger */}
        <div className="flex items-center gap-2 mt-1.5 pt-1.5 border-t border-border/40">
          <Link
            href={`/courses/${courseId}#reviews`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-500 hover:text-amber-400 transition-colors"
          >
            <Star className="size-3 fill-amber-500" />
            <span>Rate & Review</span>
          </Link>
          {isCompleted && !claim.certificate && !claim.isLoading && (
            <button className="text-xs font-semibold text-primary" disabled={claim.isGenerating}
              onClick={() => claim.generateCertificate().then(() => toast.success('Certificate ready in Certificates.')).catch(() => toast.error('Certificate unavailable.'))}>
              Claim certificate
            </button>
          )}
        </div>
      </div>

      {/* Arrow */}
      <div className="hidden sm:flex items-center self-center pr-1 text-muted-foreground group-hover:text-primary transition-colors">
        <ArrowRight className="size-4" />
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function MyLearningPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { data: enrollments = [], isLoading: isEnrollmentsLoading } = useMyEnrollments();
  const { data: certificates = [], isLoading: isCertsLoading, isError: certsError } = useMyCertificates();
  const [activeTab, setActiveTab] = useState<'all' | 'in-progress' | 'completed' | 'certificates'>('all');
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  // Auth guard
  React.useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.replace('/login?redirect=/dashboard/my-learning');
    }
  }, [isAuthLoading, isAuthenticated, router]);

  if (isAuthLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Separate into groups
  const inProgress = enrollments.filter((e: any) => {
    const p = e.progress_percentage || 0;
    return e.status !== 'COMPLETED' && p < 100;
  });
  const completed = enrollments.filter((e: any) => {
    const p = e.progress_percentage || 0;
    return e.status === 'COMPLETED' || p >= 100;
  });

  const tabItems = [
    { key: 'all' as const, label: 'All Courses', count: enrollments.length },
    { key: 'in-progress' as const, label: 'In Progress', count: inProgress.length },
    { key: 'completed' as const, label: 'Completed', count: completed.length },
    { key: 'certificates' as const, label: 'Certificates', count: certificates.length },
  ];

  const displayedEnrollments =
    activeTab === 'all' ? enrollments :
    activeTab === 'in-progress' ? inProgress :
    activeTab === 'completed' ? completed : [];

  const isLoading = isEnrollmentsLoading || isCertsLoading;

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex h-svh flex-col overflow-hidden bg-background text-foreground">
        <AppTopBar title="My Learning" className="lg:hidden" />

        <div className="flex flex-1 h-full overflow-hidden">
          <main className="flex-1 h-full overflow-y-auto no-scrollbar px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-16">
            <div className="max-w-4xl mx-auto space-y-6">

              {/* ── Header ── */}
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-black tracking-tight text-foreground font-sans flex items-center gap-2">
                    <GraduationCap className="size-6 text-primary" />
                    My Learning
                  </h1>
                  <p className="text-sm text-muted-foreground mt-1">
                    Track your progress across all enrolled courses and certificates.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsOnboardingOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-primary/20 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    <Sparkles className="size-3.5" />
                    Setup Guide
                  </button>
                  <Link
                    href="/courses"
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-primary/10 border border-primary/20 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                  >
                    <Compass className="size-3.5" />
                    Browse Courses
                  </Link>
                </div>
              </div>

              {/* ── Stats Row ── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Enrolled', value: enrollments.length, icon: BookOpen, color: 'text-primary', bg: 'bg-primary/10' },
                  { label: 'In Progress', value: inProgress.length, icon: TrendingUp, color: 'text-blue-400', bg: 'bg-blue-500/10' },
                  { label: 'Completed', value: completed.length, icon: CheckCircle2, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
                  { label: 'Certificates', value: certificates.length, icon: Award, color: 'text-amber-400', bg: 'bg-amber-500/10' },
                ].map((stat) => (
                  <div key={stat.label} className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
                    <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', stat.bg)}>
                      <stat.icon className={cn('size-4', stat.color)} />
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">{stat.label}</p>
                      <p className="text-lg font-black text-foreground">{stat.value}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* ── Tabs ── */}
              <div className="border-b border-border flex space-x-5 text-xs font-bold">
                {tabItems.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={cn(
                      'pb-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5',
                      activeTab === tab.key
                        ? 'border-primary text-primary'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* ── Content ── */}
              {activeTab === 'certificates' ? (
                // Certificate grid
                <div className="space-y-4">
                  {isCertsLoading ? (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {[...Array(2)].map((_, i) => (
                        <div key={i} className="h-32 rounded-xl border border-border bg-card animate-pulse" />
                      ))}
                    </div>
                  ) : certsError ? <p role="alert">Unable to load certificates.</p> : certificates.length === 0 ? (
                    <div className="rounded-xl border border-border bg-card/50 py-16 text-center">
                      <div className="flex flex-col items-center gap-4">
                        <div className="flex size-14 items-center justify-center rounded-2xl bg-amber-500/10">
                          <Award className="size-7 text-amber-500/60" />
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">No certificates yet</p>
                          <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                            Complete a course to earn your first certificate of completion.
                          </p>
                        </div>
                        <Link
                          href="/courses"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
                        >
                          <Compass className="size-3.5" />
                          Browse Courses
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {certificates.map((cert: any) => (
                        <CertificateCard key={cert.id} cert={cert} />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                // Enrollment list
                <div className="space-y-3">
                  {isLoading ? (
                    [...Array(3)].map((_, i) => (
                      <div key={i} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
                    ))
                  ) : displayedEnrollments.length === 0 ? (
                    <div className="rounded-xl border border-border bg-card/50 py-16 text-center">
                      <div className="flex flex-col items-center gap-4">
                        <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10">
                          <BookOpen className="size-7 text-primary/60" />
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">
                            {activeTab === 'in-progress' ? 'No courses in progress' :
                             activeTab === 'completed' ? 'No completed courses yet' :
                             'You haven\'t enrolled in any courses yet'}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                            {activeTab === 'all'
                              ? 'Discover courses and start your learning journey today.'
                              : 'Keep learning — finish your enrolled courses to see them here.'}
                          </p>
                        </div>
                        <Link
                          href="/courses"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
                        >
                          <Compass className="size-3.5" />
                          Browse Courses
                        </Link>
                      </div>
                    </div>
                  ) : (
                    displayedEnrollments.map((enrollment: any) => (
                      <EnrolledCourseCard
                        key={enrollment.id || enrollment.course_id}
                        enrollment={enrollment}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          </main>

          {/* Right sidebar (desktop) */}
          <aside className="hidden lg:flex w-72 xl:w-80 shrink-0 h-full flex-col border-l border-border/40 bg-card/20 p-5 overflow-y-auto">
            <div className="flex items-center justify-end pb-4 mb-1 gap-2.5 w-full">
              <NotificationBell />
              <NavUser />
            </div>

            {/* Quick stats widget */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Quick Actions</h3>
              <div className="space-y-2">
                <Link
                  href="/courses"
                  className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 hover:border-primary/40 hover:bg-primary/5 transition-all text-xs font-semibold text-foreground"
                >
                  <Compass className="size-4 text-primary" />
                  <span>Discover New Courses</span>
                  <ArrowRight className="size-3.5 ml-auto text-muted-foreground" />
                </Link>
                <Link
                  href="/dashboard"
                  className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 hover:border-primary/40 hover:bg-primary/5 transition-all text-xs font-semibold text-foreground"
                >
                  <TrendingUp className="size-4 text-primary" />
                  <span>Continue Learning</span>
                  <ArrowRight className="size-3.5 ml-auto text-muted-foreground" />
                </Link>
              </div>

              {/* Most recent certificate */}
              {certificates.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Latest Certificate</h3>
                  <CertificateCard cert={certificates[0]} />
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Role-Aware Onboarding Wizard Modal */}
        <OnboardingWizard open={isOnboardingOpen} onOpenChange={setIsOnboardingOpen} />
      </SidebarInset>
    </SidebarProvider>
  );
}
