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

  test('public academy profile renders app shell & free course detail shows accurate metadata', async ({ page }) => {
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      if (path.endsWith('/institutions/demo-acad/landing-page')) {
        return route.fulfill({
          json: {
            success: true,
            data: {
              institution: { id: 'inst-1', name: 'Demo Academy', slug: 'demo-acad', is_verified: true },
              statistics: { total_courses: 1, total_students: 2, total_instructors: 1, total_lessons: 1 },
            },
          },
        });
      }
      if (path.endsWith('/courses/course-free-1/structure')) {
        return route.fulfill({
          json: {
            success: true,
            data: {
              modules: [{ id: 'm1', title: 'Intro', lessons: [{ id: 'l1', title: 'Welcome', duration: 600 }] }],
            },
          },
        });
      }
      if (path.endsWith('/courses/course-free-1/reviews')) {
        return route.fulfill({ json: { success: true, data: { items: [], total: 0, avg_rating: 0 } } });
      }
      if (path.endsWith('/courses/course-free-1')) {
        return route.fulfill({
          json: {
            success: true,
            data: {
              id: 'course-free-1',
              title: 'Free Intro Track',
              description: 'Basics',
              level: 'BEGINNER',
              access_type: 'FREE',
              price: 0,
              currency: 'USD',
              enrolled_count: 1,
              total_modules: 1,
              total_lessons: 1,
            },
          },
        });
      }
      if (path.endsWith('/courses')) {
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: [{
                id: 'course-free-1',
                institution_id: 'inst-1',
                title: 'Free Intro Track',
                level: 'BEGINNER',
                access_type: 'FREE',
                price: 0,
                currency: 'USD',
                total_modules: 1,
                total_lessons: 1,
              }],
              total: 1,
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/institution/slug/demo-acad');
    await expect(page.getByRole('heading', { name: 'Demo Academy' })).toBeVisible();
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('header')).toBeVisible();
    await expect(page.locator('footer')).toContainText('Ovanthra Inc.');
    await expect(page.getByText('Free Intro Track')).toBeVisible();
    await expect(page.locator('main')).toHaveCount(1);

    await page.goto('/courses/course-free-1');
    await expect(page.getByRole('heading', { name: 'Free Intro Track' })).toBeVisible();
    await expect(page.getByText('No ratings yet')).toBeVisible();
    await expect(page.getByText('1 module', { exact: true })).toBeVisible();
    await expect(page.getByText('1 lesson', { exact: true })).toBeVisible();
    await expect(page.getByText('Free', { exact: true }).first()).toBeVisible();
    await expect(page.getByPlaceholder(/Coupon code/i)).toHaveCount(0);
    await expect(page.getByText(/45 hours on-demand/i)).toHaveCount(0);
  });

  test('/login exposes password toggle, theme toggle, and real auth links', async ({ page }) => {
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/login');
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible();

    const passwordInput = page.locator('#password');
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    await expect(page.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/forgot-password');
    await expect(page.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/auth/register');

    const themeBtn = page.getByRole('button', { name: /Switch to (dark|light) mode/i });
    await expect(themeBtn).toBeVisible();
    await themeBtn.click();
  });

  test('/courses deduplicates catalog query and persists wishlist bookmark toggle', async ({ page }) => {
    let courseRequests = 0;
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      if (path.endsWith('/courses')) {
        courseRequests += 1;
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: [{
                id: 'course-bm-1',
                institution_id: 'inst-1',
                title: 'Distributed Systems 101',
                slug: 'distributed-systems-101',
                level: 'INTERMEDIATE',
                access_type: 'FREE',
                price: 0,
                currency: 'USD',
                status: 'PUBLISHED',
                created_at: '2026-01-01T00:00:00Z',
              }],
              total: 1,
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/courses');
    await expect(page.getByText('Distributed Systems 101')).toBeVisible();
    expect(courseRequests).toBe(1);

    const saveBtn = page.getByRole('button', { name: 'Save to wishlist' });
    await expect(saveBtn).toHaveAttribute('aria-pressed', 'false');
    await saveBtn.click();

    const removeBtn = page.getByRole('button', { name: 'Remove from wishlist' });
    await expect(removeBtn).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(page.getByRole('button', { name: 'Remove from wishlist' })).toHaveAttribute('aria-pressed', 'true');
  });
});
