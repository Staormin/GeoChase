import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const cpus = os.availableParallelism?.() ?? os.cpus().length;

/*
 * The longest specs run first: started last, they would keep the run going after every other
 * worker has finished.
 */
const LONG_SPECS = ['**/ui/history-capacity.spec.ts'];
const baseURL = process.env.GEOCHASE_TEST_URL || 'http://localhost:3000';

/**
 * Playwright configuration for E2E testing
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: '**/deployment.spec.ts',

  /* Run tests in files in parallel */
  fullyParallel: true,

  /* Fail the build on CI if you accidentally left test.only in the source code */
  forbidOnly: !!process.env.CI,

  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,

  /*
   * Each worker drives its own browser, and the run is CPU-bound: beyond cpus - 2 workers,
   * every test slows down. Six workers already saturate eight cores.
   */
  workers: Math.min(6, Math.max(1, cpus - 2)),

  /* Reporter to use - 'list' for fast console output, 'html' for detailed reports */
  reporter: process.env.CI ? 'html' : 'list',

  /* Multi-step journeys include menu transitions and project reloads. */
  timeout: 30_000,

  /*
   * Passing assertions return as soon as they hold. The longer limit only covers peaks of the
   * saturated CPU, such as pdf.js starting its worker while five other browsers are busy.
   */
  expect: { timeout: 10_000 },

  /* Stop immediately on first failure */
  maxFailures: 1,

  /* Shared settings for all the projects below */
  use: {
    /* Base URL to use in actions like `await page.goto('/')` */
    baseURL,

    /* Disable trace for faster execution (enable on-first-retry if debugging needed) */
    trace: 'off',

    /* Screenshot on failure */
    screenshot: 'only-on-failure',

    /* Disable video recording for speed (screenshots are sufficient) */
    video: 'off',

    /* Faster action timeout */
    actionTimeout: 10_000,
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium-long',
      testMatch: LONG_SPECS,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      testIgnore: ['**/deployment.spec.ts', ...LONG_SPECS],
      use: { ...devices['Desktop Chrome'] },
    },

    // Uncomment to test on Firefox
    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },

    // Uncomment to test on WebKit (Safari)
    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },
  ],

  /*
   * Tests run against the production bundle: every test opens a fresh browser context with
   * an empty cache, and the dev server would serve it hundreds of unbundled modules each time.
   * E2E_DEV_SERVER=1 uses the dev server instead, e.g. to debug with source maps.
   */
  webServer: {
    command: process.env.E2E_DEV_SERVER ? 'npm run dev' : 'npm run test:e2e:serve',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180 * 1000, // Building the bundle comes first.
  },
});
