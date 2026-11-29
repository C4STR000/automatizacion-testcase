import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'https://umsspira-sooty.vercel.app/',
    trace: 'on-first-retry',
    headless: Boolean(process.env.CI),
    launchOptions: { slowMo: process.env.CI ? 0 : 700 },
  },
  projects: [
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});