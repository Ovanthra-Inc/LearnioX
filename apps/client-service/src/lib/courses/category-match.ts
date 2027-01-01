import type { Course } from '@/hooks/useCourses';

const CATEGORY_TITLE_KEYWORDS: Record<string, string[]> = {
  'full-stack': ['full-stack', 'react'],
  'ai-ml': ['ai', 'rag'],
  'cloud-devops': ['cloud', 'kafka'],
  databases: ['database'],
  cybersecurity: ['security', 'auth'],
  'quantum-computing': ['quantum'],
  dsa: ['structures', 'algorithms'],
};

/**
 * Matches a course against a backend category slug/ID, falling back to
 * legacy title keywords only when backend category metadata is absent.
 */
export function matchesCourseCategory(
  course: Course,
  categorySlug: string,
  categoryId?: string
): boolean {
  const courseCategoryId = course.category?.id ?? (course as { category_id?: string }).category_id;
  const courseCategorySlug = (course as { category_slug?: string }).category_slug;

  if (categoryId && courseCategoryId === categoryId) return true;
  if (courseCategoryId === categorySlug) return true;
  if (courseCategorySlug === categorySlug) return true;

  const keywords = CATEGORY_TITLE_KEYWORDS[categorySlug];
  if (!keywords) return false;

  const normalizedTitle = course.title.toLowerCase();
  return keywords.some((kw) => normalizedTitle.includes(kw));
}
