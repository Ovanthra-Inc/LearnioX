import { redirect } from 'next/navigation';

export default async function AcademyLesson({ params }: {
  params: Promise<{ slug: string; courseId: string }>;
}) {
  const { courseId } = await params;
  redirect(`/courses/${encodeURIComponent(courseId)}/learn`);
}
