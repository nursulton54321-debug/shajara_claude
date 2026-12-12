/**
 * Shajara kitobi — PDF.
 *
 * Maqsad: oddiy hisobot emas, haqiqiy oila kitobi. Muqova, epigraf,
 * mundarija, avlod bo'limlari, har bir shaxsga alohida sahifa o'rni,
 * rasm, katta shrift, sahifa chetida xira naqsh va bezakli raqam.
 *
 * Texnik eslatmalar:
 *  - jsPDF ning ichki shriftlari WinAnsi kodlashda ishlaydi, shuning uchun
 *    o'zbekcha tutuq belgilari (ʻ ʼ ' ') oddiy apostrofga almashtiriladi,
 *    aks holda PDF da krakozyabra chiqadi (uz() funksiyasi).
 *  - Emoji ham chiqmaydi, shuning uchun barcha bezaklar vektor chiziq
 *    bilan chiziladi.
 *  - Rasmlar tarmoqdan olinadi; biri yuklanmasa butun kitob to'xtamaydi,
 *    o'rniga ism harflaridan monogramma chiziladi.
 */
import { jsPDF } from 'jspdf'
import { calcAge } from './familyStats'

// ── O'lchamlar (mm) ───────────────────────────────────────────────
const W = 210
const H = 297
const MARGIN = 20          // matn maydoni cheti
const ORN = 11             // naqsh chizig'i cheti
const CONTENT_W = W - MARGIN * 2

// ── Ranglar ───────────────────────────────────────────────────────
const C = {
  ink:      [26, 32, 54],     // asosiy matn
  inkSoft:  [86, 96, 124],
  muted:    [128, 138, 160],
  gold:     [176, 137, 60],
  goldPale: [226, 206, 158],
  indigo:   [63, 61, 134],
  indigoLt: [122, 119, 196],
  male:     [72, 94, 170],
  female:   [178, 78, 126],
  cream:    [250, 247, 240],
  creamDk:  [243, 237, 224],
  line:     [214, 206, 188],
  white:    [255, 255, 255],
  night:    [22, 25, 48],
}

const fill = (d, c) => d.setFillColor(c[0], c[1], c[2])
const ink  = (d, c) => d.setTextColor(c[0], c[1], c[2])
const draw = (d, c) => d.setDrawColor(c[0], c[1], c[2])

/** Shaffoflik — xira naqshlar uchun. */
function alpha(doc, a) {
  doc.setGState(new doc.GState({ opacity: a }))
}
function opaque(doc) {
  doc.setGState(new doc.GState({ opacity: 1 }))
}

/**
 * O'zbekcha matnni PDF shriftlari tushunadigan ko'rinishga keltiradi.
 * Tutuq belgilarining har xil ko'rinishlari bitta apostrofga keltiriladi.
 */
export function uz(value) {
  if (value == null) return ''
  return String(value)
    .replace(/[ʻʼˈ‘’‛`´]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/ /g, ' ')
    // Qolgan lotin bo'lmagan belgilar (emoji va h.k.) olib tashlanadi
    .replace(/[^\x20-\x7E -ɏ]/g, '')
}

const t = (doc, text, x, y, opts) => doc.text(uz(text), x, y, opts)

// ── Sana va yosh ──────────────────────────────────────────────────
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']

function longDate(iso) {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d)) return ''
  return `${d.getDate()}-${MONTHS[d.getMonth()]}, ${d.getFullYear()}`
}
function shortDate(iso) {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d)) return ''
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}
function ageOf(p) {
  if (!p.birth_date) return null
  const end = p.death_date ? new Date(p.death_date + 'T00:00:00') : new Date()
  const born = new Date(p.birth_date + 'T00:00:00')
  if (isNaN(born) || isNaN(end)) return null
  // Yosh hisobi bitta joyda — familyStats.js (kalendar bo'yicha)
  return calcAge(p.birth_date, p.death_date)
}

// ── Rasmlarni yuklash ─────────────────────────────────────────────
// Kitobda surat 40x50 mm bo'lib chiqadi — 300 nuqta/duymda ~600 px yetadi.
// Asl rasm 3-4 megapiksel bo'lishi mumkin; uni shundayligicha joylasak
// PDF o'nlab megabaytga chiqib, yuklab olish ham, ochish ham og'irlashadi.
const PHOTO_MAX_PX = 760
const PHOTO_QUALITY = 0.82

/** Rasmni kitobga yetarli o'lchamgacha kichraytiradi. */
function shrink(imgEl, dataUrl) {
  const w = imgEl.naturalWidth, h = imgEl.naturalHeight
  const big = Math.max(w, h)
  if (big <= PHOTO_MAX_PX) return { dataUrl, w, h }
  if (typeof document === 'undefined' || !document.createElement) return { dataUrl, w, h }
  try {
    const k = PHOTO_MAX_PX / big
    const cw = Math.max(1, Math.round(w * k))
    const ch = Math.max(1, Math.round(h * k))
    const cv = document.createElement('canvas')
    cv.width = cw; cv.height = ch
    const cx = cv.getContext('2d')
    if (!cx) return { dataUrl, w, h }
    // Shaffof PNG qora bo'lib qolmasligi uchun avval oq fon
    cx.fillStyle = '#ffffff'
    cx.fillRect(0, 0, cw, ch)
    cx.imageSmoothingQuality = 'high'
    cx.drawImage(imgEl, 0, 0, cw, ch)
    return { dataUrl: cv.toDataURL('image/jpeg', PHOTO_QUALITY), w: cw, h: ch }
  } catch {
    return { dataUrl, w, h }
  }
}

/**
 * Rasmni data URL ga o'giradi va kitobga mos o'lchamga keltiradi.
 * Yuklanmasa null qaytaradi — bitta rasm tufayli butun kitob
 * yaratilmay qolmasligi kerak.
 */
async function loadPhoto(url) {
  if (!url) return null

  const grab = async init => {
    const res = await fetch(url, init)
    if (!res.ok) throw new Error(String(res.status))
    return res.blob()
  }

  try {
    let blob
    try {
      blob = await grab({ mode: 'cors', cache: 'force-cache' })
    } catch {
      // Keshdagi "opaque" javob xalaqit berishi mumkin — qaytadan so'raymiz
      blob = await grab({ mode: 'cors', cache: 'reload' })
    }
    if (!blob.type.startsWith('image/')) return null

    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader()
      fr.onload = () => resolve(fr.result)
      fr.onerror = reject
      fr.readAsDataURL(blob)
    })

    const imgEl = await new Promise(resolve => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = dataUrl
    })
    if (!imgEl) return null

    return shrink(imgEl, dataUrl)
  } catch {
    return null
  }
}

/** Barcha rasmlarni yonma-yon yuklaydi (bir vaqtda ko'pi bilan 6 ta). */
async function loadAllPhotos(persons, onProgress) {
  const out = new Map()
  const queue = persons.filter(p => p.photo_url)
  let done = 0
  const worker = async () => {
    for (;;) {
      const p = queue.shift()
      if (!p) return
      const img = await loadPhoto(p.photo_url)
      if (img) out.set(p.id, img)
      done += 1
      onProgress?.(done, done + queue.length)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return out
}

// ══════════════════════════════════════════════════════════════════
//  BEZAKLAR — hammasi vektor chiziq bilan
// ══════════════════════════════════════════════════════════════════

/** Burchak gulnaqshi: ingichka yoylar va nuqtalar. */
function cornerFlourish(doc, x, y, sx, sy) {
  const P = (dx, dy) => [x + dx * sx, y + dy * sy]
  draw(doc, C.gold)
  doc.setLineWidth(0.4)

  // Ichki burchak yoyi
  doc.lines([[0, 10], [0, 6, 2, 10, 8, 10]], ...P(0, 0), [sx, sy], 'S')
  // Tashqi yoy
  doc.setLineWidth(0.22)
  doc.lines([[0, 15], [0, 9, 3, 15, 12, 15]], ...P(2.5, 2.5), [sx, sy], 'S')

  // Uch barg
  fill(doc, C.gold)
  const leaf = (dx, dy, r) => {
    const [px, py] = P(dx, dy)
    doc.circle(px, py, r, 'F')
  }
  leaf(9.2, 11.6, 0.8)
  leaf(13.5, 9.0, 0.55)
  leaf(5.4, 15.0, 0.55)
}

/** Yon tomondagi xira o'simlik naqshi. */
function sideVine(doc, x, dir) {
  const top = 62, bottom = H - 62

  // Juda xira o'q chizig'i
  alpha(doc, 0.12)
  draw(doc, C.indigo)
  doc.setLineWidth(0.35)
  doc.line(x, top, x, bottom)
  opaque(doc)

  // Nozik barglar — bir-biridan uzoqroq, mayda
  alpha(doc, 0.2)
  draw(doc, C.gold)
  fill(doc, C.gold)
  const step = 26
  for (let y = top + 13, i = 0; y < bottom - 10; y += step, i++) {
    const w = (i % 2 === 0 ? 3.4 : 2.4) * dir
    doc.setLineWidth(0.3)
    doc.lines([[w, -2.4, w, 2.4, 0, 0]], x, y, [1, 1], 'S')
    doc.circle(x, y, 0.3, 'F')
  }
  opaque(doc)
}

/** Har bir sahifaning ramkasi va xira naqshlari. */
function pageDecor(doc, { tone = 'light' } = {}) {
  if (tone === 'dark') {
    fill(doc, C.night)
    doc.rect(0, 0, W, H, 'F')
  } else {
    fill(doc, C.cream)
    doc.rect(0, 0, W, H, 'F')
  }

  // Ikki qatlamli ramka
  alpha(doc, tone === 'dark' ? 0.55 : 0.75)
  draw(doc, tone === 'dark' ? C.goldPale : C.gold)
  doc.setLineWidth(0.7)
  doc.rect(ORN, ORN, W - ORN * 2, H - ORN * 2, 'S')
  doc.setLineWidth(0.25)
  doc.rect(ORN + 2.6, ORN + 2.6, W - (ORN + 2.6) * 2, H - (ORN + 2.6) * 2, 'S')
  opaque(doc)

  // Burchaklar
  alpha(doc, tone === 'dark' ? 0.5 : 0.65)
  cornerFlourish(doc, ORN + 3.4, ORN + 3.4,  1,  1)
  cornerFlourish(doc, W - ORN - 3.4, ORN + 3.4, -1,  1)
  cornerFlourish(doc, ORN + 3.4, H - ORN - 3.4,  1, -1)
  cornerFlourish(doc, W - ORN - 3.4, H - ORN - 3.4, -1, -1)
  opaque(doc)

  if (tone !== 'dark') {
    sideVine(doc, ORN - 4.2, -1)
    sideVine(doc, W - ORN + 4.2, 1)
  }
}

/** Pastdagi bezakli sahifa raqami. */
function pageNumber(doc, n, tone = 'light') {
  const dark = tone === 'dark'
  const cy = H - 14
  const cx = W / 2

  alpha(doc, 0.8)
  draw(doc, dark ? C.goldPale : C.gold)
  doc.setLineWidth(0.35)
  doc.line(cx - 34, cy, cx - 11, cy)
  doc.line(cx + 11, cy, cx + 34, cy)
  // Chiziq uchidagi nuqtalar
  fill(doc, dark ? C.goldPale : C.gold)
  doc.circle(cx - 36.5, cy, 0.7, 'F')
  doc.circle(cx + 36.5, cy, 0.7, 'F')
  opaque(doc)

  // Medalyon
  fill(doc, dark ? C.night : C.creamDk)
  doc.circle(cx, cy, 7.2, 'F')
  draw(doc, dark ? C.goldPale : C.gold)
  doc.setLineWidth(0.5)
  doc.circle(cx, cy, 7.2, 'S')
  doc.setLineWidth(0.22)
  doc.circle(cx, cy, 5.6, 'S')

  doc.setFont('times', 'bold')
  doc.setFontSize(12)
  ink(doc, dark ? C.goldPale : C.gold)
  t(doc, String(n), cx, cy + 4.1, { align: 'center' })
}

/**
 * Muqova uchun vektor shajara daraxti.
 * doc.lines segmentlari faqat 2 (to'g'ri chiziq) yoki 6 (bezier) sonli
 * bo'lishi mumkin — boshqa uzunlik jsPDF ni xatoga olib boradi.
 */
function treeEmblem(doc, cx, cy, s) {
  const X = d => cx + d * s
  const Y = d => cy + d * s
  const curve = (x0, y0, c1x, c1y, c2x, c2y, x1, y1) =>
    doc.lines([[(c1x - x0), (c1y - y0), (c2x - x0), (c2y - y0), (x1 - x0), (y1 - y0)]],
              X(x0), Y(y0), [s, s], 'S')

  draw(doc, C.goldPale)
  fill(doc, C.goldPale)

  // ── Ildizlar ──
  doc.setLineWidth(0.6 * s)
  curve(-1.5, 22, -5, 24, -7, 26, -11, 28)
  curve(1.5, 22, 5, 24, 7, 26, 11, 28)
  curve(-1, 22, -2, 25, -3, 27, -4, 30)
  curve(1, 22, 2, 25, 3, 27, 4, 30)
  doc.setLineWidth(0.35 * s)
  curve(0, 23, 0, 26, 0, 28, 0, 31)

  // ── Tana — pastga kengayadi ──
  doc.setLineWidth(1.4 * s)
  doc.line(X(-1.7), Y(22), X(-0.9), Y(2))
  doc.line(X(1.7), Y(22), X(0.9), Y(2))
  doc.setLineWidth(0.35 * s)
  doc.line(X(-1.3), Y(14), X(1.3), Y(14))
  doc.line(X(-1.1), Y(9), X(1.1), Y(9))

  // ── Shoxlar ──
  doc.setLineWidth(0.85 * s)
  curve(-0.9, 5, -4, 2, -6, -2, -9, -6)
  curve(0.9, 5, 4, 2, 6, -2, 9, -6)
  doc.setLineWidth(0.55 * s)
  curve(-0.9, -1, -5, -3, -8, -5, -12, -6)
  curve(0.9, -1, 5, -3, 8, -5, 12, -6)
  curve(0, 2, 0, -3, 0, -6, 0, -10)

  // ── Barg massasi — uchta yoy ──
  doc.setLineWidth(0.7 * s)
  doc.circle(X(0), Y(-15), 11.5 * s, 'S')
  doc.setLineWidth(0.5 * s)
  doc.circle(X(-9), Y(-8), 7 * s, 'S')
  doc.circle(X(9), Y(-8), 7 * s, 'S')

  // Tashqi halqa
  doc.setLineWidth(0.28 * s)
  doc.circle(X(0), Y(-11), 18 * s, 'S')

  // ── Mevalar ──
  ;[[0, -21], [-6, -16], [6, -16], [-11, -7], [11, -7], [0, -10]]
    .forEach(([dx, dy]) => doc.circle(X(dx), Y(dy), 1.1 * s, 'F'))
}

/** Bo'lim sarlavhasi ostidagi bezakli ajratgich. */
function divider(doc, cx, y, halfWidth, color = C.gold) {
  draw(doc, color)
  fill(doc, color)
  doc.setLineWidth(0.4)
  doc.line(cx - halfWidth, y, cx - 4, y)
  doc.line(cx + 4, y, cx + halfWidth, y)
  // O'rtadagi romb
  doc.lines([[2.6, -2.6], [2.6, 2.6], [-2.6, 2.6], [-2.6, -2.6]], cx - 2.6, y, [1, 1], 'F')
}

/** Kichik yorliq (TUG'ILGAN SANA kabi). */
function label(doc, text, x, y) {
  doc.setFont('times', 'bold')
  doc.setFontSize(8.2)
  ink(doc, C.muted)
  t(doc, String(text).toUpperCase(), x, y)
}
function value(doc, text, x, y, maxW, size = 12) {
  doc.setFont('times', 'normal')
  doc.setFontSize(size)
  ink(doc, C.ink)
  const lines = doc.splitTextToSize(uz(text || ''), maxW)
  doc.text(lines.slice(0, 2), x, y)
  return lines.length > 1 ? 1 : 0
}

// ══════════════════════════════════════════════════════════════════
//  SAHIFALAR
// ══════════════════════════════════════════════════════════════════

function coverPage(doc, { title, subtitle, stats, genCount, year }) {
  pageDecor(doc, { tone: 'dark' })

  // Yuqoridagi kichik yozuv
  doc.setFont('times', 'normal')
  doc.setFontSize(11)
  ink(doc, C.goldPale)
  doc.setCharSpace(2.2)
  t(doc, 'AVLODLAR XOTIRASI', W / 2, 44, { align: 'center' })
  doc.setCharSpace(0)

  divider(doc, W / 2, 52, 38, C.goldPale)

  // Oila nomi
  doc.setFont('times', 'bold')
  ink(doc, C.white)
  const nameLines = doc.splitTextToSize(uz(title), CONTENT_W - 14)
  const big = nameLines.length > 1 ? 27 : 33
  doc.setFontSize(big)
  nameLines.slice(0, 2).forEach((ln, i) => {
    doc.text(ln, W / 2, 76 + i * (big * 0.42), { align: 'center' })
  })

  const afterName = 76 + Math.min(nameLines.length, 2) * (big * 0.42)

  doc.setFont('times', 'italic')
  doc.setFontSize(17)
  ink(doc, C.goldPale)
  t(doc, subtitle, W / 2, afterName + 6, { align: 'center' })

  // Emblema
  treeEmblem(doc, W / 2, 168, 1.25)

  // Pastdagi raqamlar
  const boxY = 218
  const items = [
    [String(stats.total), 'SHAXS'],
    [String(genCount), 'AVLOD'],
    [String(stats.male), 'ERKAK'],
    [String(stats.female), 'AYOL'],
  ]
  const bw = (CONTENT_W - 12) / 4
  items.forEach(([v, l], i) => {
    const x = MARGIN + i * (bw + 4) + bw / 2
    doc.setFont('times', 'bold')
    doc.setFontSize(21)
    ink(doc, C.white)
    t(doc, v, x, boxY, { align: 'center' })
    doc.setFont('times', 'normal')
    doc.setFontSize(8.5)
    ink(doc, C.goldPale)
    doc.setCharSpace(1.1)
    t(doc, l, x, boxY + 7, { align: 'center' })
    doc.setCharSpace(0)
    if (i < 3) {
      alpha(doc, 0.4)
      draw(doc, C.goldPale)
      doc.setLineWidth(0.3)
      doc.line(MARGIN + (i + 1) * (bw + 4) - 2, boxY - 7, MARGIN + (i + 1) * (bw + 4) - 2, boxY + 9)
      opaque(doc)
    }
  })

  divider(doc, W / 2, 238, 46, C.goldPale)

  doc.setFont('times', 'normal')
  doc.setFontSize(10.5)
  ink(doc, C.goldPale)
  t(doc, `${year}-yil`, W / 2, 252, { align: 'center' })
}

function forewordPage(doc, { title, stats, genCount, today }) {
  pageDecor(doc)

  doc.setFont('times', 'bold')
  doc.setFontSize(10)
  ink(doc, C.gold)
  doc.setCharSpace(2)
  t(doc, 'SO‘Z BOSHI', W / 2, 46, { align: 'center' })
  doc.setCharSpace(0)
  divider(doc, W / 2, 53, 30)

  // Epigraf
  doc.setFont('times', 'italic')
  doc.setFontSize(16)
  ink(doc, C.indigo)
  const epi = doc.splitTextToSize(
    uz('"Ajdodlarni bilmagan — o‘z yo‘lini bilmaydi."'), CONTENT_W - 30)
  epi.forEach((ln, i) => doc.text(ln, W / 2, 72 + i * 8, { align: 'center' }))

  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  ink(doc, C.muted)
  t(doc, 'Sharq hikmati', W / 2, 72 + epi.length * 8 + 4, { align: 'center' })

  // Matn
  const body = [
    `Bu kitob ${uz(title)} oilasining shajarasi — avlodlar silsilasini ` +
    'bir joyga jamlagan xotira daftari.',
    '',
    `Kitobga ${stats.total} nafar oila a‘zosi kiritilgan. Ular ${genCount} ta avlodga ` +
    `bo‘lingan: ${stats.male} nafar erkak va ${stats.female} nafar ayol. ` +
    `Hozirda ${stats.alive} nafari hayot, ${stats.deceased} nafari esa abadiy xotiramizda qoldi.`,
    '',
    'Har bir sahifada bir insonning ismi, tug‘ilgan sanasi, tug‘ilgan joyi, ' +
    'ota-onasi, turmush o‘rtog‘i va farzandlari haqidagi ma‘lumotlar ' +
    'keltirilgan. Imkon bo‘lgan joyda surati ham qo‘yildi.',
    '',
    'Shajara — faqat ismlar ro‘yxati emas. U bugungi kunni o‘tmish bilan ' +
    'bog‘laydigan ko‘prik. Ushbu kitob kelajak avlodlar uchun saqlansin.',
  ]
  let y = 108
  doc.setFont('times', 'normal')
  doc.setFontSize(12.5)
  ink(doc, C.ink)
  body.forEach(par => {
    if (!par) { y += 5; return }
    const lines = doc.splitTextToSize(uz(par), CONTENT_W - 10)
    lines.forEach(ln => { doc.text(ln, MARGIN + 5, y); y += 7 })
  })

  divider(doc, W / 2, 240, 34)

  doc.setFont('times', 'italic')
  doc.setFontSize(10.5)
  ink(doc, C.muted)
  t(doc, `Kitob ${today} sanasida shakllantirildi`, W / 2, 252, { align: 'center' })
}

/**
 * Mundarija — ikki ustunli, haqiqiy kitobdagidek.
 * Satrlar avval chap ustunni to'ldiradi, keyin o'ng ustunga o'tadi.
 */
const TOC_TOP_FIRST = 72
const TOC_TOP_NEXT = 40
const TOC_BOTTOM = 266
const TOC_COL_W = (CONTENT_W - 12) / 2
const TOC_H = { section: 13, person: 8, plain: 11 }

/**
 * Satrlarni ustun va sahifalarga taqsimlaydi.
 *
 * Ro'yxat qisqa bo'lsa — bitta ustun (markazda). Uzun bo'lsa — ikki ustun,
 * balandliklari teng bo'lishi uchun o'rtasidan bo'linadi, aks holda chap
 * ustun to'lib, o'ngi bo'sh qolib ketadi.
 */
function layoutContents(rows) {
  const h = r => TOC_H[r.kind] || TOC_H.plain
  const total = rows.reduce((n, r) => n + h(r), 0)
  const roomFirst = TOC_BOTTOM - TOC_TOP_FIRST
  const roomNext = TOC_BOTTOM - TOC_TOP_NEXT

  // Qisqa ro'yxat — bitta ustun, markazda
  const single = rows.length <= 12 && total <= roomFirst
  const cols = single ? 1 : 2

  const slots = []
  let page = 0, col = 0, y = TOC_TOP_FIRST
  // Ikki ustunda balandlik teng bo'lsin
  let target = single ? roomFirst : Math.min(roomFirst, TOC_TOP_FIRST + total / 2)

  const nextColumn = () => {
    if (col < cols - 1) {
      col += 1
      y = page === 0 ? TOC_TOP_FIRST : TOC_TOP_NEXT
      target = TOC_BOTTOM
    } else {
      page += 1; col = 0; y = TOC_TOP_NEXT
      target = TOC_BOTTOM
    }
  }

  rows.forEach(row => {
    const need = row.kind === 'section' ? h(row) + TOC_H.person : h(row)
    // Ustun to'ldi yoki teng bo'linish nuqtasiga yetdi
    if (y + need > TOC_BOTTOM || (y + need > target && col < cols - 1)) nextColumn()
    slots.push({ row, page, col, y })
    y += h(row)
  })
  return { slots, pages: page + 1, cols, single }
}

function contentsPages(doc, rows, firstPageNo) {
  const { slots, single } = layoutContents(rows)
  const colX = col => single
    ? MARGIN + (CONTENT_W - TOC_COL_W) / 2
    : MARGIN + col * (TOC_COL_W + 12)

  let current = 0
  const openPage = n => {
    if (n > 0) { doc.addPage(); pageDecor(doc) }
    if (n === 0) {
      doc.setFont('times', 'bold')
      doc.setFontSize(10)
      ink(doc, C.gold)
      doc.setCharSpace(2)
      t(doc, 'MUNDARIJA', W / 2, 46, { align: 'center' })
      doc.setCharSpace(0)
      divider(doc, W / 2, 53, 30)
    } else {
      runningHead(doc, 'Mundarija (davomi)')
    }
    // Ustunlar orasidagi nozik chiziq
    if (!single) {
      alpha(doc, 0.3)
      draw(doc, C.line)
      doc.setLineWidth(0.3)
      doc.line(W / 2, n === 0 ? TOC_TOP_FIRST - 8 : TOC_TOP_NEXT - 8, W / 2, TOC_BOTTOM - 6)
      opaque(doc)
    }
  }
  openPage(0)

  slots.forEach(({ row, page, col, y }) => {
    if (page !== current) {
      pageNumber(doc, firstPageNo + current)
      current = page
      openPage(page)
    }

    const isSection = row.kind === 'section'
    const x0 = colX(col)
    const indent = row.kind === 'person' ? 7 : 0

    if (isSection) {
      // Sarlavha ustidagi ingichka chiziq
      alpha(doc, 0.5)
      draw(doc, C.gold)
      doc.setLineWidth(0.3)
      doc.line(x0, y - 7, x0 + TOC_COL_W, y - 7)
      opaque(doc)
    }

    doc.setFont('times', isSection ? 'bold' : 'normal')
    doc.setFontSize(isSection ? 12.5 : 10.5)
    ink(doc, isSection ? C.indigo : C.ink)
    const text = uz(row.title)
    t(doc, text, x0 + indent, y)
    const textW = doc.getTextWidth(text)

    const numStr = String(row.page)
    doc.setFont('times', isSection ? 'bold' : 'normal')
    doc.setFontSize(isSection ? 11.5 : 10.5)
    const numW = doc.getTextWidth(numStr)

    const from = x0 + indent + textW + 2
    const to = x0 + TOC_COL_W - numW - 2
    if (to > from) {
      alpha(doc, isSection ? 0.5 : 0.35)
      ink(doc, C.muted)
      doc.setFont('times', 'normal')
      doc.setFontSize(10)
      const dotW = doc.getTextWidth('.')
      doc.text('.'.repeat(Math.max(0, Math.floor((to - from) / dotW))), from, y)
      opaque(doc)
    }

    ink(doc, isSection ? C.gold : C.inkSoft)
    doc.setFont('times', isSection ? 'bold' : 'normal')
    doc.setFontSize(isSection ? 11.5 : 10.5)
    t(doc, numStr, x0 + TOC_COL_W, y, { align: 'right' })

    if (row.note) {
      doc.setFont('times', 'italic')
      doc.setFontSize(8.8)
      ink(doc, C.muted)
      t(doc, row.note, x0 + 1, y + 4.6)
    }
  })

  pageNumber(doc, firstPageNo + current)
  return firstPageNo + current
}

function generationBanner(doc, gs, y) {
  const cx = W / 2

  doc.setFont('times', 'normal')
  doc.setFontSize(9)
  ink(doc, C.gold)
  doc.setCharSpace(2.4)
  t(doc, 'BO‘LIM', cx, y, { align: 'center' })
  doc.setCharSpace(0)

  doc.setFont('times', 'bold')
  doc.setFontSize(22)
  ink(doc, C.indigo)
  t(doc, gs.name, cx, y + 11, { align: 'center' })

  divider(doc, cx, y + 17, 36)

  doc.setFont('times', 'italic')
  doc.setFontSize(10.5)
  ink(doc, C.inkSoft)
  const bits = [`${gs.total} nafar a‘zo`]
  if (gs.male) bits.push(`${gs.male} erkak`)
  if (gs.female) bits.push(`${gs.female} ayol`)
  if (gs.avgAge) bits.push(`o‘rtacha ${gs.avgAge} yosh`)
  t(doc, bits.join('  ·  '), cx, y + 24, { align: 'center' })

  return y + 32
}

/** Davom sahifasidagi ingichka sarlavha. */
function runningHead(doc, text) {
  doc.setFont('times', 'italic')
  doc.setFontSize(9.5)
  ink(doc, C.muted)
  t(doc, text, W / 2, 24, { align: 'center' })
  alpha(doc, 0.6)
  draw(doc, C.line)
  doc.setLineWidth(0.3)
  doc.line(MARGIN + 18, 27.5, W - MARGIN - 18, 27.5)
  opaque(doc)
}

// ══════════════════════════════════════════════════════════════════
//  STATISTIKA BO'LIMI — "Raqamlarda shajara"
// ══════════════════════════════════════════════════════════════════

const STAT_TOP_FIRST = 70
const STAT_TOP_NEXT = 38
const STAT_BOTTOM = 266

/** Bo'lim ichidagi kichik sarlavha. */
function blockTitle(doc, text, y) {
  doc.setFont('times', 'bold')
  doc.setFontSize(12.5)
  ink(doc, C.indigo)
  t(doc, text, MARGIN, y)
  alpha(doc, 0.5)
  draw(doc, C.gold)
  doc.setLineWidth(0.4)
  const w = doc.getTextWidth(uz(text))
  doc.line(MARGIN + w + 5, y - 1.5, MARGIN + CONTENT_W, y - 1.5)
  opaque(doc)
}

/** Katta raqamli kataklar. */
function statTiles(doc, y, items) {
  const n = items.length
  const gap = 4
  const tw = (CONTENT_W - gap * (n - 1)) / n
  items.forEach((it, i) => {
    const x = MARGIN + i * (tw + gap)
    fill(doc, C.white)
    doc.roundedRect(x, y, tw, 26, 2, 2, 'F')
    alpha(doc, 0.5)
    draw(doc, C.line)
    doc.setLineWidth(0.35)
    doc.roundedRect(x, y, tw, 26, 2, 2, 'S')
    opaque(doc)
    fill(doc, it.color || C.indigo)
    doc.rect(x, y + 1.5, 1.4, 23, 'F')

    doc.setFont('times', 'bold')
    doc.setFontSize(17)
    ink(doc, it.color || C.indigo)
    t(doc, String(it.value), x + tw / 2, y + 13, { align: 'center' })
    doc.setFont('times', 'normal')
    doc.setFontSize(8.6)
    ink(doc, C.muted)
    t(doc, it.label, x + tw / 2, y + 21, { align: 'center' })
  })
}

/**
 * Yotiq ustunlar. Har bir qator: { label, value, parts? }
 * parts — [{ value, color }] ko'rinishida bo'laklarga ajratish uchun.
 */
function barRows(doc, y, rows, opts = {}) {
  const labelW = opts.labelW ?? 34
  const valueW = opts.valueW ?? 26
  const barW = CONTENT_W - labelW - valueW
  const max = Math.max(1, ...rows.map(r => r.value))
  const h = opts.h ?? 7

  rows.forEach((r, i) => {
    const ry = y + i * (h + 3.6)

    doc.setFont('times', 'normal')
    doc.setFontSize(10)
    ink(doc, C.inkSoft)
    t(doc, r.label, MARGIN, ry + h - 1.6)

    // Fon yo'lakchasi
    fill(doc, C.creamDk)
    doc.roundedRect(MARGIN + labelW, ry, barW, h, 1, 1, 'F')

    const full = (r.value / max) * barW
    let x = MARGIN + labelW
    const parts = r.parts && r.parts.length ? r.parts : [{ value: r.value, color: opts.color || C.indigo }]
    const sum = parts.reduce((a, b) => a + b.value, 0) || 1
    parts.forEach(part => {
      const pw = (part.value / sum) * full
      if (pw <= 0) return
      fill(doc, part.color)
      doc.roundedRect(x, ry, pw, h, 1, 1, 'F')
      // Bo'lak ichidagi raqam (joy yetsa)
      if (pw > 9) {
        doc.setFont('times', 'bold')
        doc.setFontSize(8)
        ink(doc, C.white)
        t(doc, String(part.value), x + pw / 2, ry + h - 2, { align: 'center' })
      }
      x += pw
    })

    doc.setFont('times', 'bold')
    doc.setFontSize(10)
    ink(doc, C.ink)
    t(doc, r.right ?? String(r.value), MARGIN + CONTENT_W, ry + h - 1.6, { align: 'right' })
  })
  return rows.length * (h + 3.6)
}

/** Yosh piramidasi — chapda erkaklar, o'ngda ayollar. */
function pyramidRows(doc, y, rows) {
  const midW = 24
  const half = (CONTENT_W - midW) / 2
  const cx = MARGIN + half
  const max = Math.max(1, ...rows.map(r => Math.max(r.male, r.female)))
  const h = 6.4

  // Sarlavhalar
  doc.setFont('times', 'bold')
  doc.setFontSize(9)
  ink(doc, C.male)
  t(doc, 'ERKAKLAR', cx - 3, y - 2, { align: 'right' })
  ink(doc, C.female)
  t(doc, 'AYOLLAR', cx + midW + 3, y - 2)

  rows.forEach((r, i) => {
    const ry = y + i * (h + 3)
    const mw = (r.male / max) * half
    const fw = (r.female / max) * half

    if (mw > 0) { fill(doc, C.male); doc.roundedRect(cx - mw, ry, mw, h, 1, 1, 'F') }
    if (fw > 0) { fill(doc, C.female); doc.roundedRect(cx + midW, ry, fw, h, 1, 1, 'F') }

    doc.setFont('times', 'normal')
    doc.setFontSize(9)
    ink(doc, C.inkSoft)
    t(doc, r.group, cx + midW / 2, ry + h - 1.4, { align: 'center' })

    doc.setFont('times', 'bold')
    doc.setFontSize(8.6)
    if (r.male) { ink(doc, C.male); t(doc, String(r.male), cx - mw - 2, ry + h - 1.4, { align: 'right' }) }
    if (r.female) { ink(doc, C.female); t(doc, String(r.female), cx + midW + fw + 2, ry + h - 1.4) }
  })
  return rows.length * (h + 3)
}

/** Mayda tik ustunlar (oylar bo'yicha). */
function miniColumns(doc, y, rows) {
  const gap = 2.4
  const cw = (CONTENT_W - gap * (rows.length - 1)) / rows.length
  const max = Math.max(1, ...rows.map(r => r.value))
  const H0 = 26

  rows.forEach((r, i) => {
    const x = MARGIN + i * (cw + gap)
    const bh = Math.max(0.8, (r.value / max) * H0)
    fill(doc, C.creamDk)
    doc.roundedRect(x, y, cw, H0, 1, 1, 'F')
    fill(doc, r.highlight ? C.gold : C.indigoLt)
    doc.roundedRect(x, y + H0 - bh, cw, bh, 1, 1, 'F')

    doc.setFont('times', 'bold')
    doc.setFontSize(8.4)
    ink(doc, C.ink)
    t(doc, String(r.value), x + cw / 2, y - 1.5, { align: 'center' })
    doc.setFont('times', 'normal')
    doc.setFontSize(8.4)
    ink(doc, C.muted)
    t(doc, r.label, x + cw / 2, y + H0 + 4.5, { align: 'center' })
  })
  return H0 + 8
}

/** Yorliq — qiymat juftlari (rekordlar, oila ma'lumotlari). */
function factList(doc, y, items) {
  items.forEach((it, i) => {
    const ry = y + i * 9.4
    doc.setFont('times', 'normal')
    doc.setFontSize(10.5)
    ink(doc, C.muted)
    t(doc, it.label, MARGIN, ry)

    doc.setFont('times', 'bold')
    doc.setFontSize(11)
    ink(doc, it.color || C.ink)
    const val = uz(it.value)
    const maxW = CONTENT_W - 62
    const line = doc.splitTextToSize(val, maxW)[0]
    doc.text(line, MARGIN + 60, ry)

    if (i < items.length - 1) {
      alpha(doc, 0.35)
      draw(doc, C.line)
      doc.setLineWidth(0.25)
      doc.line(MARGIN, ry + 3.2, MARGIN + CONTENT_W, ry + 3.2)
      opaque(doc)
    }
  })
  return items.length * 9.4
}

/**
 * Statistika bloklarini tayyorlaydi.
 *
 * Har bir blok qatorlardan iborat va bir qator balandligi ma'lum.
 * Shu sababli blokni sahifalar orasida bo'lish mumkin — aks holda
 * katta blok keyingi sahifaga butunlay ko'chib, oldingi sahifaning
 * yarmi bo'sh qolardi.
 */
function buildStatBlocks(report, stats, genStats) {
  const B = []
  const bars = (title, rows, opts) => {
    if (rows.length) B.push({ title, rows, rowH: 10.6,
      render: (doc, y, rs) => barRows(doc, y, rs, opts) })
  }
  const facts = (title, rows) => {
    if (rows.length) B.push({ title, rows, rowH: 9.4,
      render: (doc, y, rs) => factList(doc, y, rs) })
  }

  // 1. Umumiy raqamlar
  const tiles = [
    { value: stats.total, label: 'JAMI SHAXS', color: C.indigo },
    { value: stats.male, label: 'ERKAK', color: C.male },
    { value: stats.female, label: 'AYOL', color: C.female },
    { value: stats.alive, label: 'HAYOTDA', color: [22, 140, 96] },
    { value: stats.deceased, label: 'VAFOT ETGAN', color: C.muted },
    { value: genStats.length, label: 'AVLOD', color: C.gold },
  ]
  B.push({ title: 'Umumiy ko‘rsatkichlar', atomic: true, height: 26,
    render: (doc, y) => statTiles(doc, y, tiles) })

  // 2. Avlodlar bo'yicha
  bars('Avlodlar bo‘yicha', genStats.map(g => ({
    label: g.name, value: g.total, right: `${g.total} kishi`,
    parts: [{ value: g.male, color: C.male }, { value: g.female, color: C.female }]
      .filter(x => x.value > 0),
  })))

  // 3. O'n yilliklar bo'yicha tug'ilish
  bars('O‘n yilliklar bo‘yicha tug‘ilish',
    (report.decades || []).filter(d => d.total > 0).map(d => ({
      label: `${d.name}-lar`, value: d.total, right: String(d.total),
      parts: [{ value: d.male, color: C.male }, { value: d.female, color: C.female }]
        .filter(x => x.value > 0),
    })))

  // 4. Yosh piramidasi (hayotdagilar)
  const pyr = (report.pyramid || [])
    .map(r => ({ group: r.group, male: Math.abs(r.male || 0), female: r.female || 0 }))
    .filter(r => r.male || r.female)
  if (pyr.length) {
    B.push({ title: 'Yosh piramidasi (hayotdagilar)', rows: pyr, rowH: 9.4,
      render: (doc, y, rs) => pyramidRows(doc, y + 4, rs) })
  }

  // 5. Umr davomiyligi
  bars('Umr davomiyligi', (report.lifeBuckets || []).filter(x => x.count > 0)
    .map(x => ({ label: `${x.name} yosh`, value: x.count, right: `${x.count} kishi` })),
    { color: C.gold })

  // 6. Rekordlar
  const rec = []
  const yoshi = p => (p?.age != null ? ` (${p.age} yosh)` : '')
  if (report.oldest) rec.push({ label: 'Eng katta yoshli',
    value: report.oldest.full_name + yoshi(report.oldest) })
  if (report.youngest) rec.push({ label: 'Eng kichik',
    value: report.youngest.full_name + yoshi(report.youngest) })
  if (report.longestLived?.p) rec.push({ label: 'Eng uzoq umr',
    value: `${report.longestLived.p.full_name} - ${report.longestLived.a} yil` })
  if (report.avgAge) rec.push({ label: 'O‘rtacha yosh', value: `${report.avgAge} yosh` })
  if (report.avgLife) rec.push({ label: 'O‘rtacha umr', value: `${report.avgLife} yil` })
  if (report.lifeM || report.lifeF) rec.push({ label: 'Umr: erkak / ayol',
    value: `${report.lifeM || '?'} / ${report.lifeF || '?'} yil` })
  facts('Rekordlar', rec)

  // 7. Oila
  const fam = []
  if (report.familiesCount) fam.push({ label: 'Oilalar soni', value: `${report.familiesCount} ta` })
  if (report.avgKids) fam.push({ label: 'O‘rtacha farzand', value: `${report.avgKids} nafar` })
  if (report.biggestFamily) fam.push({ label: 'Eng ko‘p farzandli',
    value: `${report.biggestFamily.names} - ${report.biggestFamily.count} nafar` })
  facts('Oila', fam)

  // 8. Oylar bo'yicha tug'ilish
  const months = report.months || []
  if (months.some(m => m.count > 0)) {
    const top = report.topMonth?.name
    const cols = months.map(m => ({ label: m.name, value: m.count, highlight: m.name === top }))
    B.push({ title: 'Oylar bo‘yicha tug‘ilish', atomic: true, height: 38,
      render: (doc, y) => miniColumns(doc, y + 4, cols) })
  }

  // 9. Tug'ilgan joylar
  bars('Tug‘ilgan joylar', (report.places || []).filter(x => x.count > 0).slice(0, 10)
    .map(x => ({ label: '', value: x.count, right: `${x.name} - ${x.count}` })),
    { labelW: 0, valueW: 74, color: C.indigoLt })

  return B
}

/**
 * Bloklarni sahifalarga taqsimlaydi. Sig'maydigan blok qatorlarga
 * bo'linib, keyingi sahifada "(davomi)" sarlavhasi bilan davom etadi.
 */
function layoutStats(blocks) {
  const HEAD = 9      // sarlavha balandligi
  const AFTER = 9     // blokdan keyingi bo'shliq
  const pages = [[]]
  let y = STAT_TOP_FIRST

  const oxirgi = () => pages[pages.length - 1]
  const yangiSahifa = () => { pages.push([]); y = STAT_TOP_NEXT }

  for (const b of blocks) {
    if (b.atomic) {
      const need = HEAD + b.height + AFTER
      if (y + need > STAT_BOTTOM && oxirgi().length) yangiSahifa()
      oxirgi().push({ ...b, y })
      y += need
      continue
    }

    let rows = b.rows
    let birinchi = true
    while (rows.length) {
      const joy = STAT_BOTTOM - y - HEAD - AFTER
      let sigadi = Math.floor(joy / b.rowH)
      if (sigadi < 1) {
        if (oxirgi().length) { yangiSahifa(); continue }
        sigadi = 1                       // juda tor sahifa — bitta qator
      }
      const bolak = rows.slice(0, sigadi)
      oxirgi().push({
        ...b, y, rows: bolak,
        title: birinchi ? b.title : `${b.title} (davomi)`,
      })
      y += HEAD + bolak.length * b.rowH + AFTER
      rows = rows.slice(sigadi)
      birinchi = false
      if (rows.length) yangiSahifa()
    }
  }
  return pages
}

function statPages(doc, blocks, firstPageNo) {
  const pages = layoutStats(blocks)
  pages.forEach((page, i) => {
    doc.addPage()
    pageDecor(doc)
    if (i === 0) {
      doc.setFont('times', 'normal')
      doc.setFontSize(9)
      ink(doc, C.gold)
      doc.setCharSpace(2.4)
      t(doc, 'BO‘LIM', W / 2, 40, { align: 'center' })
      doc.setCharSpace(0)
      doc.setFont('times', 'bold')
      doc.setFontSize(22)
      ink(doc, C.indigo)
      t(doc, 'Raqamlarda shajara', W / 2, 52, { align: 'center' })
      divider(doc, W / 2, 58, 36)
    } else {
      runningHead(doc, 'Raqamlarda shajara (davomi)')
    }
    page.forEach(b => {
      blockTitle(doc, b.title, b.y)
      b.render(doc, b.y + 6, b.rows)
    })
    pageNumber(doc, firstPageNo + i)
  })
  return firstPageNo + pages.length - 1
}

// ── Shaxs yozuvi ──────────────────────────────────────
const ENTRY_MIN_H = 98        // Odatdagi bo'y — sahifaga ikkitadan sig'adi
const PHOTO_W = 40, PHOTO_H = 50
const KID_ROW = 4.8           // Farzandlar ro'yxatidagi bitta qator
const KID_MAX_ROWS = 12       // Bundan uzuni kitobni buzadi

/**
 * Farzandlar ro'yxati uchun ustun soni, qator soni va shrift.
 *
 * Ustun qancha ko'p bo'lsa, ro'yxat shuncha ixcham — lekin
 * ustun torayadi va uzun ism kesilib qoladi. Shuning uchun ismlar
 * o'lchanadi va hammasi butun sig'adigan eng ixcham joylashuv
 * tanlanadi: to'liq ism kesilgan ismdan muhimroq.
 */
// Testlardan chaqirish uchun ochiq — ikkisi ham haqiqatan buzilgan edi:
// kidLayout uzun ismlarni kesib tashlardi, packPages esa qat'iy
// balandlik tufayli farzandlar ro'yxatini sahifadan chiqarib yuborardi.
export function kidLayout(doc, names, fullW) {
  const n = names.length
  if (!n) return { cols: 0, rows: 0, size: 0 }
  const tanlov = n <= 2 ? [1] : n <= 6 ? [2, 1] : [3, 2, 1]
  for (const cols of tanlov) {
    const size = cols >= 3 ? 9 : cols === 2 ? 9.8 : 10.5
    doc.setFont('times', 'normal')
    doc.setFontSize(size)
    const cw = fullW / cols - 5
    const butun = names.every(nm => doc.getTextWidth(uz(nm)) <= cw)
    if (butun || cols === 1) {
      return { cols, rows: Math.min(KID_MAX_ROWS, Math.ceil(n / cols)), size }
    }
  }
}

/**
 * Yozuvni chizishdan oldin uning o'lchamini hisoblaydi.
 *
 * Ilgari bo'y qat'iy 98 mm edi, shuning uchun farzandlari ko'p
 * odamnikiga joy yetmay, ro'yxat "va yana N nafar" bo'lib kesilardi.
 * Endi yozuv kerakligicha cho'ziladi; sahifaga nechta sig'ishini
 * packPages hisoblaydi.
 *
 * Chizish shu rejaga qarab boradi — o'lcham bilan chizma ikki joyda
 * alohida hisoblanmaydi, shuning uchun bir-biridan ajralib ketmaydi.
 */
function planEntry(doc, p, ctx) {
  const dead = !!p.death_date
  const tw = CONTENT_W - (9 + PHOTO_W + 13) - 9
  const colW = (tw - 8) / 2

  doc.setFont('times', 'bold')
  doc.setFontSize(17)
  const nameLines = doc.splitTextToSize(uz(p.full_name || '—'), tw).slice(0, 2)

  const tags = [p.gender === 'male' ? 'Erkak' : 'Ayol']
  if (p.child_number) tags.push(`${p.child_number}-farzand`)
  if (dead) tags.push('vafot etgan')

  const age = ageOf(p)
  const father = p.father_id ? ctx.byId.get(p.father_id) : null
  const mother = p.mother_id ? ctx.byId.get(p.mother_id) : null
  const spouses = (p.families || []).map(f => f.partner_name).filter(Boolean)
  const kids = ctx.childrenOf.get(p.id) || []

  // Faqat ma'lumoti bor maydonlar chiqadi — kitobda bo'sh "-" turmasin.
  // Farzandlar bu yerda emas, pastda to'liq ism bilan chiqadi.
  const fields = [
    ['Tug‘ilgan', p.birth_date ? longDate(p.birth_date) : null],
    ['Yoshi', age == null ? null : (dead ? `${age} yil umr ko‘rgan` : `${age} yosh`)],
    ['Tug‘ilgan joy', p.birth_place],
    ['Vafot etgan', dead ? longDate(p.death_date) : null],
    ['Otasi', father?.full_name],
    ['Onasi', mother?.full_name],
    ['Turmush o‘rtog‘i', spouses.length ? spouses.join(', ') : null],
    ['Telefon', p.phone],
  ].filter(([, v]) => v)

  // Qiymat ikkinchi qatorga o'tsa, o'sha qator balandroq bo'ladi
  doc.setFont('times', 'normal')
  doc.setFontSize(11.5)
  const wraps = v => (doc.splitTextToSize(uz(v || ''), colW).length > 1 ? 1 : 0)
  const fieldRows = []
  for (let i = 0; i < fields.length; i += 2) {
    const a = fields[i], b = fields[i + 1] || null
    fieldRows.push({ a, b, extra: Math.max(wraps(a[1]), b ? wraps(b[1]) : 0) })
  }

  const ty = 15 + 7.2 * Math.max(1, nameLines.length)
  let ry = ty + 12
  fieldRows.forEach(r => { ry += 10.4 + r.extra * 4.6 })

  const evs = (ctx.eventsOf.get(p.id) || [])
    .filter(e => e.type !== 'birthday' && e.type !== 'death')
  const evLine = evs.length
    ? evs.slice(0, 4)
        .map(e => `${(e.date || '').slice(0, 4)} ${uz(e.type_display)}`.trim())
        .join('  ·  ')
    : null

  const kidNames = kids.map(k => k.full_name).filter(Boolean)
  const n = kidNames.length
  const fullW = CONTENT_W - 18
  const { cols: kidCols, rows: kidRows, size: kidSize } =
    kidLayout(doc, kidNames, fullW)

  // Ro'yxat surat ostidan pastda boshlanadi, aks holda suratga kirib ketadi
  let by = Math.max(ry + 2, 9 + PHOTO_H + 4)
  if (evLine) by += 7.5
  const kidBarY = by
  const kidTop = by + 9.5
  if (n) by = kidTop + (kidRows - 1) * KID_ROW + 2

  return {
    nameLines, tags, fieldRows, tw, colW, ry, ty,
    evLine, kidNames, kidCols, kidRows, kidSize, kidBarY, kidTop,
    h: Math.max(ENTRY_MIN_H, by + 5),
  }
}

function personEntry(doc, p, y, ctx, plan) {
  const x = MARGIN
  const male = p.gender === 'male'
  const accent = male ? C.male : C.female
  const H = plan.h

  // Yengil fon va ramka
  fill(doc, C.white)
  doc.roundedRect(x, y, CONTENT_W, H, 2.5, 2.5, 'F')
  alpha(doc, 0.5)
  draw(doc, C.line)
  doc.setLineWidth(0.4)
  doc.roundedRect(x, y, CONTENT_W, H, 2.5, 2.5, 'S')
  opaque(doc)

  // Chap yon rang chizig'i
  fill(doc, accent)
  doc.rect(x, y + 2.5, 1.6, H - 5, 'F')

  // ── Surat lavhasi ──
  const pw = PHOTO_W, ph = PHOTO_H
  const px = x + 9, py = y + 9
  const img = ctx.photos.get(p.id)

  // Oltin ramka
  draw(doc, C.gold)
  doc.setLineWidth(0.5)
  doc.rect(px - 1.6, py - 1.6, pw + 3.2, ph + 3.2, 'S')

  if (img) {
    fill(doc, C.creamDk)
    doc.rect(px, py, pw, ph, 'F')

    // Ramka ichini kesib qo'yamiz — rasm chetidan oshib chiqmasin
    doc.saveGraphicsState()
    doc.rect(px, py, pw, ph, null)
    doc.clip()
    doc.discardPath()

    // Nisbatni saqlab, ramkani to'liq qoplaydigan o'lcham
    const scale = Math.max(pw / img.w, ph / img.h)
    const dw = img.w * scale, dh = img.h * scale
    // Yuzlar odatda tepada bo'ladi — gorizontal markaz, vertikal yuqoriroq
    doc.addImage(img.dataUrl, px - (dw - pw) / 2, py - (dh - ph) * 0.3, dw, dh,
                 `ph${p.id}`, 'MEDIUM')

    doc.restoreGraphicsState()
  } else {
    // Rasm yo'q — monogramma
    fill(doc, male ? [232, 236, 248] : [250, 234, 242])
    doc.rect(px, py, pw, ph, 'F')
    const initials = uz(p.full_name || '?').split(/\s+/).filter(Boolean)
      .slice(0, 2).map(s => s[0]).join('').toUpperCase()
    doc.setFont('times', 'bold')
    doc.setFontSize(26)
    ink(doc, accent)
    t(doc, initials || '?', px + pw / 2, py + ph / 2 + 5, { align: 'center' })
    doc.setFont('times', 'italic')
    doc.setFontSize(8)
    ink(doc, C.muted)
    t(doc, 'surat yo‘q', px + pw / 2, py + ph - 5, { align: 'center' })
  }

  // ── Matn qismi ──
  const tx = px + pw + 13
  const tw = plan.tw

  // Ism
  doc.setFont('times', 'bold')
  doc.setFontSize(17)
  ink(doc, C.ink)
  let ny = y + 15
  plan.nameLines.forEach(ln => { doc.text(ln, tx, ny); ny += 7.2 })

  // Belgi qatori
  const ty = y + plan.ty
  doc.setFont('times', 'italic')
  doc.setFontSize(10.5)
  ink(doc, accent)
  t(doc, plan.tags.join('  ·  '), tx, ty + 0.5)

  alpha(doc, 0.6)
  draw(doc, C.line)
  doc.setLineWidth(0.3)
  doc.line(tx, ty + 4.5, x + CONTENT_W - 9, ty + 4.5)
  opaque(doc)

  // ── Ma'lumot ustunlari ──
  const colW = plan.colW
  const c1 = tx, c2 = tx + colW + 8
  let ry = ty + 12

  plan.fieldRows.forEach(({ a, b, extra }) => {
    label(doc, a[0], c1, ry)
    value(doc, a[1], c1, ry + 5.6, colW, 11.5)
    if (b) {
      label(doc, b[0], c2, ry)
      value(doc, b[1], c2, ry + 5.6, colW, 11.5)
    }
    ry += 10.4 + extra * 4.6
  })

  // ── Hayot yo'li va farzandlar ──
  //
  // Ilgari ikkalasi bitta siqiq ikki qatorlik izohga tiqilardi va
  // farzandlardan atigi 3 tasi chiqardi — holbuki surat ostida va
  // o'ngda bo'sh joy turardi. Endi ikkalasi suratdan boshlab to'liq
  // kenglikdan foydalanadi, farzandlar esa ustunlarga bo'linib,
  // to'liq ism bilan yoziladi.
  const fullX = px
  const fullW = x + CONTENT_W - 9 - fullX

  if (plan.evLine) {
    doc.setFont('times', 'italic')
    doc.setFontSize(9.5)
    ink(doc, C.inkSoft)
    doc.text(doc.splitTextToSize(uz(plan.evLine), fullW)[0],
             fullX, y + plan.kidBarY - 4)
  }

  if (plan.kidNames.length) {
    const barY = y + plan.kidBarY
    alpha(doc, 0.5)
    draw(doc, C.line)
    doc.setLineWidth(0.3)
    doc.line(fullX, barY, fullX + fullW, barY)
    opaque(doc)
    label(doc, `Farzandlari — ${plan.kidNames.length} nafar`, fullX, barY + 5.5)

    const { kidCols: cols, kidRows: rows, kidNames: names } = plan
    const cw = fullW / cols
    const listTop = y + plan.kidTop
    const sigadi = Math.min(names.length, rows * cols)
    const qoldi = names.length - sigadi

    doc.setFont('times', 'normal')
    doc.setFontSize(plan.kidSize)

    for (let i = 0; i < sigadi; i += 1) {
      const cx = fullX + Math.floor(i / rows) * cw
      const cy = listTop + (i % rows) * KID_ROW

      // Hammasi sig'masa, oxirgi katak qolganini aytadi
      if (qoldi > 0 && i === sigadi - 1) {
        doc.setFont('times', 'italic')
        ink(doc, C.muted)
        t(doc, `va yana ${qoldi + 1} nafar`, cx, cy)
        break
      }

      fill(doc, C.gold)
      doc.circle(cx + 0.9, cy - 1.2, 0.65, 'F')
      ink(doc, C.ink)
      // Bitta ustunda ham sig'maydigan ism — kesilgani ko'rinib tursin
      let nomi = uz(names[i])
      if (doc.getTextWidth(nomi) > cw - 5) {
        while (nomi.length > 4 && doc.getTextWidth(nomi + '…') > cw - 5) {
          nomi = nomi.slice(0, -1)
        }
        nomi += '…'
      }
      doc.text(nomi, cx + 3.2, cy)
    }
  } else if (!plan.evLine && ry + 16 < y + H) {
    // Ma'lumot kam bo'lsa — pastdagi bo'sh joyga mayda bezak
    alpha(doc, 0.45)
    divider(doc, tx + tw / 2, y + H - 13, Math.min(26, tw / 3), C.goldPale)
    opaque(doc)
  }
}


const PAGE_TOP_FIRST = 68     // Bo'lim sarlavhasi ostidan
const PAGE_TOP_NEXT  = 36     // "(davomi)" sarlavhasi ostidan
const PAGE_BOTTOM    = 272
const ENTRY_GAP      = 8

/**
 * Yozuvlarni sahifalarga joylaydi.
 *
 * Bo'y endi har xil bo'lgani uchun sahifaga nechta sig'ishi
 * oldindan ma'lum emas — shuning uchun birma-bir joylab boramiz.
 * Mundarija ham, chizish ham shu bitta natijadan foydalanadi,
 * aks holda sahifa raqamlari haqiqatdan ajralib qolardi.
 */
export function packPages(items) {
  const pages = []
  let cur = []
  let y = PAGE_TOP_FIRST
  for (const it of items) {
    if (cur.length && y + it.plan.h > PAGE_BOTTOM) {
      pages.push(cur)
      cur = []
      y = PAGE_TOP_NEXT
    }
    cur.push({ ...it, y })
    y += it.plan.h + ENTRY_GAP
  }
  if (cur.length) pages.push(cur)
  return pages
}

function closingPage(doc, { title, today }) {
  pageDecor(doc, { tone: 'dark' })

  treeEmblem(doc, W / 2, 110, 1.0)

  divider(doc, W / 2, 158, 38, C.goldPale)

  doc.setFont('times', 'italic')
  doc.setFontSize(15)
  ink(doc, C.white)
  const words = ["Shajara saqlangan uyda - ildiz bor,", 'ildiz bor joyda - kelajak bor.']
  words.forEach((ln, i) => t(doc, ln, W / 2, 176 + i * 9, { align: 'center' }))

  doc.setFont('times', 'bold')
  doc.setFontSize(13)
  ink(doc, C.goldPale)
  t(doc, uz(title), W / 2, 206, { align: 'center' })

  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  ink(doc, C.goldPale)
  t(doc, today, W / 2, 216, { align: 'center' })
}

// ══════════════════════════════════════════════════════════════════
//  ASOSIY FUNKSIYA
// ══════════════════════════════════════════════════════════════════

/**
 * @param persons   ro'yxatdagi barcha shaxslar (photo_url bilan)
 * @param genStats  avlodlar statistikasi (_persons bilan)
 * @param stats     { total, male, female, alive, deceased }
 * @param title     oila nomi (muqovaga chiqadi)
 * @param events    { [personId]: [{type, type_display, date}] } — ixtiyoriy
 * @param report    statistika bo'limi uchun raqamlar (ixtiyoriy)
 * @param onProgress(bosqich, qilingan, jami)
 */
export async function exportFamilyPDF({
  persons = [], genStats = [], stats = {}, title, events = {},
  report = {}, onProgress,
} = {}) {
  const bookTitle = title || 'Oila shajarasi'
  const today = shortDate(new Date().toISOString().slice(0, 10))
  const year = new Date().getFullYear()

  // Rasmlarni oldindan yuklaymiz
  onProgress?.('photos', 0, persons.filter(p => p.photo_url).length)
  const photos = await loadAllPhotos(persons, (d, total) =>
    onProgress?.('photos', d, total))

  // Tezkor qidiruv jadvallari
  const byId = new Map(persons.map(p => [p.id, p]))
  const childrenOf = new Map()
  persons.forEach(p => {
    for (const pid of [p.father_id, p.mother_id]) {
      if (!pid) continue
      if (!childrenOf.has(pid)) childrenOf.set(pid, [])
      childrenOf.get(pid).push(p)
    }
  })
  childrenOf.forEach(list => list.sort(
    (a, b) => (a.child_number || 99) - (b.child_number || 99)))
  const eventsOf = new Map(Object.entries(events).map(([k, v]) => [Number(k), v]))

  const ctx = { photos, byId, childrenOf, eventsOf }

  // Matn o'lchovi shrift metrikasiga bog'liq, shuning uchun hujjat
  // sahifalashdan oldin yaratiladi.
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  // ── Sahifalarni oldindan hisoblaymiz ──
  const sections = genStats
    .map(gs => ({ gs, people: gs._persons || [] }))
    .filter(s => s.people.length)
  sections.forEach(s => {
    s.pages = packPages(s.people.map(p => ({ p, plan: planEntry(doc, p, ctx) })))
  })

  // Avval mundarija necha sahifa olishini bilib olamiz — shundagina
  // bo'limlar qaysi sahifadan boshlanishi aniq bo'ladi.
  const fullStats = {
    total: stats.total ?? persons.length,
    male: stats.male ?? 0, female: stats.female ?? 0,
    alive: stats.alive ?? 0, deceased: stats.deceased ?? 0,
  }
  const statBlocks = buildStatBlocks(report, fullStats, genStats)
  const statPageCount = statBlocks.length ? layoutStats(statBlocks).length : 0

  const tocRows = []
  if (statPageCount) tocRows.push({ kind: 'section', title: 'Raqamlarda shajara' })
  sections.forEach(s => {
    tocRows.push({ kind: 'section', title: s.gs.name })
    s.people.forEach(p => tocRows.push({ kind: 'person', title: p.full_name }))
  })
  tocRows.push({ kind: 'plain', title: 'Yakun' })

  const tocPages = layoutContents(tocRows).pages
  // Muqova(1) + So'z boshi(2) + mundarija + statistika
  const firstStatPage = 3 + tocPages
  const firstSectionPage = firstStatPage + statPageCount

  // Endi haqiqiy raqamlarni qo'yamiz
  let cursor = firstSectionPage
  let ri = 0
  if (statPageCount) {
    tocRows[0].page = firstStatPage
    tocRows[0].note = `${statBlocks.length} ta ko‘rsatkich`
    ri = 1
  }
  sections.forEach(s => {
    tocRows[ri].page = cursor
    tocRows[ri].note = `${s.people.length} nafar a‘zo`
    ri += 1
    const qaysiSahifa = new Map()
    s.pages.forEach((pg, pi) => pg.forEach(it => qaysiSahifa.set(it.p.id, cursor + pi)))
    s.people.forEach(p => {
      tocRows[ri].page = qaysiSahifa.get(p.id)
      ri += 1
    })
    cursor += s.pages.length
  })
  tocRows[ri].page = cursor   // Yakun

  // ── Chizish ──

  coverPage(doc, {
    title: bookTitle, subtitle: 'SHAJARA KITOBI',
    stats: fullStats, genCount: sections.length, year,
  })

  doc.addPage()
  forewordPage(doc, { title: bookTitle, today, stats: fullStats, genCount: sections.length })
  pageNumber(doc, 2)

  doc.addPage()
  pageDecor(doc)
  let pageNo = contentsPages(doc, tocRows, 3)

  if (statPageCount) {
    pageNo = statPages(doc, statBlocks, firstStatPage)
  }

  let drawn = 0
  const totalPeople = sections.reduce((n, s) => n + s.people.length, 0)

  for (const { gs, pages } of sections) {
    pages.forEach((pg, pi) => {
      doc.addPage()
      pageDecor(doc)
      pageNo += 1
      if (pi === 0) generationBanner(doc, gs, 32)
      else runningHead(doc, `${gs.name} (davomi)`)

      pg.forEach(({ p, plan, y }) => {
        personEntry(doc, p, y, ctx, plan)
        drawn += 1
        onProgress?.('draw', drawn, totalPeople)
      })
      pageNumber(doc, pageNo)
    })
  }

  doc.addPage()
  pageNo += 1
  closingPage(doc, { title: bookTitle, today })
  pageNumber(doc, pageNo, 'dark')

  const safe = uz(bookTitle).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')
  doc.save(`${safe || 'shajara'}-kitobi-${new Date().toISOString().slice(0, 10)}.pdf`)
}

export default exportFamilyPDF
