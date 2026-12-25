import { defineConfig, devices } from '@playwright/test';

/** The page under test: Vite while developing, or the gateway of `pnpm stack:up`. */
const address = process.env.ERSA_URL ?? 'http://localhost:4830';

const chromium = {
  ...devices['Desktop Chrome'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
};

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  workers: 4,
  timeout: 40_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: address,
    locale: 'pt-BR',
    // The certificate of this machine is signed by its own OpenBao.
    ignoreHTTPSErrors: true,
    actionTimeout: 10_000,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: chromium,
    },
    {
      name: 'firefox',
      // The presentation only answers to this very machine, and Firefox runs in a container.
      testIgnore: 'site.spec.ts',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: {
          firefoxUserPrefs: {
            'media.navigator.streams.fake': true,
            'media.navigator.permission.disabled': true,
          },
        },
      },
    },
    { name: 'extremes', testDir: 'extremes', timeout: 90_000, use: chromium },
  ],
});
