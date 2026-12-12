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
