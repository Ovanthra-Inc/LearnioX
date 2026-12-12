import { defineConfig, devices } from '@playwright/test';

const standalone = process.env.E2E_STANDALONE === '1';
const localURL = 'http://127.0.0.1:3000';

export default defineConfig({
  webServer: standalone ? {
    command: 'cp -R public .next/standalone/ && cp -R .next/static .next/standalone/.next/ && node .next/standalone/server.js',
    env: { HOSTNAME: '127.0.0.1', PORT: '3000' },
    url: localURL + '/login',
    reuseExistingServer: false,
  } : undefined,
  testDir: './e2e/specs',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : 2,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: standalone ? localURL : process.env.E2E_BASE_URL || 'http://localhost',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
