import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4180',
    browserName: 'chromium',
    channel: process.env.PW_CHANNEL ?? 'msedge',
    headless: true,
    viewport: { width: 420, height: 760 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 4180 --strictPort',
    url: 'http://127.0.0.1:4180/taskpane.html',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
