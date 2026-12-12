import { test, expect } from '../fixtures/auth.fixture';

test('Stripe verification retry never reconfirms the card @smoke', async ({ page }) => {
  let attempts = 0;
  await page.addInitScript(() => {
    (window as any).confirmations = 0;
    (window as any).Stripe = () => ({
      elements: () => ({
        create: () => ({
          on: (_: string, ready: () => void) => ready(),
          mount() {},
          destroy() {},
        }),
      }),
      confirmCardPayment: async () => {
        (window as any).confirmations++;
        return { paymentIntent: { id: 'intent', status: 'succeeded' } };
      },
    });
  });
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.endsWith('/auth/me')) return ok({ id: 'learner', name: 'Student', role: 'STUDENT' });
    if (path.endsWith('/courses/art')) return ok({ id: 'art', title: 'Art', price: 10, currency: 'USD' });
    if (path.endsWith('/courses/art/checkout')) return ok({
      requires_payment: true, amount: 10, currency: 'USD', provider: 'STRIPE',
      payment_id: 'purchase', order_id: 'intent', key_id: 'stub', client_secret: 'stub',
    });
    if (path.endsWith('/purchases/verify')) {
      expect(route.request().postDataJSON()).toEqual({
        payment_id: 'purchase', provider_order_id: 'intent', provider_payment_id: 'intent',
      });
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
      return ok({ payment_id: 'purchase', status: 'SUCCESS' });
    }
    return ok({ items: [], modules: [] });
  });
  await page.goto('/courses/art');
  await page.getByRole('button', { name: 'Register & Enroll Now' }).click();
  await page.getByRole('button', { name: 'Pay USD 10.00' }).click();
  const retry = page.getByRole('button', { name: 'Retry verification' });
  await expect(retry).toBeVisible();
  await expect(page).toHaveURL(/courses\/art$/);
  await retry.click();
  await expect(page).toHaveURL(/courses\/art\/learn/);
  expect(attempts).toBe(2);
  expect(await page.evaluate(() => (window as any).confirmations)).toBe(1);
});
