import { test, expect } from '@playwright/test';

const ok = (data: unknown) => ({ json: { success: true, data } });

test('AI tutor displays a streamed answer and follow-up @smoke', async ({ page }) => {
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/ai/tutor/ask/stream')) {
      return route.fulfill({
        contentType: 'text/event-stream',
        body: [
          'data: {"type":"token","content":"A queue uses FIFO."}\n\n',
          'data: {"type":"done","suggested_followups":["Show an example"]}\n\n',
        ].join(''),
      });
    }
    if (path.endsWith('/auth/me')) return route.fulfill(ok({ id: 'learner', role: 'STUDENT' }));
    if (path.endsWith('/courses/math')) return route.fulfill(ok({ id: 'math', title: 'Math' }));
    if (path.endsWith('/structure')) return route.fulfill(ok({
      modules: [{ id: 'module', title: 'Basics', lessons: [{ id: 'lesson', title: 'Queues' }] }],
    }));
    return route.fulfill(ok([]));
  });
  await page.goto('/courses/math/learn');
  await page.getByRole('button', { name: 'Ask 24/7 AI Tutor' }).click();
  await page.getByPlaceholder('Ask any question about this lecture...').fill('What is a queue?');
  await page.getByPlaceholder('Ask any question about this lecture...').press('Enter');
  await expect(page.getByText('A queue uses FIFO.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show an example' })).toBeVisible();
});

test('billing shows a receipt for a course purchase @smoke', async ({ page }) => {
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill(ok({ id: 'learner', role: 'STUDENT', name: 'Learner' }));
    if (path.endsWith('/users/me/purchases')) return route.fulfill(ok([{
      purchase_id: 'order-123', course_id: 'course-123', user_id: 'learner',
      amount: '25.00', currency: 'USD', status: 'SUCCESS', created_at: '2026-01-01T00:00:00Z',
    }]));
    return route.fulfill(ok([]));
  });
  await page.goto('/dashboard/billing');
  await expect(page.getByRole('heading', { name: 'Billing & Payments' })).toBeVisible();
  await page.getByRole('button', { name: 'Receipt' }).click();
  await expect(page.getByRole('dialog').getByText('order-123')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print Receipt' })).toBeVisible();
});

test('community displays the selected channel and its messages @smoke', async ({ page }) => {
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill(ok({ id: 'learner', role: 'STUDENT', name: 'Learner' }));
    if (path.endsWith('/community/channels')) return route.fulfill(ok([{
      id: 'channel-1', title: 'Course Discussion', slug: 'course-discussion',
      description: 'Discuss the course', type: 'COURSE_CHANNEL', category: 'COURSE_CHANNELS', accessLevel: 'PUBLIC_FREE',
      isPublic: true, isFreeAccessible: true, memberCount: 2, onlineCount: 1,
      unreadCount: 0, courseId: 'course-1', isJoined: true,
    }]));
    if (path.endsWith('/community/channels/channel-1/messages')) return route.fulfill(ok([{
      id: 'message-1', channelId: 'channel-1', senderId: 'learner',
      senderName: 'Learner', senderRole: 'STUDENT', content: 'Hello course team',
      contentType: 'text', reactions: [], createdAt: '2026-01-01T00:00:00Z',
    }]));
    return route.fulfill(ok([]));
  });
  await page.goto('/community?course=course-1');
  await expect(page.getByText('Hello course team')).toBeVisible();
});
