import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests', testMatch: '*.spec.js', timeout: 30_000, workers: 2,
  // Ekran görüntüsü taban çizgileri işletim sistemine göre ayrı durur; ilk çalıştırma kendi tabanını oluşturur.
  updateSnapshots: 'missing',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  // Farklı bir Chrome kullanmak için: CHROME_PATH=/yol/chrome npm run test:e2e
  use: { launchOptions: { executablePath: process.env.CHROME_PATH || undefined }, baseURL: 'http://localhost:4173', viewport: { width: 1280, height: 800 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' },
  webServer: { command: 'node scripts/serve.js', url: 'http://localhost:4173', env: { PORT: '4173', GEMINI_API_KEY: '', OPENROUTER_API_KEY: '' }, reuseExistingServer: false },
});
