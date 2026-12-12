import { defineConfig } from 'vitest/config'

// Vitest — sof mantiq testlari (brauzer kerak emas, tez ishlaydi).
// Sahifalar haqiqatan ochilishini e2e/ dagi Playwright tekshiradi;
// uni Vitest ko'tarib ketmasligi uchun chetlab o'tiladi.
export default defineConfig({
  test: {
    include: ['src/**/*.test.{js,jsx}'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    environment: 'node',
  },
})
