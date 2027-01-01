'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import type { Course } from '@/hooks/useCourses';
import { AppImage } from '@/components/ui/app-image';

type Landing = {
  institution: {
    id: string; name: string; tagline?: string; description?: string;
    logo_url?: string; banner_url?: string; is_verified: boolean;
  };
  statistics: {
    total_courses: number; total_students: number; total_instructors: number; total_lessons: number;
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
      return response.data.items.filter(course => course.institution_id === academy?.id);
    },
  });

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-5 py-8 sm:px-10">
      <nav className="flex justify-between text-sm font-semibold text-primary">
        <Link href="/institution">← All institutions</Link>
        {academy && <Link href={`/institution/slug/${slug}/courses`}>View all courses →</Link>}
      </nav>
      {profile.isLoading ? <p role="status">Loading academy…</p> : !academy ? (
        <p role="alert">Academy unavailable. <button onClick={() => profile.refetch()}>Retry</button></p>
      ) : (
        <>
          <header id="initiatives" className="overflow-hidden rounded-3xl border bg-card">
            {academy.banner_url && (
              <div className="relative h-60 sm:h-72 w-full overflow-hidden">
                <AppImage className="object-cover" alt="" src={academy.banner_url} fill sizes="100vw" />
              </div>
            )}
            <div className="space-y-4 bg-gradient-to-br from-primary/10 to-transparent p-6 sm:p-12">
              {academy.logo_url && (
                <div className="relative size-20 rounded-xl overflow-hidden">
                  <AppImage className="object-contain" alt="" src={academy.logo_url} fill sizes="80px" />
                </div>
              )}
              {academy.is_verified && <p className="text-sm font-semibold text-primary">Verified academy</p>}
              <h1 className="break-words text-3xl font-bold tracking-tight sm:text-5xl">{academy.name}</h1>
              {academy.tagline && <p className="text-xl">{academy.tagline}</p>}
              {academy.description && <p className="max-w-prose leading-relaxed text-muted-foreground">{academy.description}</p>}
            </div>
          </header>
          {stats && <dl id="impact" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {Object.entries({
              Courses: stats.total_courses, Students: stats.total_students,
              Instructors: stats.total_instructors, Lessons: stats.total_lessons,
            }).map(([label, count]) => (
              <div key={label} className="rounded-2xl border p-5">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-3xl font-bold">{count.toLocaleString()}</dd>
              </div>
            ))}
          </dl>}
          <section id="courses" className="space-y-5">
            <h2 className="text-2xl font-bold">Courses</h2>
            {catalog.isLoading ? <p role="status">Loading courses…</p> : catalog.isError ? (
              <p role="alert">Courses unavailable. <button onClick={() => catalog.refetch()}>Retry</button></p>
            ) : !catalog.data?.length ? <p>No published courses yet.</p> : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {catalog.data.map(course => (
                  <Link key={course.id} href={`/courses/${course.id}`} className="overflow-hidden rounded-2xl border bg-card hover:border-primary">
                    {course.thumbnail_url && (
                      <div className="relative aspect-video w-full overflow-hidden">
                        <AppImage
                          src={course.thumbnail_url}
                          alt=""
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover"
                        />
                      </div>
                    )}
                    <h3 className="break-words p-5 font-semibold">{course.title}</h3>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
