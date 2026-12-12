import { test, expect } from '../fixtures/auth.fixture';

test('directory uses public records and scopes courses to the academy @smoke', async ({ page }) => {
  const academy = { id: 'one', slug: 'art', name: 'Art Academy' };
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ status: 401, json: {} });
    if (url.pathname.endsWith('/institutions')) return ok({ items: [academy] });
    if (url.pathname.endsWith('/institutions/slug/art')) return ok(academy);
    if (url.pathname.endsWith('/courses') && url.searchParams.get('institution') === 'one') {
      return ok({ items: [
        { id: 'a', institution_id: 'one', title: 'Ink Drawing', price: 0 },
        { id: 'b', institution_id: 'two', title: 'Unrelated Course', price: 0 },
      ] });
    }
    return ok([]);
  });
  await page.goto('/institution');
  await expect(page.getByText('Art Academy', { exact: true }).first()).toBeVisible();
  await page.goto('/institution/slug/art/courses');
  await expect(page.getByText('Ink Drawing').first()).toBeVisible();
  await expect(page.getByText('Unrelated Course')).toHaveCount(0);
});
