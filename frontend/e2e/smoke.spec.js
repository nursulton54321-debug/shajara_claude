// ── Smoke test: sahifalar haqiqatan ochiladimi ───────────────────
//
// `vite build` sintaksisni tekshiradi, ishlashini emas. Shu tufayli
// `FAMILY_TITLE is not defined` build'dan muammosiz o'tib, prodda
// shajara kitobini butunlay buzgan edi. Bu test o'sha turdagi
// xatoni tutadi: har bir sahifa chizilishi va konsolda xato
// qolmasligi kerak.
import { test, expect, request as apiRequest } from '@playwright/test'

const API  = process.env.E2E_API  || 'http://127.0.0.1:8000'
const USER = process.env.E2E_USER || 'ci_bot'
const PASS = process.env.E2E_PASS

// Konsoldagi shovqin — kodga aloqasi yo'q, xato deb sanalmaydi
const SHOVQIN = [
  'React Router Future Flag',
  'Download the React DevTools',
  'when fetching the script',          // service worker, dev/preview da
  'Failed to load resource',           // rasm yo'qligi sahifani buzmaydi
]
const shovqinmi = (s) => SHOVQIN.some(n => s.includes(n))

/** Kirish — UI formasi emas, API orqali. */
async function kirish() {
  if (!PASS) throw new Error('E2E_PASS berilmagan')
  const ctx = await apiRequest.newContext()
  const res = await ctx.post(`${API}/api/auth/login/`, {
    data: { username: USER, password: PASS },
  })
  if (!res.ok()) throw new Error(`login ${res.status()}: ${await res.text()}`)
  const { access, refresh, user } = await res.json()
  await ctx.dispose()
  return { access, refresh, user }
}

const SAHIFALAR = [
  { yol: '/tree',          kutilgan: /Shajara daraxti/i },
  { yol: '/dashboard',     kutilgan: /Sinovov/i },
  { yol: '/persons',       kutilgan: /Sinovov/i },
  { yol: '/statistics',    kutilgan: /statistik/i },
  { yol: '/relationship',  kutilgan: /qarindosh|munosabat/i },
  { yol: '/persons/add',   kutilgan: /ism|saqlash/i },
]

test.describe('Sahifalar ochiladi', () => {
  let sessiya

  test.beforeAll(async () => { sessiya = await kirish() })

  test.beforeEach(async ({ page }) => {
    // PIN darvozasi va kirish — sahifa skripti ishlashidan oldin.
    // PrivateRoute zustand saqlagan `auth` holatiga qaraydi, shuning
    // uchun refresh tokenning o'zi yetmaydi: user ham kerak.
    await page.addInitScript(([s]) => {
      localStorage.setItem('refresh', s.refresh)
      localStorage.setItem('auth', JSON.stringify({
        state: { user: s.user, token: s.access }, version: 0,
      }))
      sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
      // Tanishtiruv oynasi butun ekranni to'sadi (z-index 99999)
      localStorage.setItem('onboarding_done', '1')
    }, [sessiya])
  })

  for (const { yol, kutilgan } of SAHIFALAR) {
    test(`${yol} — xatosiz chiziladi`, async ({ page }) => {
      const xatolar = []
      page.on('console', m => {
        if (m.type() === 'error' && !shovqinmi(m.text())) xatolar.push(m.text())
      })
      page.on('pageerror', e => xatolar.push(`pageerror: ${e.message}`))

      await page.goto(yol, { waitUntil: 'domcontentloaded' })
      // Ma'lumot kelishi va chizilishi uchun
      await expect(page.locator('body')).toContainText(kutilgan, { timeout: 20000 })

      expect(xatolar, `${yol} da konsol xatosi`).toEqual([])
    })
  }
})

test('Login sahifasi kirishsiz ham ochiladi', async ({ page }) => {
  const xatolar = []
  page.on('pageerror', e => xatolar.push(e.message))
  await page.goto('/login', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('body')).toContainText(/PIN|kirish/i, { timeout: 15000 })
  expect(xatolar).toEqual([])
})

// ── Shajara kitobi ───────────────────────────────────────────────
//
// `FAMILY_TITLE is not defined` aynan shu yo'lda portlagan va
// `vite build` dan muammosiz o'tgan edi: kitob faqat tugma
// bosilganda tuziladi, shuning uchun sahifani ochishning o'zi
// yetmaydi. Shu sababli tugma haqiqatan bosiladi.
test('Shajara kitobi PDF tuziladi', async ({ page }) => {
  const sessiya = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({
      state: { user: s.user, token: s.access }, version: 0,
    }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [sessiya])

  const xatolar = []
  page.on('console', m => {
    if (m.type() === 'error' && !shovqinmi(m.text())) xatolar.push(m.text())
  })
  page.on('pageerror', e => xatolar.push(`pageerror: ${e.message}`))

  await page.goto('/statistics', { waitUntil: 'domcontentloaded' })

  const yuklash = page.waitForEvent('download', { timeout: 90_000 })
  await page.getByText('Shajara kitobi', { exact: false }).first().click()

  const fayl = await yuklash
  expect(fayl.suggestedFilename()).toMatch(/\.pdf$/i)
  expect(xatolar, 'kitob tuzishda konsol xatosi').toEqual([])
})

// ── Global qidiruv ───────────────────────────────────────────────
//
// GlobalSearch AppShell ichida, ya'ni har bir sahifada turadi.
// Ilgari u mount bo'lishi bilan butun shajarani so'rardi — qidiruv
// umuman ochilmasa ham. Bu test o'sha holat qaytib kelmasligi uchun.
test('Qidiruv ro\'yxati faqat ochilganda yuklanadi', async ({ page }) => {
  const sessiya = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({
      state: { user: s.user, token: s.access }, version: 0,
    }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [sessiya])

  const royxatSorovlari = []
  page.on('request', r => {
    if (r.url().includes('/api/persons/?') && r.url().includes('page_size=5000')) {
      royxatSorovlari.push(r.url())
    }
  })

  await page.goto('/tree', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('body')).toContainText(/Shajara daraxti/i, { timeout: 20000 })
  await page.waitForTimeout(2500)
  expect(royxatSorovlari, 'qidiruv ochilmasdan ro\'yxat so\'ralmasin').toEqual([])

  // Ctrl+K — qidiruvni ochamiz
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(2500)
  expect(royxatSorovlari.length, 'ochilgach bir marta so\'ralsin').toBe(1)

  // Haqiqatan qidiradimi
  await page.keyboard.type('Sinovov')
  await expect(page.locator('body')).toContainText(/Sinovov/i, { timeout: 10000 })
})
