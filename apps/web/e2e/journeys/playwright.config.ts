import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

import { isolatedEnv, localDatabase, refuseEnvFiles } from './isolated-env';

/**
 * Whole customer journeys on desktop, tablet and phone (UNI-4253, full-journey-audit skill).
 *
 *   docker run -d --name nrpg-journeys --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust \
 *     -e POSTGRES_DB=journeys -p 127.0.0.1:54499:5432 postgres:16-alpine
 *   cd apps/web && npx playwright test -c e2e/journeys/playwright.config.ts
 *
 * Serves the production build against that throwaway database. No real email, payment or outside network: see
 * only-this-machine.cjs. JOURNEYS_SKIP_BUILD=1 serves the existing build. AUDIT_EVIDENCE_DIR=<folder> saves one picture
 * per matrix cell. JOURNEYS_TEST_DIR=<folder> runs a second auditor's own tests on the same site.
 */
const HERE = __dirname;
const APP_DIR = path.resolve(HERE, '../..');
const WEB_PORT = 3028;
const MAILBOX_PORT = 54496;
const NOT_A_KEY = 'journey-test-value-'.padEnd(64, '0');
refuseEnvFiles(APP_DIR);

const env = isolatedEnv({
  DATABASE_URL: localDatabase(),
  DIRECT_URL: localDatabase(),
  NEXTAUTH_URL: `http://localhost:${WEB_PORT}`,
  NEXT_PUBLIC_APP_URL: `http://localhost:${WEB_PORT}`,
  NEXT_PUBLIC_SITE_URL: `http://localhost:${WEB_PORT}`,
  NEXTAUTH_SECRET: NOT_A_KEY,
  JWT_SECRET: NOT_A_KEY,
  CSRF_SECRET: NOT_A_KEY,
  CRON_SECRET: NOT_A_KEY,
  MAILTRAP_API_KEY: NOT_A_KEY,
  SENDER_EMAIL: 'noreply@example.test',
  HCAPTCHA_SECRET: NOT_A_KEY,
  NEXT_PUBLIC_HCAPTCHA_SITE_KEY: 'journey-site-key',
  NEXT_TELEMETRY_DISABLED: '1',
  // The live server runs in UTC, and a time read in the wrong zone would pass unseen on a machine in Brisbane.
  TZ: 'UTC',
  JOURNEYS_MAILBOX: `http://127.0.0.1:${MAILBOX_PORT}`,
  JOURNEYS_MAILBOX_PORT: String(MAILBOX_PORT),
});
const build = process.env.JOURNEYS_SKIP_BUILD === '1' ? '' : 'npm run build && ';

export default defineConfig({
  testDir: process.env.JOURNEYS_TEST_DIR ?? HERE,
  testMatch: '*.spec.ts',
  outputDir: path.join(APP_DIR, 'test-results/journeys'),
  globalSetup: path.join(HERE, 'outage-switch.ts'),
  fullyParallel: true,
  forbidOnly: true,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    channel: 'chromium',
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: 'en-AU',
    timezoneId: 'Australia/Brisbane',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'tablet',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 768, height: 1024 },
        hasTouch: true,
      },
    },
    {
      name: 'phone',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: [
    {
      command: 'node e2e/journeys/mailbox.mjs',
      cwd: APP_DIR,
      url: `http://127.0.0.1:${MAILBOX_PORT}/__health`,
      env,
      timeout: 15_000,
    },
    {
      command: `node e2e/journeys/throwaway.mjs && ${build}npx prisma db push --skip-generate --accept-data-loss && node --require ./e2e/journeys/only-this-machine.cjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p ${WEB_PORT}`,
      cwd: APP_DIR,
      url: `http://localhost:${WEB_PORT}/contact`,
      env,
      timeout: 1_500_000,
    },
  ],
});
