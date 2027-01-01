'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BookOpen, BadgeCheck, Layers } from 'lucide-react';
import { apiClient, ApiResponse } from '@/lib/api';
import type { Course } from '@/hooks/useCourses';
import { AppImage } from '@/components/ui/app-image';
import { AppSidebar } from '@/components/app-sidebar';
import { AppTopBar } from '@/components/layout/app-top-bar';
import { PublicFooter } from '@/components/layout/public-footer';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';

type Landing = {
  institution: {
    id: string;
    name: string;
    tagline?: string;
    description?: string;
    logo_url?: string;
    banner_url?: string;
    is_verified: boolean;
  };
  statistics: {
    total_courses: number;
    total_students: number;
    total_instructors: number;
    total_lessons: number;
  };
};

export default function IndividualInstitutionProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const profile = useQuery({
    queryKey: ['academy-profile', slug],
    queryFn: async () => {
      const response = await apiClient.get<unknown, ApiResponse<Landing>>(
        `/institutions/${encodeURIComponent(slug)}/landing-page`
      );
      return response.data;
    },
  });
  const academy = profile.data?.institution;
  const stats = profile.data?.statistics;
  const catalog = useQuery({
    queryKey: ['academy-overview-courses', academy?.id],
    enabled: Boolean(academy?.id),
    queryFn: async () => {
      const response = await apiClient.get<unknown, ApiResponse<{ items: Course[] }>>(
        `/courses?limit=6&institution=${encodeURIComponent(academy!.id)}`
      );
      return response.data.items.filter((course) => course.institution_id === academy?.id);
    },
  });

  return (
    <SidebarProvider defaultOpen={true}>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        <AppTopBar title={academy?.name || 'Academy Profile'} />

        <div className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-6 sm:px-6 lg:px-8 sm:py-8">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-primary">
            <Link href="/institution" className="inline-flex items-center gap-1.5 hover:underline">
              <ArrowLeft className="size-3.5" />
              <span>All institutions</span>
            </Link>
            {academy && (
              <Link href={`/institution/slug/${slug}/courses`} className="inline-flex items-center gap-1.5 hover:underline">
                <span>View all courses</span>
                <ArrowRight className="size-3.5" />
              </Link>
            )}
          </nav>

          {profile.isLoading ? (
            <div role="status" className="space-y-6">
              <div className="h-56 rounded-3xl border border-border/60 bg-muted animate-pulse" />
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 rounded-2xl border border-border/60 bg-card animate-pulse" />
                ))}
              </div>
            </div>
          ) : !academy ? (
            <div role="alert" className="rounded-2xl border border-border bg-card p-8 text-center space-y-3">
              <h1 className="text-xl font-bold text-foreground">Academy unavailable</h1>
              <p className="text-sm text-muted-foreground">We couldn&apos;t load this institution profile.</p>
              <button
                type="button"
                onClick={() => profile.refetch()}
                className="inline-flex items-center rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <section id="initiatives" className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs">
                {academy.banner_url && (
                  <div className="relative h-56 sm:h-72 w-full overflow-hidden">
                    <AppImage className="object-cover" alt="" src={academy.banner_url} fill sizes="100vw" />
                  </div>
                )}
                <div className="space-y-4 bg-gradient-to-br from-primary/10 to-transparent p-6 sm:p-10">
                  {academy.logo_url && (
                    <div className="relative size-20 rounded-xl overflow-hidden border border-border/60 bg-background">
                      <AppImage className="object-contain" alt={academy.name} src={academy.logo_url} fill sizes="80px" />
                    </div>
                  )}
                  {academy.is_verified && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary uppercase tracking-wider">
                      <BadgeCheck className="size-4" />
                      <span>Verified academy</span>
                    </p>
                  )}
                  <h1 className="break-words text-3xl font-bold tracking-tight sm:text-5xl text-foreground">{academy.name}</h1>
                  {academy.tagline && <p className="text-lg sm:text-xl text-foreground/90">{academy.tagline}</p>}
                  {academy.description && (
                    <p className="max-w-prose text-sm sm:text-base leading-relaxed text-muted-foreground">{academy.description}</p>
                  )}
                </div>
              </section>

              {stats && (
                <dl id="impact" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {Object.entries({
                    Courses: stats.total_courses,
                    Students: stats.total_students,
                    Instructors: stats.total_instructors,
                    Lessons: stats.total_lessons,
                  }).map(([label, count]) => (
                    <div key={label} className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
                      <dd className="mt-1.5 text-3xl font-bold text-foreground">{count.toLocaleString()}</dd>
                    </div>
                  ))}
                </dl>
              )}

              <section id="courses" className="space-y-5 pb-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-2xl font-bold text-foreground">Published Courses</h2>
                  <Link href={`/institution/slug/${slug}/courses`} className="text-xs font-semibold text-primary hover:underline">
                    Browse full catalog
                  </Link>
                </div>
                {catalog.isLoading ? (
                  <p role="status" className="text-sm text-muted-foreground">Loading courses…</p>
                ) : catalog.isError ? (
                  <div role="alert" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground flex items-center justify-between">
                    <span>Courses unavailable right now.</span>
                    <button
                      type="button"
                      onClick={() => catalog.refetch()}
                      className="text-primary font-semibold hover:underline cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : !catalog.data?.length ? (
                  <p className="text-sm text-muted-foreground">No published courses yet.</p>
                ) : (
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {catalog.data.map((course) => (
                      <Link
                        key={course.id}
                        href={`/courses/${course.id}`}
                        className="group flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card hover:border-primary/60 hover:shadow-md transition-all"
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-primary/15 via-secondary/40 to-muted flex items-center justify-center">
                          {course.thumbnail_url ? (
                            <AppImage
                              src={course.thumbnail_url}
                              alt={course.title}
                              fill
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                              className="object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <BookOpen className="size-8 text-primary/50" />
                          )}
                          {course.level && (
                            <span className="absolute bottom-2 left-2 rounded-md bg-background/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground">
                              {course.level}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col gap-2 p-5">
                          <h3 className="break-words text-sm sm:text-base font-bold text-foreground group-hover:text-primary transition-colors line-clamp-2">
                            {course.title}
                          </h3>
                          {(course.subtitle || course.description) && (
                            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                              {course.subtitle || course.description}
                            </p>
                          )}
                          <div className="mt-auto pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Layers className="size-3.5" />
                              <span>
                                {typeof course.total_lessons === 'number'
                                  ? `${course.total_lessons} ${course.total_lessons === 1 ? 'lesson' : 'lessons'}`
                                  : course.access_type === 'FREE' ? 'Free' : `${course.currency || 'USD'} ${Number(course.price || 0).toFixed(2)}`}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-primary">
                              View course
                              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                            </span>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        <PublicFooter />
      </SidebarInset>
    </SidebarProvider>
  );
}
