import { defineConfig } from '@playwright/test';

// Browser tests for the standalone client. Set BROWSER_CHANNEL=msedge (or chrome)
// to use an installed browser with GPU acceleration instead of Playwright's Chromium.
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:5180',
    viewport: { width: 1280, height: 720 },
    ...(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}),
    launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:5180/last-shell/', reuseExistingServer: true },
});
