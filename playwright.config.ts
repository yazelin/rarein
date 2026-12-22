import { existsSync, globSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright'
import { defineConfig } from 'playwright/test'

const chrome = homedir() + '/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome'
const executablePath = existsSync(chrome) ? chrome : existsSync(chromium.executablePath()) ? undefined :
  globSync(homedir() + '/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell').sort().pop()
const baseURL = 'http://127.0.0.1:5178'
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: '/tmp/rarein-playwright',
  workers: 1,
  use: { launchOptions: { executablePath }, baseURL, browserName: 'chromium', actionTimeout: 8000 },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 5178 --strictPort', url: baseURL },
})
