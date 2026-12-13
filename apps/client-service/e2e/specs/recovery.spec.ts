import { test, expect } from '../fixtures/auth.fixture';

test('learner requests a reset and returns to login without the used link @smoke', async ({ page }) => {
  await page.route('**/api/v1/auth/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/me')) return route.fulfill({ status: 401, json: {} });
    if (path.endsWith('/reset-password')) {
      expect(route.request().postDataJSON()).toEqual({ token: 'single-use', new_password: 'Test only 123!' });
    }
    return route.fulfill({ json: { success: true, data: {} } });
  });
  await page.goto('/forgot-password');
  await page.locator('input[type=email]').fill('learner@example.com');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await page.goto('/reset-password?token=single-use');
  const inputs = page.locator('input[type=password]');
  await inputs.first().fill('Test only 123!');
  await inputs.last().fill('Test only 123!');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByText('Password Reset Complete')).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByRole('button', { name: 'Sign In Now' }).click();
  await expect(page).toHaveURL(/\/login$/);
});
