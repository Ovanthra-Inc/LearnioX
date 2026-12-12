import { test, expect } from '../fixtures/auth.fixture';

test.describe('LearnioX Critical Smoke Journeys @smoke', () => {
  test('public discovery and login page render without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/LearnioX/i);

    await page.goto('/login');
    await expect(page.locator('input[type="email"], input[name="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"], input[name="password"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('unauthenticated user accessing /admin is gated', async ({ page }) => {
    await page.route('**/api/v1/auth/**', route => route.fulfill({ status: 401, json: {} }));
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
  });

  test('a failed session lookup can be retried', async ({ page }) => {
    await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 503, json: {} }));
    await page.goto('/admin');
    const retry = page.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    await page.route('**/api/v1/auth/me', route => route.fulfill({
      json: { success: true, data: { id: 'learner', role: 'STUDENT' } },
    }));
    await retry.click();
    await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
  });

  test('learner can share a filtered course search', async ({ page }) => {
    await page.goto('/courses');
    await page.getByPlaceholder(/Search courses, topics/).fill('Python');
    await expect(page).toHaveURL(/[?&]search=Python/);
    await page.reload();
    await expect(page.getByPlaceholder(/Search courses, topics/)).toHaveValue('Python');
  });

  test('educator visiting a studio while signed out keeps the return destination', async ({ page }) => {
    await page.route('**/api/v1/auth/**', route => route.fulfill({ status: 401, json: {} }));
    await page.goto('/institution/demo-academy');
    await expect(page).toHaveURL(url => url.pathname === '/login' &&
      url.searchParams.get('redirect') === '/institution/demo-academy', { timeout: 15000 });
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('auth tokens are not persisted in localStorage', async ({ page }) => {
    await page.goto('/login');
    const accessToken = await page.evaluate(() => window.localStorage.getItem('access_token'));
    const refreshToken = await page.evaluate(() => window.localStorage.getItem('refresh_token'));
    expect(accessToken).toBeNull();
    expect(refreshToken).toBeNull();
  });
});

test('educator signs in and views statistics for the requested studio @smoke', async ({ page }) => {
  const user = { id: 'educator', name: 'Sample Educator', role: 'INSTRUCTOR' };
  let signedIn = false;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.endsWith('/auth/login') && route.request().method() === 'POST') {
      signedIn = true;
      return ok({ user });
    }
    if (path.endsWith('/auth/me') && signedIn) return ok(user);
    if (path.includes('/auth/')) return route.fulfill({ status: 401, json: {} });
    if (path.endsWith('/institutions/example-school')) {
      return ok({ id: 'example-school', name: 'Example School', slug: 'example-school', role: 'OWNER' });
    }
    if (path.endsWith('/institutions/example-school/statistics')) {
      return ok({ total_students: 731, total_courses: 12, total_instructors: 4 });
    }
    return ok([]);
  });
  await page.goto('/login?redirect=%2Finstitution%2Fexample-school');
  await page.locator('input[type=email]').fill('educator@example.test');
  await page.locator('input[type=password]').fill('playwright-fixture-only');
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/institution\/example-school$/);
  await expect(page.getByText('731', { exact: true })).toBeVisible();
});

test('studio retries unavailable data and renders real member records @smoke', async ({ page }) => {
  let attempts = 0;
  const user = { id: 'teacher', name: 'Teacher' };
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (url.pathname.endsWith('/auth/me')) return ok(user);
    if (url.pathname.endsWith('/institutions/team')) {
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
      return ok({ id: 'team', name: 'Team Academy', slug: 'team', owner_id: user.id });
    }
    if (url.pathname.endsWith('/team/members')) {
      return ok({ items: [{ id: 'm', name: 'Test Faculty', email: 'teacher@example.test', status: 'ACTIVE' }] });
    }
    return ok([]);
  });
  const courses = page.waitForRequest(request => new URL(request.url()).pathname.endsWith('/courses'));
  await page.goto('/institution/team?tab=members');
  await expect(page.getByText('Unable to load this institution.')).toBeVisible();
  await expect(page.getByText('Test Faculty')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Test Faculty')).toBeVisible();
  await expect(page.getByText('teacher@example.test')).toBeVisible();
  expect(new URL((await courses).url()).searchParams.get('institution')).toBe('team');
});

test('mobile course search preserves empty results and clears by keyboard @smoke', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
    const data = path.endsWith('/courses') ? { items: [], total: 0 } : [];
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/courses?search=algebra');
  const search = page.getByRole('textbox', { name: 'Search courses', exact: true });
  await expect(search).toHaveValue('algebra');
  await page.getByRole('button', { name: 'Clear course search' }).press('Enter');
  await expect(search).toHaveValue('');
  await expect(page.getByText('No courses match your filter')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
