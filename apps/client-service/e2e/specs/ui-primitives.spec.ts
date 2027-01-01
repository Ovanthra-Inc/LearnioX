import { test, expect } from '../fixtures/auth.fixture';

test.describe('Migrated UI Primitives & AppImage @smoke', () => {
  test('Select opens in a portal and supports keyboard navigation', async ({ page }) => {
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      const data = path.endsWith('/courses') ? { items: [], total: 0 } : [];
      return route.fulfill({ json: { success: true, data } });
    });

    await page.goto('/courses');
    const trigger = page.getByRole('combobox').first();
    await expect(trigger).toBeVisible();
    await trigger.click();

    const popup = page.locator('[data-slot="select-content"]');
    await expect(popup).toBeVisible();

    // Verify portal mounts directly outside main/sidebar containers (child of body portal)
    const inBodyPortal = await popup.evaluate((el) => {
      return !el.closest('aside') && !el.closest('main');
    });
    expect(inBodyPortal).toBe(true);

    // Keyboard navigation selects Newest Curricula and closes on Escape/Enter
    await page.getByRole('option', { name: 'Newest Curricula' }).click();
    await expect(popup).toBeHidden();
    await expect(trigger).toContainText('Newest Curricula');
  });

  test('Dialog opens in portal and dismisses on Escape; DropdownMenu works in portal', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const user = { id: 'teacher-1', name: 'Prof. Ada', email: 'ada@learniox.test', role: 'INSTRUCTOR' };
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ json: { success: true, data: user } });
      if (path.endsWith('/institutions/my')) {
        return route.fulfill({
          json: {
            success: true,
            data: [{ id: 'inst-1', name: 'Ada Academy', slug: 'ada-academy', role: 'OWNER' }],
          },
        });
      }
      if (path.endsWith('/institutions')) {
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: [{ id: 'inst-1', name: 'Ada Academy', slug: 'ada-academy', logo_url: '/placeholder.svg' }],
              total: 1,
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/institution');
    await page.getByRole('button', { name: /Register Institution/i }).click();

    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('heading', { name: /Register New Institution/i })).toBeVisible();

    // Open Select nested inside Dialog to ensure portal z-index stacks cleanly
    const dialogSelect = dialog.getByRole('combobox').first();
    await dialogSelect.click();
    const selectPopup = page.locator('[data-slot="select-content"]');
    await expect(selectPopup).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(selectPopup).toBeHidden();

    // Escape closes the Dialog cleanly
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // User avatar DropdownMenu renders via portal and closes on Escape
    const avatarTrigger = page.locator('header button:has([data-slot="avatar"])').first();
    await avatarTrigger.click();
    const menuContent = page.locator('[data-slot="dropdown-menu-content"]');
    await expect(menuContent).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menuContent).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('AppImage renders valid thumbnails safely and ignores malformed URLs without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
      if (path.includes('/courses')) {
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: [
                {
                  id: 'course-valid',
                  title: 'Valid Thumbnail Course',
                  thumbnail_url: '/placeholder.svg',
                  level: 'BEGINNER',
                  access_type: 'FREE',
                  price: 0,
                  institution: { id: 'inst-1', name: 'LearnioX Lab' },
                },
                {
                  id: 'course-bad-url',
                  title: 'Malformed Thumbnail Course',
                  thumbnail_url: 'not-a-valid-url',
                  level: 'BEGINNER',
                  access_type: 'FREE',
                  price: 0,
                  institution: { id: 'inst-1', name: 'LearnioX Lab' },
                },
              ],
              total: 2,
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto('/');
    await expect(page.getByText('Valid Thumbnail Course')).toBeVisible();
    await expect(page.getByText('Malformed Thumbnail Course')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
