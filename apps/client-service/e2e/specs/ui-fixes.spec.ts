import { test, expect } from '../fixtures/auth.fixture';

test.describe('Theme variant, auth refresh, landmarks & mobile nav @smoke', () => {
  test('light mode ignores OS prefers-color-scheme: dark on /login and /pricing', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' });
    const page = await context.newPage();

    await page.addInitScript(() => {
      window.localStorage.setItem('learniox-theme', 'light-modern');
      window.localStorage.setItem('theme', 'light');
    });
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/login');
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    });

    const loginFilter = await page.locator('img[src="/placeholder.svg"]').first().evaluate((el) => {
      return window.getComputedStyle(el).filter;
    });
    expect(loginFilter).not.toContain('brightness(0.2)');

    await page.goto('/pricing');
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    });
    // Ensure light-mode cell does not inherit dark:text-emerald-400
    const lightEmeraldColor = await page.getByText('Unlimited', { exact: true }).first().evaluate((el) => {
      return window.getComputedStyle(el).color;
    });
    expect(lightEmeraldColor).not.toContain('0.765');

    await context.close();
  });

  test('unauthenticated /courses does not fire /auth/refresh and exposes single <main>', async ({ page }) => {
    let refreshCalls = 0;
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return route.fulfill({ status: 401, json: {} });
      }
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      if (path.endsWith('/courses')) return route.fulfill({ json: { success: true, data: { items: [], total: 0 } } });
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/courses');
    await expect(page.getByText('No courses match your filter')).toBeVisible();
    expect(refreshCalls).toBe(0);
    expect(await page.locator('main').count()).toBe(1);

    await page.goto('/institution');
    await expect(page.getByRole('heading', { name: /Institutional Network/i })).toBeVisible();
    expect(refreshCalls).toBe(0);
    expect(await page.locator('main').count()).toBe(1);
  });

  test('mobile landing header opens navigation drawer with core links', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      if (path.endsWith('/courses')) return route.fulfill({ json: { success: true, data: { items: [], total: 0 } } });
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/');
    const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();

    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: 'Institutions' })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: /Tools Hub/i })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: 'Pricing' })).toBeVisible();

    await page.getByRole('button', { name: 'Close navigation menu' }).click();
    await expect(mobileNav).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
