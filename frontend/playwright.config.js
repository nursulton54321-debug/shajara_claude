// Smoke test sozlamasi — `npm run e2e`.
//
// Backend alohida ishga tushiriladi (CI da workflow, lokalda qo'lda),
// frontend esa shu yerdan `vite preview` bilan ko'tariladi: tekshiruv
// haqiqiy build ustida ketsin, dev serverda emas.
import { defineConfig } from '@playwright/test'

const PORT = process.env.E2E_PORT || 4173
const API  = process.env.E2E_API  || 'http://127.0.0.1:8000'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // CI da bitta ishchi — Render'dagidek yagona backend worker'ini
  // bir vaqtda bir necha sahifa bilan bo'g'ib qo'ymaslik uchun
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Keng oyna: yopishqoq sarlavha tugmalarni to'sib qo'ymasin
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
  },
  webServer: {
    // --host 127.0.0.1: aks holda vite faqat IPv6 localhost'ga bog'lanadi
    command: `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { VITE_API_URL: API },
  },
})
