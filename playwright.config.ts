import { defineConfig } from '@playwright/test';

// Browser smoke tests: a script plays the part of a user in a real Chrome window.
// Files are named *.e2e.ts so Vitest (which picks up *.test.ts / *.spec.ts) leaves them alone.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5173',
    // Playwright's own Chromium (installed with `npx playwright install chromium`), kept in
    // Playwright's cache folder. Launching the Chrome in /Applications makes macOS ask for
    // permission to modify apps, so the tests stay away from it.
    browserName: 'chromium',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    // Each test starts as a returning visitor, so it opens on the app rather than the first-visit welcome
    // screen; e2e/home.e2e.ts starts with nothing saved to check the welcome itself.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:5173', localStorage: [{ name: 'sw-welcomed', value: '1' }] }] },
  },
  // Starts the dev server for the tests, or reuses one that is already running.
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
  },
});
