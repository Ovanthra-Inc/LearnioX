import { test, expect } from '../fixtures/auth.fixture';

test('old academy links use the shared course and player routes @smoke', async ({ request }) => {
  for (const suffix of ['', '/learn']) {
    const response = await request.get('/institution/slug/school/courses/art' + suffix, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(new URL(response.headers().location, response.url()).pathname).toBe('/courses/art' + suffix);
  }
});
