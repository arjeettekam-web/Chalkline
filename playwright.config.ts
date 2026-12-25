import { defineConfig } from '@playwright/test'

// Tests run against the production build, service worker included.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173', channel: 'chrome', viewport: { width: 1360, height: 860 } },
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120_000 },
})
