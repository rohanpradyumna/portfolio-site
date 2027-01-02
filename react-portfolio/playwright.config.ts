import { defineConfig, devices } from '@playwright/test';

/*
 * Browser tests, mostly for phones. How to run them is in README.md.
 *
 *   npm run test:e2e                          build, then everything against that build
 *   E2E_BASE_URL=https://... npm run test:e2e:smoke   the read-only few, against a live site
 */
const PORT = Number(process.env.E2E_PORT ?? 3941);
const remote = process.env.E2E_BASE_URL;

// Headless Chromium draws WebGL on the CPU unless asked. The espresso film needs better.
const launchOptions = process.platform === 'darwin' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {};

const PHONE_ONLY_CHROMIUM = /text-size\.spec/;
const DESKTOP = /desktop\.spec/;

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  // No retries on purpose: a test that only passes the second time is a bug somewhere.
  retries: 0,
  // Each worker is a whole browser, and some of them draw 3D.
  workers: Number(process.env.E2E_WORKERS ?? 4),
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: remote ?? `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone-chromium', testIgnore: DESKTOP, use: { ...devices['Pixel 7'], launchOptions } },
    { name: 'phone-webkit', testIgnore: [DESKTOP, PHONE_ONLY_CHROMIUM], use: { ...devices['iPhone 14'] } },
    { name: 'desktop-chromium', testMatch: DESKTOP, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions } },
    { name: 'desktop-webkit', testMatch: DESKTOP, use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: remote
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: true,
        // The tests mock The Council in the browser. Blanking its keys as well means
        // that even a broken test can't reach the real model or the real database.
        env: { COUNCIL_LIVE: 'off', OPENROUTER_API_KEY: '', DATABASE_URL: '', VERCEL_OIDC_TOKEN: '' },
      },
});
