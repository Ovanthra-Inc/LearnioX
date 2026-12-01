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
    await page.goto('/admin');
    await expect(page.locator('text=/Unauthorized|Sign In|Access Denied|Login/i').first()).toBeVisible({
      timeout: 10000,
    });
  });

  test('auth tokens are not persisted in localStorage', async ({ page }) => {
    await page.goto('/login');
    const accessToken = await page.evaluate(() => window.localStorage.getItem('access_token'));
    const refreshToken = await page.evaluate(() => window.localStorage.getItem('refresh_token'));
    expect(accessToken).toBeNull();
    expect(refreshToken).toBeNull();
  });
});
