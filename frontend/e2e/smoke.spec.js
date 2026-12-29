// ── Smoke test: sahifalar haqiqatan ochiladimi ───────────────────
//
// `vite build` sintaksisni tekshiradi, ishlashini emas. Shu tufayli
// `FAMILY_TITLE is not defined` build'dan muammosiz o'tib, prodda
// shajara kitobini butunlay buzgan edi. Bu test o'sha turdagi
// xatoni tutadi: har bir sahifa chizilishi va konsolda xato
// qolmasligi kerak.
import { test, expect, request as apiRequest } from '@playwright/test'
import zlib from 'node:zlib'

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

/** Kirish — UI formasi emas, API orqali. Bir marta: login urinishlari cheklangan. */
let kirilgan
const kirish = () => (kirilgan ??= yangiKirish())

async function yangiKirish() {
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
for (const [nomi, tugma] of [
  ['Shajara kitobi PDF tuziladi', 'Shajara kitobi'],
  ['Bir varaqli shajara A4 da tuziladi', 'Bir varaqda (A4)'],
  ['Bir varaqli shajara A3 da tuziladi', 'Bir varaqda (A3)'],
]) test(nomi, async ({ page }) => {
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
  await page.getByRole('button', { name: tugma }).click()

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

// ── Rasm yuborishdan oldin kichrayadimi ─────────────────────────
//
// Backend rasmni baribir 800x800 WebP ga keltiradi, LEKIN faylni
// to'liq qabul qilib bo'lgandan keyin. Ya'ni telefondagi 5 MB lik
// surat butunlay serverga chiqib ketardi. Bu test o'sha holat
// qaytib kelmasligi uchun: so'rov hajmi haqiqatan o'lchanadi.

/** Siqilmaydigan katta PNG — fixture faylni repoga qo'ymaslik uchun. */
function kattaPng(tomon = 1200) {

  const jadval = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    jadval[n] = c >>> 0
  }
  const crc = (buf) => {
    let c = 0xFFFFFFFF
    for (const b of buf) c = jadval[(c ^ b) & 0xFF] ^ (c >>> 8)
    return (c ^ 0xFFFFFFFF) >>> 0
  }
  const bolak = (nom, data) => {
    const uzunlik = Buffer.alloc(4); uzunlik.writeUInt32BE(data.length)
    const tana = Buffer.concat([Buffer.from(nom, 'ascii'), data])
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(tana))
    return Buffer.concat([uzunlik, tana, c])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(tomon, 0); ihdr.writeUInt32BE(tomon, 4)
  ihdr[8] = 8; ihdr[9] = 2   // 8 bit, RGB

  // Tasodifiy piksellar — siqilib ketmasin, hajm haqiqiy bo'lsin
  const xom = Buffer.alloc(tomon * (1 + tomon * 3))
  for (let y = 0; y < tomon; y++) {
    const boshi = y * (1 + tomon * 3)
    xom[boshi] = 0
    for (let i = 1; i <= tomon * 3; i++) xom[boshi + i] = (Math.random() * 256) | 0
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    bolak('IHDR', ihdr),
    bolak('IDAT', zlib.deflateSync(xom, { level: 1 })),
    bolak('IEND', Buffer.alloc(0)),
  ])
}

test('Rasm serverga kichraytirilib yuboriladi', async ({ page }) => {
  const sessiya = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({
      state: { user: s.user, token: s.access }, version: 0,
    }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [sessiya])

  const png = kattaPng(1200)
  expect(png.length, 'sinov rasmi haqiqatan katta bo\'lsin').toBeGreaterThan(3 * 1024 * 1024)

  // Playwright multipart tanasini ko'rsatmaydi (postDataBuffer null,
  // requestBodySize 0), shuning uchun ilova FormData'ga qo'ygan
  // faylning aynan o'zini o'lchaymiz — bu yuboriladigan bayt.
  await page.addInitScript(() => {
    window.__qoyilganFayllar = []
    const asl = FormData.prototype.append
    FormData.prototype.append = function (nom, qiymat, ...qolgan) {
      if (qiymat && typeof qiymat === 'object' && typeof qiymat.size === 'number') {
        window.__qoyilganFayllar.push({ nom, hajm: qiymat.size, turi: qiymat.type })
      }
      return asl.call(this, nom, qiymat, ...qolgan)
    }
  })

  await page.goto('/persons/add', { waitUntil: 'domcontentloaded' })
  // Nom har safar boshqa: aks holda bu test o'zi yaratgan shaxsni
  // keyingi yurishda takror deb topadi va saqlash to'xtaydi
  const belgi = String(Date.now()).slice(-7)
  await page.getByPlaceholder('Dilmonov').fill(`Rasmli${belgi}`)
  await page.getByPlaceholder('Nursulton').fill(`Sinov${belgi}`)
  await page.getByPlaceholder('1', { exact: true }).fill('1')   // nechanchi farzand
  await page.getByText(/Erkak/).first().click()                 // jins majburiy
  await page.locator('#photo-input').setInputFiles({
    name: 'katta.png', mimeType: 'image/png', buffer: png,
  })
  // Kichraytirish tugashini kutamiz
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: /Saqlash/ }).first().click()

  const oqim = () => page.evaluate(
    () => (window.__qoyilganFayllar || []).find(f => f.nom === 'photo') || null)

  await expect.poll(oqim, { timeout: 30000 }).not.toBeNull()
  const rasm = await oqim()

  // 4 MB lik PNG o'rniga 800x800 WebP ketishi kerak
  expect(rasm.turi).toBe('image/webp')
  expect(rasm.hajm, `yuborilgan: ${rasm.hajm} bayt, asli: ${png.length} bayt`)
    .toBeLessThan(500 * 1024)
  expect(rasm.hajm).toBeGreaterThan(5 * 1024)   // rasm umuman ketmay qolmasin
  console.log(`rasm: ${png.length} bayt -> ${rasm.hajm} bayt`)
})

// ── Takror shaxs ogohlantirishi ──────────────────────────────────
//
// Mantiq src/__tests__/duplicates.test.js da sinaladi; bu yerda
// ogohlantirish haqiqatan ekranga chiqishi va saqlashni to'xtatishi
// tekshiriladi.
test('Takror shaxs saqlashdan oldin ogohlantiradi', async ({ page }) => {
  const sessiya = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({
      state: { user: s.user, token: s.access }, version: 0,
    }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [sessiya])

  // ci_seed ekkan shaxslardan birini olamiz
  const ctx = await apiRequest.newContext()
  const javob = await ctx.get(`${API}/api/persons/?page_size=5000`, {
    headers: { Authorization: `Bearer ${sessiya.access}` },
  })
  // Ro'yxat API bo'laklarni bermaydi — full_name ni bo'lamiz
  const bor = (await javob.json()).find(p => p.birth_date && p.full_name?.includes(' '))
  await ctx.dispose()
  expect(bor, 'namuna shajarada sanasi bor shaxs bo\'lsin').toBeTruthy()
  const [familiya, ...qolgan] = bor.full_name.split(/\s+/)
  const ism = qolgan.join(' ')

  let saqlandi = false
  page.on('request', r => {
    if (r.method() === 'POST' && r.url().includes('/api/persons/')) saqlandi = true
  })

  await page.goto('/persons/add', { waitUntil: 'domcontentloaded' })
  await page.getByPlaceholder('Dilmonov').fill(familiya)
  await page.getByPlaceholder('Nursulton').fill(ism)
  await page.getByPlaceholder('1', { exact: true }).fill('1')
  await page.getByText(bor.gender === 'female' ? /Ayol/ : /Erkak/).first().click()
  await page.locator('input[type="date"]').first().fill(bor.birth_date)

  await page.getByRole('button', { name: /Saqlash/ }).first().click()

  // Ogohlantirish chiqishi kerak
  await expect(page.locator('body'))
    .toContainText(/allaqachon bormi|O'xshash shaxslar topildi/, { timeout: 20000 })

  // Va saqlash hali ketmagan bo'lishi kerak
  expect(saqlandi, 'ogohlantirish saqlashni to\'xtatsin').toBe(false)
})

// "Saqlash" bosilgach avval takrorlar qidiriladi va bu sekin bo'lishi
// mumkin. Shu orada tugma yana bosilsa, ilgari bitta odam ikki marta
// yozilib, turmush o'rtog'iga ham ikkita oila ochilardi.
test('Saqlash ikki marta bosilsa ham shaxs bir marta yoziladi', async ({ page }) => {
  const s = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [s])
  let yozildi = 0
  await page.route(/\/api\/persons\/(\?.*)?$/, async r => {
    if (r.request().method() === 'POST') {
      yozildi += 1
      return r.fulfill({ status: 201, json: { id: 1 } })
    }
    await new Promise(ok => setTimeout(ok, 800))
    return r.continue()
  })

  await page.goto('/persons/add', { waitUntil: 'domcontentloaded' })
  await page.getByPlaceholder('Dilmonov').fill('Yagonayev')
  await page.getByPlaceholder('Nursulton').fill('Betakror')
  await page.getByPlaceholder('1', { exact: true }).fill('1')
  await page.getByText(/Erkak/).first().click()
  await page.getByRole('button', { name: /Saqlash/ }).first().evaluate(async b => {
    b.click()
    b.click()
    await new Promise(ok => setTimeout(ok, 200))
    b.click()
  })
  await expect.poll(() => yozildi, { timeout: 15000 }).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  expect(yozildi).toBe(1)
})

// Ogohlantirish ilgari ham bor edi, lekin ro'yxatda yo'q `father`
// maydoniga qaragani uchun hech qachon chiqmagan.
test('Farzand raqami takrorlansa ogohlantiradi va bo\'sh raqamni taklif qiladi', async ({ page }) => {
  const s = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [s])
  const ctx = await apiRequest.newContext()
  const royxat = await (await ctx.get(`${API}/api/persons/?page_size=5000`, {
    headers: { Authorization: `Bearer ${s.access}` },
  })).json()
  await ctx.dispose()
  const bola = royxat.find(p => p.father_id && p.child_number === 1)
  const ota = royxat.find(p => p.id === bola.father_id)
  let yozildi = 0
  await page.route(/\/api\/persons\/(\?.*)?$/, r => {
    if (r.request().method() !== 'POST') return r.continue()
    yozildi += 1
    return r.fulfill({ status: 201, json: { id: 1 } })
  })

  await page.goto('/persons/add', { waitUntil: 'domcontentloaded' })
  await page.getByPlaceholder('Dilmonov').fill('Yagonayev')
  await page.getByPlaceholder('Nursulton').fill('Betakror')
  await page.getByText(/Erkak/).first().click()
  await page.locator('select').filter({ has: page.locator(`option[value="${ota.id}"]`) }).first().selectOption(String(ota.id))
  await page.getByPlaceholder('1', { exact: true }).fill('1')
  await expect(page.getByText(`1-farzand bor: ${bola.full_name}`)).toBeVisible()

  await page.getByRole('button', { name: /Saqlash/ }).first().click()
  await expect(page.getByText('Farzand raqami takrorlanyapti')).toBeVisible({ timeout: 15000 })
  expect(yozildi).toBe(0)
  await page.getByRole('button', { name: /Bekor|Yo'q/ }).last().click()

  await page.getByRole('button', { name: /Bo'sh raqamni qo'yish/ }).click()
  await expect(page.getByText(/1-farzand bor:/)).toBeHidden()
  await page.getByRole('button', { name: /Saqlash/ }).first().click()
  await expect.poll(() => yozildi, { timeout: 15000 }).toBe(1)
})

// ── Oynalarda klaviatura ─────────────────────────────────────────
//
// Oynalar oddiy div bilan chizilgan: Escape ishlamasdi, Tab fokusni
// oyna ortidagi sahifaga olib chiqib ketardi, yopilgach fokus
// qayerda qolgani noma'lum edi. hooks/useModalA11y.js shuni hal
// qiladi — bu test haqiqatan ishlashini tekshiradi.
test('Oyna klaviatura bilan boshqariladi', async ({ page }) => {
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

  await page.goto('/tree', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('body')).toContainText(/Shajara daraxti/i, { timeout: 20000 })

  const oyna = page.locator('[role="dialog"]')

  // ── Qidiruv oynasi ──
  await expect(oyna).toHaveCount(0)          // yopiq holda oyna yo'q
  await page.keyboard.press('Control+k')
  await expect(oyna).toHaveCount(1)
  await expect(oyna).toHaveAttribute('aria-modal', 'true')
  await expect(oyna).toHaveAttribute('aria-label', /qidiruv/i)

  // Qidiruv o'z kiritmasini fokuslaydi — hook uni tortib olmasligi kerak
  const fokusTeg = await page.evaluate(() => document.activeElement?.tagName)
  expect(fokusTeg, 'qidiruv kiritmasi fokusda qolsin').toBe('INPUT')

  // Tab bosilganda fokus oyna ichida qolishi kerak
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    const ichidami = await page.evaluate(() =>
      !!document.querySelector('[role="dialog"]')?.contains(document.activeElement))
    expect(ichidami, `${i + 1}-Tab dan keyin fokus oyna ichida bo'lsin`).toBe(true)
  }

  // Escape yopadi
  await page.keyboard.press('Escape')
  await expect(oyna).toHaveCount(0)

  // ── Shaxs oynasi ──
  await page.locator('.react-flow__node').first().click()
  await expect(oyna).toHaveCount(1, { timeout: 15000 })
  await expect(oyna).toHaveAttribute('aria-label', /ma'lumot/i)

  await page.keyboard.press('Escape')
  await expect(oyna).toHaveCount(0)

  expect(xatolar, 'oynalarda konsol xatosi').toEqual([])
})

// ── Telefon: hech bir sahifa yonga surilmasin, menyu ishlasin ─────
//
// Tugmalar qatori ekrandan chiqib ketsa, foydalanuvchi bo'lim borligini
// bilmay qoladi — "Bildirishnomalar"ni shu sabab topa olishmagan edi.
const TELEFON_SAHIFALARI = [
  ...SAHIFALAR.map(s => s.yol),
  '/my-profile', '/notifications', '/persons/3', '/persons/3/edit',
  '/admin/link', '/admin/reminders', '/admin/users', '/admin/settings', '/admin/audit',
]

for (const eni of [320, 360, 412]) {
  test(`Telefon ${eni}px — sahifalar ekranga sig'adi, menyu ochiladi`, async ({ page }) => {
    test.setTimeout(90000)
    const sessiya = await kirish()
    await page.setViewportSize({ width: eni, height: 740 })
    await page.addInitScript(([s]) => {
      localStorage.setItem('refresh', s.refresh)
      localStorage.setItem('auth', JSON.stringify({
        state: { user: s.user, token: s.access }, version: 0,
      }))
      sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
      localStorage.setItem('onboarding_done', '1')
    }, [sessiya])

    const toshgan = []
    for (const yol of TELEFON_SAHIFALARI) {
      await page.goto(yol, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('.shell-main')).toBeVisible({ timeout: 15000 })
      await expect(page).toHaveURL(new RegExp(`${yol}$`))
      await page.waitForLoadState('networkidle').catch(() => {})
      const olchash = () => page.evaluate(() => {
        const m = document.querySelector('.shell-main')
        const surilma = [m, ...m.querySelectorAll('*')].filter(e =>
          e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 &&
          (e === m || /auto|scroll/.test(getComputedStyle(e).overflowX)) &&
          !/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName))
        return surilma.map(e => `${e.className || e.tagName}: ${e.scrollWidth}/${e.clientWidth}`)
      })
      const ortiqcha = await olchash()
      // Statistikaning har bir bo'limi va ochilgan filtrlari ham sig'sin
      if (yol === '/statistics') {
        const bolimlar = page.locator('.st-tabs button')
        await expect(bolimlar).toHaveCount(6)
        for (let i = 1; i < 6; i++) {
          await bolimlar.nth(i).click()
          if (i === 5) await page.getByRole('button', { name: /Filtrlar/ }).click()
          ortiqcha.push(...await olchash())
        }
        await expect(page.getByRole('button', { name: 'Keksalar' })).toBeVisible()
      }
      if (ortiqcha.length) toshgan.push(`${yol} → ${ortiqcha.join(', ')}`)
    }
    expect(toshgan).toEqual([])

    await page.getByRole('button', { name: 'Menyu' }).click()
    const bolim = page.getByRole('button', { name: /Bildirishnomalar/ })
    await expect(bolim).toBeInViewport({ ratio: 1 })
    await bolim.click()
    await expect(page).toHaveURL(/\/notifications$/)
    await expect(page.getByText("Barcha bo'limlar")).toBeHidden()
  })
}

// ── PIN foni: portretlar faqat avval kirilgan qurilmada ─────────
// PIN sahifasi parolsiz ochiladi — begona odam rasm ko'rmasligi shart.
test("PIN fonida portret faqat kirilgan qurilmada, chiqilsa o'chadi", async ({ page }) => {
  const xatolar = []
  page.on('pageerror', e => xatolar.push(String(e)))
  const mediaSorovlari = []
  page.on('request', r => { if (/photo|media/.test(r.url())) mediaSorovlari.push(r.url()) })
  const fon = page.locator('canvas[data-portret]')

  // Begona qurilma
  await page.goto('/')
  await expect(fon).toHaveAttribute('data-portret', '0')
  expect(mediaSorovlari).toEqual([])

  // Avval kirilgan qurilma
  await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 48
    const x = c.getContext('2d')
    x.fillStyle = '#c96'
    x.fillRect(0, 0, 48, 48)
    const rasm = c.toDataURL('image/jpeg')
    localStorage.setItem('pin_portretlar', JSON.stringify({ vaqt: Date.now(),
      rasmlar: [{ jins: 'male', rasm }, { jins: 'female', rasm }, { jins: 'male', rasm: 'data:image/jpeg;base64,buzuq' }] }))
  })
  await page.reload()
  await expect(fon).toHaveAttribute('data-portret', '2')
  await page.waitForTimeout(1500)

  // Akkauntdan chiqish nusxalarni o'chiradi
  const s = await kirish()
  await page.evaluate(s => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    localStorage.setItem('onboarding_done', '1')
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
  }, s)
  await page.goto('/dashboard')
  await page.getByText('Akkauntdan chiqish').first().click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('pin_portretlar'))).toBeNull()
  expect(xatolar).toEqual([])
})

test("PIN bilan kirilgach portretlar kichik nusxada saqlanadi", async ({ browser, baseURL }) => {
  // Service worker orqali ketgan so'rovni page.route ushlay olmaydi
  const ctx = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const s = await kirish()
  await page.addInitScript(s => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    localStorage.setItem('onboarding_done', '1')
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
  }, s)
  await page.route(/\/api\/persons\/\?.*page_size=5000/, r => r.fulfill({ json: [
    { id: 1, gender: 'male', photo_url: 'https://rasm.test/a.png' },
    { id: 2, gender: 'female', photo_url: 'https://rasm.test/b.png' },
    { id: 3, gender: 'male', photo_url: '' },
  ] }))
  await page.route('https://rasm.test/**', r => r.fulfill({
    contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: kattaPng(300) }))
  await page.goto('/dashboard')
  const oqi = () => page.evaluate(() => JSON.parse(localStorage.getItem('pin_portretlar'))?.rasmlar)
  await expect.poll(async () => (await oqi())?.map(r => r.jins), { timeout: 25000 }).toEqual(['male', 'female'])
  for (const r of await oqi()) expect(r.rasm.length).toBeLessThan(8000)
  await ctx.close()
})

test("PIN o'zi tekshiriladi va natijasi aytiladi", async ({ page }) => {
  let javob = 400
  const yuborilgan = []
  await page.route('**/api/auth/verify-pin/', async r => {
    yuborilgan.push(r.request().postDataJSON().pin)
    await r.fulfill({ status: javob, json: javob === 200 ? { ok: true } : { ok: false } })
  })
  await page.goto('/')
  // Server sekin bo'lsa "Server uyg'onmoqda" oynasi ham role=status bilan chiqadi
  const holat = page.locator('.pg-xabar[role=status]')
  const qiymat = () => page.locator('.pg-doira input').evaluateAll(e => e.map(x => x.value).join(''))

  await page.getByLabel('1-raqam').click()
  await page.keyboard.type('123')
  expect(yuborilgan).toEqual([])
  await page.keyboard.type('4')
  await expect(holat).toContainText("noto'g'ri")
  await expect.poll(qiymat).toBe('')
  await expect(page.getByLabel('1-raqam')).toBeFocused()

  // Server xatosi "PIN noto'g'ri" deb aytilmasin
  javob = 503
  await page.keyboard.type('5678')
  await expect(holat).toContainText('Server javob bermadi', { timeout: 20000 })
  expect(await qiymat()).toBe('5678')

  javob = 200
  await page.getByRole('button', { name: 'Qayta tekshirish' }).click()
  await expect(holat).toContainText("PIN to'g'ri")
  await expect(page).toHaveURL(/\/tree/)
  expect(yuborilgan).toEqual(['1234', '5678', '5678'])
})

test("Yangi versiya PIN sahifasida o'zi qo'yiladi, ish paytida xalaqit bermaydi", async ({ page }) => {
  const swTayyor = () => page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const yangilandi = () => page.evaluate(() => {
    window.__eski = true
    navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))
  })
  await page.goto('/')
  await swTayyor()
  await page.reload()
  await swTayyor()

  // Raqam yozilayotganda qayta yuklanmaydi, o'chirilgach yuklanadi
  await page.getByLabel('1-raqam').click()
  await page.keyboard.type('1')
  await yangilandi()
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => window.__eski)).toBe(true)
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await page.waitForFunction(() => !window.__eski)

  // Sayt ochiq: forma yo'qolmasin
  const s = await kirish()
  await page.evaluate(s => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    localStorage.setItem('onboarding_done', '1')
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
  }, s)
  await page.goto('/persons/add')
  await swTayyor()
  await yangilandi()
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => window.__eski)).toBe(true)
})

test("Sayt boshqa sahifa ichida (iframe) ko'rinmaydi", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#root')).not.toBeEmpty()
  await page.evaluate(() => {
    document.body.innerHTML = '<iframe id="tuzoq" src="/" width="600" height="600"></iframe>'
  })
  const ichki = page.frameLocator('#tuzoq').locator('html')
  await expect(ichki).toHaveCSS('display', 'none')
})

// ── Qulflash akkauntdan chiqarmasin ──────────────────────────────
// "Saytni qulflash" ilgari login'ni ham o'chirar, PIN dan keyin
// foydalanuvchi login va parolni qaytadan yozishga majbur bo'lardi.
for (const [qurilma, eni] of [['kompyuterda', 1280], ['telefonda', 390]]) {
  test(`Qulflangach faqat PIN so'raladi, akkaunt saqlanadi — ${qurilma}`, async ({ page }) => {
    const s = await kirish()
    await page.setViewportSize({ width: eni, height: 800 })
    await page.route('**/api/auth/verify-pin/', r => r.fulfill({ json: { ok: true } }))
    await page.goto('/login')
    await page.evaluate(([s]) => {
      localStorage.setItem('refresh', s.refresh)
      localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
      localStorage.setItem('onboarding_done', '1')
      sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    }, [s])
    await page.goto('/persons')
    await expect(page.locator('body')).toContainText(/Sinovov/, { timeout: 20000 })

    if (eni < 768) await page.getByRole('button', { name: 'Menyu' }).click()
    await page.getByRole('button', { name: /qulflash/i }).click()
    await expect(page.getByLabel('1-raqam')).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('pin_expires_at'))).toBeNull()

    await page.getByLabel('1-raqam').click()
    await page.keyboard.type('1234')
    await expect(page.getByLabel('1-raqam')).toBeHidden({ timeout: 10000 })
    // Faqat kirganlarga ochiq sahifa login so'ramasdan ochiladi
    await page.goto('/persons')
    await expect(page.locator('body')).toContainText(/Sinovov/, { timeout: 20000 })
    await expect(page).toHaveURL(/\/persons/)
    expect(await page.evaluate(() => !!JSON.parse(localStorage.getItem('auth')).state.user)).toBe(true)
  })
}

// ── Munosabat: aniq nom va tushuntirish ──────────────────────────
// Ilgari uzoq qarindosh "Uzoq qarindosh (4/1)" deb chiqar, AI esa
// tushuntirish o'rniga ikkinchi shaxsga salom-xat yozar edi.
test("Munosabat ikki tomonga aniq nomlanadi va uchinchi shaxsda tushuntiriladi", async ({ browser }) => {
  // Service worker so'rovlarni o'zi yuboradi va soxta ro'yxatni chetlab o'tadi
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 800 } })
  const page = await ctx.newPage()
  const s = await kirish()
  const shaxs = (id, first_name, father_id, yil) => ({
    id, first_name, last_name: 'Sinovov', full_name: `Sinovov ${first_name}`, gender: 'male',
    father_id, mother_id: null, families: [], child_number: 0,
    birth_date: yil ? `${yil}-01-01` : null, death_date: null,
  })
  const oila = [
    shaxs(1, 'Eshmat', null), shaxs(2, 'Davron', 1, 1930), shaxs(3, 'Farhod', 1, 1935),
    shaxs(4, 'Botir', 2, 1960), shaxs(5, 'Celol', 4, 1985), shaxs(6, 'Anvar', 5, 2010),
  ]
  await page.route(/\/api\/persons\/\?/, r => r.fulfill({ json: { count: oila.length, results: oila } }))
  await page.goto('/login')
  await page.evaluate(s => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    localStorage.setItem('onboarding_done', '1')
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
  }, s)
  await page.goto('/relationship')
  for (const [i, ism] of [[0, 'Anvar'], [1, 'Farhod']]) {
    await page.locator('.rel-search-wrap').nth(i).click()
    await page.getByText(`Sinovov ${ism}`, { exact: true }).last().click()
  }
  const natija = page.locator('.rel-result-left')
  await expect(natija).toContainText('Sinovov Anvar — Sinovov Farhodning akasining evarasi.')
  await expect(natija).toContainText('Farhod — Anvarning bobosining amakisi.')

  await page.getByRole('button', { name: /AI orqali tushuntir/ }).click()
  await expect(page.locator('.rel-result-right')).toContainText(
    'Farhod — Anvarning bobosining amakisi. Anvar esa Farhodning akasining evarasi. ' +
    "Ularning eng yaqin umumiy ajdodi — Eshmat: Anvar undan 4 avlod, Farhod esa 1 avlod keyin turadi.",
    { timeout: 20000 })
  // Uzun nom telefonda sahifani yon tomonga cho'zmasin
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await ctx.close()
})

// ── Mustaqil ro'yxatdan o'tish va profil ─────────────────────────
// Yangi odam: PIN kiritilgan (mehmon), hisob ochadi, profilini to'ldiradi,
// o'zini tanlaydi; admin yangi a'zoni ko'radi va so'rovni tasdiqlaydi.
test("Yangi odam ro'yxatdan o'tadi, profilini to'ldiradi, admin tasdiqlaydi", async ({ browser }) => {
  test.setTimeout(90000)
  const s = await kirish()
  const api = await apiRequest.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${s.access}` } })
  const mehmon = await (await api.get(`${API}/api/auth/mehmon/`)).json()
  const login = `azo_${Date.now().toString(36)}`
  const raqam = `99890${String(Date.now()).slice(-7)}`

  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.evaluate(r => {
    localStorage.setItem('onboarding_done', '1')
    sessionStorage.setItem('refresh', r)
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
  }, mehmon.refresh)
  await page.goto('/login')

  await page.getByRole('tab', { name: "Ro'yxatdan o'tish" }).click()
  const oyna = page.getByRole('dialog')
  await oyna.getByLabel('Ism', { exact: true }).fill('Sinovchi')
  await oyna.getByLabel('Login').fill(login)
  const kuch = oyna.getByTestId('parol-kuchi')
  const parol = oyna.getByLabel('Parol (kamida 8 belgi)')
  await parol.fill('12345678')
  await expect(kuch).toContainText('Juda oddiy')
  await parol.fill('Daryolar7')
  await expect(kuch).toContainText("O'rta")
  await parol.fill('Daryo-tog7-Olmazor')
  await expect(kuch).toContainText('Juda kuchli')
  await oyna.getByLabel('Parolni takrorlang').fill('Daryo-tog7-Olmazor')

  const misol = oyna.getByTestId('misol')
  const yech = async () => {
    await expect(misol).toHaveText(/\d+ [+×-] \d+ =/)
    const [, a, amal, b] = (await misol.textContent()).match(/(\d+) ([+×-]) (\d+)/)
    return amal === '+' ? +a + +b : amal === '-' ? a - b : a * b
  }
  const yubor = oyna.getByRole('button', { name: "✓ Ro'yxatdan o'tish" })
  await oyna.getByLabel('Misol javobi').fill(String(await yech() + 1))
  await yubor.click()
  await expect(oyna).toContainText("Hisob noto'g'ri")
  await expect(oyna.getByLabel('Misol javobi')).toHaveValue('')
  await oyna.getByLabel('Misol javobi').fill(String(await yech()))
  await yubor.click()
  await expect(page).toHaveURL(/\/my-profile/, { timeout: 20000 })

  // Oyna keng: ikki ustun yonma-yon
  const ustunlar = page.locator('.prof-grid > *')
  const [chap, ong] = [await ustunlar.nth(0).boundingBox(), await ustunlar.nth(1).boundingBox()]
  expect(ong.x).toBeGreaterThan(chap.x + chap.width - 1)

  await page.getByLabel('Telefon').fill('')
  await page.getByLabel('Telefon').pressSequentially(`abc${raqam}x`)
  await expect(page.getByLabel('Telefon')).toHaveValue(raqam)
  await page.getByRole('button', { name: /^💾 Saqlash/ }).click()

  // Telegram qo'lda yozilmaydi: bir martalik havola botga olib boradi
  await expect(page.getByRole('link', { name: "Telegram'ni bog'lash" })).toHaveAttribute(
    'href', /^https:\/\/t\.me\/\w+\?start=ulash_\d+_\d{10}_[0-9a-f]{32}$/)

  await page.getByTestId('avatar-fayl').setInputFiles('public/icon-192.png')
  const rasm = page.getByAltText('Profil rasmi')
  await expect(rasm).toBeVisible({ timeout: 20000 })
  await expect.poll(() => rasm.evaluate(i => i.naturalWidth)).toBe(400)

  await page.getByPlaceholder(/Kamida 2 ta harf/).fill('Uchinchi')
  await page.locator('.prof-royxat button').first().click()
  await expect(page.locator('.prof')).toContainText("admin tasdig'i kutilmoqda")
  if (process.env.E2E_RASM) await page.screenshot({ path: `${process.env.E2E_RASM}/profil.png`, fullPage: true })

  // Admin tomoni
  const actx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
  const admin = await actx.newPage()
  await admin.goto('/login')
  await admin.evaluate(s => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    localStorage.setItem('onboarding_done', '1')
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
  }, s)
  await admin.goto('/admin/users')
  const qator = admin.getByRole('row').filter({ hasText: `Login: ${login}` })
  await expect(qator).toContainText('Yangi')
  if (process.env.E2E_RASM) await admin.screenshot({ path: `${process.env.E2E_RASM}/admin.png` })
  await qator.getByRole('button', { name: /Tasdiqlash/ }).click()
  await expect(qator.getByRole('button', { name: /Tasdiqlash/ })).toHaveCount(0)

  // Bosh admin a'zoning kabinetini ochadi: ma'lumotni to'ldiradi, parol yaratadi
  await admin.reload()
  await qator.getByRole('link', { name: `${login} kabineti` }).click()
  await expect(admin).toHaveURL(/\/admin\/users\/\d+$/)
  await expect(admin.locator('.prof')).toContainText(`Login: ${login}`)
  await admin.getByLabel('Familiya').fill('Adminov')
  await admin.getByRole('button', { name: /^💾 Saqlash/ }).click()
  await expect(admin.locator('.prof h1')).toHaveText('Sinovchi Adminov')
  await expect(admin.getByRole('button', { name: /Bog'lash havolasini nusxalash/ })).toBeEnabled()
  await admin.getByRole('dialog').getByRole('button', { name: 'Yopish' }).click({ timeout: 3000 }).catch(() => {})
  await admin.getByRole('button', { name: /Parol yaratish/ }).click()
  await admin.getByRole('button', { name: /Almashtirish$/ }).last().click()
  await admin.getByRole('button', { name: 'Ha, almashtirish' }).click()
  const yangiParol = await admin.getByTestId('yangi-parol').textContent()
  if (process.env.E2E_RASM) {
    await admin.waitForTimeout(500)
    await admin.screenshot({ path: `${process.env.E2E_RASM}/kabinet.png`, fullPage: true })
  }
  const kirdi = await api.post(`${API}/api/auth/login/`, { data: { username: login, password: yangiParol } })
  expect(kirdi.status()).toBe(200)
  await actx.close()

  await page.reload()
  await expect(page.locator('.prof a', { hasText: 'Uchinchi' })).toBeVisible({ timeout: 20000 })

  // Test ma'lumoti keyingi testlarga xalal bermasin
  const azolar = await (await api.get(`${API}/api/auth/users/`)).json()
  const azo = (azolar.results || azolar).find(u => u.username === login)
  expect((await api.delete(`${API}/api/auth/users/${azo.id}/`)).status()).toBe(204)
  await api.dispose()
  await ctx.close()
})

test("Qor yog'adi, yuzaga to'planadi, sozlamasi saqlanadi", async ({ page }) => {
  const xatolar = []
  page.on('pageerror', e => xatolar.push(e.message))
  await page.goto('/')
  const parda = page.getByTestId('qor')
  await expect(parda).toHaveCount(1)

  // Kartaning ustki chetidagi oq piksellar ulushi — yig'ilgan qor
  const karta = page.locator('.pg-card')
  const uyum = async () => {
    const b = await karta.boundingBox()
    return parda.evaluate((c, b) => {
      const k = c.width / innerWidth
      const { data } = c.getContext('2d').getImageData((b.x + 60) * k, (b.y - 3) * k, (b.width - 120) * k, 3)
      let bor = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 200) bor++
      return bor / (data.length / 4)
    }, b)
  }
  await page.waitForTimeout(1000)
  expect(await uyum()).toBeLessThan(0.3)

  // Qor PIN yozishga xalaqit bermaydi
  await page.getByLabel('1-raqam').click()
  await expect(page.getByLabel('1-raqam')).toBeFocused()

  const tugma = page.getByRole('button', { name: 'Qor sozlamalari' })
  await tugma.click()
  await page.getByRole('slider').fill('2.5')
  await expect(page.getByRole('dialog', { name: 'Qor sozlamalari' })).toContainText('Tez')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Qor sozlamalari' })).toHaveCount(0)
  await expect.poll(uyum, { timeout: 40000 }).toBeGreaterThan(0.6)
  if (process.env.E2E_RASM) await page.screenshot({ path: `${process.env.E2E_RASM}/qor-pin.png` })

  // Sekin qor: supurilgan joy tekshiruvgacha qayta to'lib qolmasin
  const tezlik = async v => { await tugma.click(); await page.getByRole('slider').fill(v); await page.keyboard.press('Escape') }
  await tezlik('0.3')
  const b = await karta.boundingBox()
  await page.mouse.move(b.x - 30, b.y - 4)
  await page.mouse.move(b.x + b.width + 30, b.y - 4, { steps: 12 })
  await expect.poll(uyum, { timeout: 3000 }).toBeLessThan(0.25)

  await tezlik('2.5')
  await page.mouse.move(5, 5)
  await expect.poll(uyum, { timeout: 40000 }).toBeGreaterThan(0.6)
  await tugma.click()
  await page.getByRole('button', { name: 'Qorni tozalash' }).click()
  // Tozalash animatsiyasi 1.1 s, sekin kompyuterda 2.5 s gacha cho'ziladi
  await expect.poll(uyum, { timeout: 4000 }).toBeLessThan(0.25)
  await page.keyboard.press('Escape')

  await tugma.click()
  await page.getByRole('switch', { name: /Qor yog'ishi/ }).click()
  await expect(parda).toHaveCount(0)
  await page.reload()
  await expect(tugma).toBeVisible()
  await expect(parda).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('qor')).state))
    .toEqual({ yoqilgan: false, tezlik: 2.5, sichqoncha: true })
  expect(xatolar).toEqual([])
})

test('Yangi yil bezagi: sanoq, yarim tunda tabrik, o\'chirilsa yo\'qoladi', async ({ page }) => {
  const xatolar = []
  page.on('pageerror', e => xatolar.push(e.message))
  await page.clock.install({ time: new Date(2026, 11, 31, 23, 59, 40) })
  await page.goto('/')
  const sanoq = page.getByTestId('yangi-yil')
  await expect(sanoq).toContainText(/Yangi yilgacha\s+00:00:\d\d/)
  await page.clock.runFor(25_000)
  await expect(sanoq).toContainText("Yangi 2027-yil muborak bo'lsin!")
  await expect(page.getByText('Yangi 2027-yil muborak!')).toBeVisible()
  await page.clock.runFor(13_000)
  await expect(page.getByText('Yangi 2027-yil muborak!')).toHaveCount(0)

  await page.getByRole('button', { name: 'Qor sozlamalari' }).click()
  await page.getByRole('switch', { name: /Yangi yil bezagi/ }).click()
  await expect(page.getByTestId('salyut')).toHaveCount(0)
  await expect(sanoq).toHaveCount(0)
  await expect(page.getByTestId('qor')).toHaveCount(1)
  expect(xatolar).toEqual([])
})

test('Archa chiroqlari effekti tanlanadi va eslab qolinadi', async ({ page }) => {
  await page.goto('/')
  const tugma = page.getByRole('button', { name: 'Qor sozlamalari' })
  await tugma.click()
  const oyna = page.getByRole('dialog', { name: 'Qor sozlamalari' })
  const archa = oyna.locator('svg[data-effekt]')
  // Oyna balandligi yetadi: pastdagi tugmalar qirqilib qolmaydi
  expect(await oyna.evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1)
  await expect(archa).toHaveAttribute('data-effekt', 'sokin')
  for (const [nom, kalit, harakat] of [['Miltillash', 'miltillash', 'byUchqun'], ["To'lqin", 'tolqin', 'byTolqin'],
    ['Yugurish', 'yugurish', 'byYugur'], ['Kamalak', 'kamalak', 'byKamalak'], ['Raqs', 'raqs', 'byRaqs'], ['Doimiy', 'barqaror', 'none']]) {
    await oyna.getByRole('button', { name: nom }).click()
    await expect(archa).toHaveAttribute('data-effekt', kalit)
    await expect(archa.locator('.by-nur').first()).toHaveCSS('animation-name', harakat)
    // Ekran tepasidagi lampalar ham shu usulda yonadi
    await expect(page.locator('.by-gulchiroq .by-nur').first()).toHaveCSS('animation-name', harakat)
  }
  await page.reload()
  await tugma.click()
  await expect(oyna.getByRole('button', { name: 'Doimiy' })).toHaveAttribute('aria-pressed', 'true')
})

test('Qor tugmasi o\'z o\'qida aylanadi, sichqoncha ketganda teskari qaytadi', async ({ page }) => {
  const sessiya = await kirish()
  await page.addInitScript(([s]) => {
    localStorage.setItem('refresh', s.refresh)
    localStorage.setItem('auth', JSON.stringify({ state: { user: s.user, token: s.access }, version: 0 }))
    sessionStorage.setItem('pin_expires_at', String(Date.now() + 36e5))
    localStorage.setItem('onboarding_done', '1')
  }, [sessiya])
  // Yozib boriladi: burchak va markaz har kadrda
  const yoz = (belgi, ms) => belgi.evaluate((e, ms) => new Promise(tugadi => {
    const k = [], bosh = performance.now()
    const kadr = () => {
      const m = new DOMMatrix(getComputedStyle(e).transform), r = e.getBoundingClientRect()
      k.push([Math.atan2(m.b, m.a) * 180 / Math.PI, r.x + r.width / 2, r.y + r.height / 2])
      performance.now() - bosh < ms ? requestAnimationFrame(kadr) : tugadi(k)
    }
    kadr()
  }), ms)
  // Kadrlar orasidagi burilishlar yig'indisi (-180..180 chegarasidan o'tganda ham)
  const burilish = k => k.slice(1).reduce((s, [b], i) => s + ((b - k[i][0] + 540) % 360) - 180, 0)

  for (const yigilgan of ['true', 'false']) {
    await page.goto('/dashboard')
    await page.evaluate(y => localStorage.setItem('sidebar_collapsed', y), yigilgan)
    await page.reload()
    const belgi = page.locator('.shell-aside .qor-aylan')
    await expect(belgi).toBeVisible()
    await page.mouse.move(700, 300)
    await page.waitForTimeout(500)
    for (const [ish, yonalish] of [[() => belgi.hover(), 1], [() => page.mouse.move(700, 300), -1]]) {
      const yozuv = yoz(belgi, 1500)
      await ish()
      const k = await yozuv
      expect(Math.abs(burilish(k) - yonalish * 360)).toBeLessThan(5)
      const x = k.map(q => q[1]), y = k.map(q => q[2])
      expect(Math.max(...x) - Math.min(...x)).toBeLessThan(0.6)
      expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.6)
    }
  }
})
