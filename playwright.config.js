import { defineConfig, devices } from '@playwright/test';

const PORT = 5174;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'handy', use: { ...devices['iPhone 13'], browserName: 'chromium', channel: process.env.CI ? undefined : 'chrome' } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    // iPad Pro 13" quer, mit Touch: Tischmodus ist standardmaessig an.
    { name: 'ipad', use: { ...devices['iPad Pro 11 landscape'], viewport: { width: 1376, height: 1032 }, browserName: 'chromium', channel: process.env.CI ? undefined : 'chrome' } },
  ],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
  },
});
