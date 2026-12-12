import { test, expect } from '../fixtures/auth.fixture';

test('learner starts an attempt and sees the failed server grade @smoke', async ({ page }) => {
  const events: string[] = [];
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.endsWith('/auth/me')) return ok({ id: 'learner', role: 'STUDENT', name: 'Student' });
    if (path.endsWith('/courses/math')) return ok({ id: 'math', title: 'Math' });
    if (path.endsWith('/structure')) return ok({ modules: [{
      id: 'module', title: 'Addition', lessons: [{ id: 'lesson', title: 'Test quiz', lesson_type: 'QUIZ' }],
    }] });
    if (path.endsWith('/lessons/lesson/quizzes')) return ok([{ id: 'quiz', status: 'PUBLISHED', title: 'Addition quiz' }]);
    if (path.endsWith('/quizzes/quiz/questions')) return ok([{
      id: 'q', question: 'What is 1+1?', options: [{ id: 'a', option_text: 'Three' }],
    }]);
    if (path.endsWith('/quizzes/quiz/start')) {
      events.push('start');
      return ok({ attempt_id: 'attempt', quiz_id: 'quiz' });
    }
    if (path.endsWith('/quizzes/quiz/submit')) {
      events.push('submit');
      return ok({ quiz_id: 'quiz', attempt_id: 'attempt', score: 0, total_marks: 1, percentage: 0, passed: false });
    }
    return ok([]);
  });
  await page.goto('/courses/math/learn');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await page.getByText('Three', { exact: true }).click();
  await page.getByRole('button', { name: 'Submit Quiz & Evaluate' }).click();
  await expect(page.getByText('NEEDS RETAKE')).toBeVisible();
  expect(events).toEqual(['start', 'submit']);
});
