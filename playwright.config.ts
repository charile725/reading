import { loadEnvFile } from 'node:process'
import { defineConfig } from '@playwright/test'

loadEnvFile('.env.local')
const port = 3217

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: { baseURL: `http://localhost:${port}`, channel: 'chrome', locale: 'zh-TW', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // 測試跑正式建置的版本，請先執行 npm run build
  webServer: { command: `npx next start -H localhost -p ${port}`, url: `http://localhost:${port}/manifest.webmanifest`, reuseExistingServer: true, timeout: 30_000 },
})
