import { test, expect } from '@playwright/test';

const ok = (data: unknown) => ({ json: { success: true, data } });

test('course author saves a draft and opens curriculum @smoke', async ({ page }) => {
  const saved: unknown[] = [];
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill(ok({ id: 'teacher', name: 'Teacher' }));
    if (path.endsWith('/courses/wizard-drafts/school')) {
      if (route.request().method() === 'PUT') {
        saved.push(route.request().postDataJSON());
        return route.fulfill(ok({ version: saved.length }));
      }
      return route.fulfill(ok(null));
    }
    if (path.endsWith('/institutions/school')) return route.fulfill(ok({ id: 'school', name: 'Test Academy', slug: 'school' }));
    return route.fulfill(ok([]));
  });
  await page.goto('/institution/school/courses/create');
  const saveButton = page.getByRole('button', { name: /Save Draft/ });
  await expect(saveButton).toBeEnabled();
  const titleInput = page.getByPlaceholder(/Full-Stack Web Development/);
  await titleInput.fill('Queues and Streams');
  await expect(titleInput).toHaveValue('Queues and Streams');
  await saveButton.click();
  await expect.poll(() => saved.length).toBeGreaterThan(0);
  expect(saved[0]).toMatchObject({ draft_data: { title: 'Queues and Streams' } });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Curriculum & Hands-On Labs' })).toBeVisible();
});

test('pricing changes the displayed billing period @smoke', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.fulfill(ok([])));
  await page.goto('/pricing');
  await expect(page.getByText('(billed $468/yr)', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /Monthly Billing/ }).click();
  await expect(page.getByText('(billed $468/yr)', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: /Annual Billing/ }).click();
  await expect(page.getByText('(billed $468/yr)', { exact: false })).toBeVisible();
});

test('tools catalog filters by search @smoke', async ({ page }) => {
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/tools')) return route.fulfill(ok({
      total_tools: 2,
      tools: [
        { id: 'one', name: 'Tutor Studio', category: 'AI_ASSESSMENT_AND_RAG', version: '1.0', route_prefix: '/ai', capabilities: [], auth_methods: [], standalone_usable: true },
        { id: 'two', name: 'Live Rooms', category: 'REAL_TIME_MEDIA', version: '1.0', route_prefix: '/live', capabilities: [], auth_methods: [], standalone_usable: true },
      ],
    }));
    return route.fulfill(ok([]));
  });
  await page.goto('/tools');
  await expect(page.getByText('Tutor Studio', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Search capabilities or tools...').fill('Tutor Studio');
  await expect(page.getByText('Tutor Studio', { exact: true })).toBeVisible();
  await expect(page.getByText('Live Rooms', { exact: true })).toHaveCount(0);
});
