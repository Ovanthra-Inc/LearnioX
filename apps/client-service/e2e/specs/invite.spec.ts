import { test, expect } from '../fixtures/auth.fixture';

test('invited teacher confirms membership before joining @smoke', async ({ page }) => {
  const code = 'a'.repeat(43);
  let accepted = false;
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.endsWith('/auth/me')) return ok({ id: 'teacher', name: 'Teacher' });
    if (path.endsWith('/invites/' + code)) return ok({ institution_name: 'Art Academy', status: 'PENDING' });
    if (path.endsWith('/invites/' + code + '/accept')) accepted = route.request().method() === 'POST';
    return ok([]);
  });
  await page.goto('/join-team#' + code);
  const button = page.getByRole('button', { name: 'Join Art Academy' });
  await expect(button).toBeVisible();
  expect(accepted).toBe(false);
  await button.click();
  await expect(page.getByText('You joined Art Academy.')).toBeVisible();
  expect(accepted).toBe(true);
});
