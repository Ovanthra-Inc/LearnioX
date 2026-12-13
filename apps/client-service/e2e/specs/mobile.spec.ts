import { test, expect } from '../fixtures/auth.fixture';

test('keyboard course discovery on a narrow phone @smoke', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.route('**/api/v1/auth/**', route => route.fulfill({ status: 401, json: {} }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'All Curricula', pressed: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to course search' })).toBeFocused();
  await page.keyboard.press('Enter');
  const search = page.getByRole('textbox', { name: 'Search courses' });
  await expect(search).toBeFocused();
  await search.fill('data science');
  await search.press('Enter');
  await expect(page).toHaveURL(url => url.pathname === '/courses' && url.searchParams.get('search') === 'data science');
});
