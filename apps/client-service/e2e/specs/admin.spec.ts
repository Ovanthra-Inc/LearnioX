import { test, expect } from '../fixtures/auth.fixture';

test('admin suspends and reactivates an academy @smoke', async ({ page }) => {
  let status = 'ACTIVE';
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.endsWith('/auth/me')) return ok({ id: 'staff', name: 'Staff', is_superuser: true });
    if (path.endsWith('/institutions/one/suspend')) status = 'SUSPENDED';
    if (path.endsWith('/institutions/one/publish')) status = 'ACTIVE';
    if (path.endsWith('/institutions')) return ok({ items: [{ id: 'one', slug: 'one', name: 'Academy', status }] });
    return ok([]);
  });
  await page.goto('/admin');
  const suspend = page.getByRole('button', { name: 'Suspend', exact: true });
  await suspend.click();
  await page.getByRole('button', { name: 'Reactivate' }).click();
  await expect(suspend).toBeVisible();
});
