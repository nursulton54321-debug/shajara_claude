/**
 * Shajara kitobi — PDF.
 *
 * Maqsad: oddiy hisobot emas, haqiqiy oila kitobi. Muqova, epigraf,
 * mundarija, bir sahifalik umumiy shajara, suratli daraxt, avlodlar bo'yicha xonadonlar,
 * suratlar, sahifa chetida xira naqsh va bezakli raqam.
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
import { isDead } from './familyStats'
import { C, fill, ink, draw, alpha, opaque, uz, t, longDate, shortDate, ageOf, safeName } from './pdfBase'
import { lifeRows } from './lifeTimeline'
import { planSheet, drawTree, drawLegend, childBadge } from './treeSheetPDF'
import { planPhotoTree, drawPhotoTree } from './photoTreePDF'

// ── O'lchamlar (mm) ───────────────────────────────────────────────
const PAGE_W = 210, PAGE_H = 297
const W = PAGE_W
const H = PAGE_H
const MARGIN = 17          // matn maydoni cheti
const ORN = 11             // naqsh chizig'i cheti
const CONTENT_W = W - MARGIN * 2

// ── Rasmlarni yuklash ─────────────────────────────────────────────
// Kitobda surat 21x26 mm bo'lib chiqadi — 300 nuqta/duymda ~320 px yetadi,
// kattalashtirib ko'rish uchun biroz zaxira bilan.
// Asl rasm 3-4 megapiksel bo'lishi mumkin; uni shundayligicha joylasak
// PDF o'nlab megabaytga chiqib, yuklab olish ham, ochish ham og'irlashadi.
const PHOTO_MAX_PX = 520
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

/** jsPDF yangi sahifani oldingisining yo'nalishida ochadi — yotiq sahifadan keyin ham tik bo'lsin. */
const newPage = doc => doc.addPage('a4', 'portrait')

/** Har bir sahifaning ramkasi va xira naqshlari. */
function pageDecor(doc, { tone = 'light', w: W = PAGE_W, h: H = PAGE_H } = {}) {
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
  // Ichki sahifalarda kichikroq — matnning ustiga chiqmasin
  const f = tone === 'dark' ? 1 : 0.55
  cornerFlourish(doc, ORN + 3.4, ORN + 3.4,  f,  f)
  cornerFlourish(doc, W - ORN - 3.4, ORN + 3.4, -f,  f)
  cornerFlourish(doc, ORN + 3.4, H - ORN - 3.4,  f, -f)
  cornerFlourish(doc, W - ORN - 3.4, H - ORN - 3.4, -f, -f)
  opaque(doc)

  if (tone !== 'dark' && H > W) {
    sideVine(doc, ORN - 4.2, -1)
    sideVine(doc, W - ORN + 4.2, 1)
  }
}

/** Pastdagi bezakli sahifa raqami. */
function pageNumber(doc, n, tone = 'light', W = PAGE_W, H = PAGE_H) {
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
  t(doc, String(n), cx, cy + 1.5, { align: 'center' })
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
  epi.forEach((ln, i) => doc.text(ln, W / 2, 68 + i * 8, { align: 'center' }))

  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  ink(doc, C.muted)
  t(doc, 'Sharq hikmati', W / 2, 68 + epi.length * 8, { align: 'center' })

  // Matn
  const body = [
    `Bu kitob ${uz(title)} oilasining shajarasi — avlodlar silsilasini ` +
    'bir joyga jamlagan xotira daftari.',
    `Kitobga ${stats.total} nafar oila a‘zosi kiritilgan. Ular ${genCount} ta avlodga ` +
    `bo‘lingan: ${stats.male} nafar erkak va ${stats.female} nafar ayol. ` +
    `Hozirda ${stats.alive} nafari hayot, ${stats.deceased} nafari esa abadiy xotiramizda qoldi.`,
    'Shajara — faqat ismlar ro‘yxati emas. U bugungi kunni o‘tmish bilan ' +
    'bog‘laydigan ko‘prik. Ushbu kitob kelajak avlodlar uchun saqlansin.',
  ]
  let y = 90
  body.forEach(par => {
    doc.setFont('times', 'normal')
    doc.setFontSize(12.5)
    ink(doc, C.ink)
    doc.splitTextToSize(uz(par), CONTENT_W - 10).forEach(ln => { doc.text(ln, MARGIN + 5, y); y += 6.4 })
    y += 3.4
  })

  // Kitobdan foydalanish: xonadon blokini qanday o'qish kerak
  y += 6
  doc.setFont('times', 'bold')
  doc.setFontSize(13)
  ink(doc, C.indigo)
  t(doc, 'Kitobni qanday o‘qish kerak', MARGIN + 5, y)
  draw(doc, C.gold)
  doc.setLineWidth(0.4)
  doc.line(MARGIN + 66, y - 1.4, MARGIN + CONTENT_W - 5, y - 1.4)
  y += 11
  const guide = [
    [x => {
      fill(doc, C.indigo); doc.circle(x, y - 1.4, 3.6, 'F')
      doc.setFont('times', 'bold'); doc.setFontSize(10); ink(doc, C.white)
      t(doc, '5', x, y - 0.1, { align: 'center' })
    }, 'Avlod', 'Shajara boshidan hisoblangan avlod raqami. Avlodlar ketma-ket keladi.'],
    [x => {
      fill(doc, C.gold)
      doc.lines([[2, -2], [2, 2], [-2, 2], [-2, -2]], x - 2, y - 1.4, [1, 1], 'F')
    }, 'Aka-uka va opa-singillar', 'Bir ota-onaning farzandlari bitta sarlavha ostida, tug‘ilish tartibida.'],
    [x => rings(doc, x, y - 1.4), 'Xonadon', 'Er-xotin yonma-yon turadi, farzandlari ularning ostida yozilgan.'],
    [x => {
      doc.setFont('times', 'normal'); doc.setFontSize(12); ink(doc, C.gold)
      t(doc, '(14)', x, y, { align: 'center' })
    }, 'Sahifa raqami', 'Ism yonidagi raqam — shu kishi haqida yozilgan sahifa. Ekranda bosilsa, o‘sha sahifa ochiladi.'],
    [x => {
      fill(doc, C.male); doc.rect(x - 2.6, y - 4, 1.6, 5.4, 'F')
      fill(doc, C.female); doc.rect(x + 1, y - 4, 1.6, 5.4, 'F')
    }, 'Ranglar', 'Ko‘k — erkaklar, pushti — ayollar.'],
  ]
  guide.forEach(([icon, name, text]) => {
    icon(MARGIN + 10)
    doc.setFont('times', 'bold')
    doc.setFontSize(11.5)
    ink(doc, C.ink)
    t(doc, name, MARGIN + 18, y)
    doc.setFont('times', 'normal')
    doc.setFontSize(11)
    ink(doc, C.inkSoft)
    const lines = doc.splitTextToSize(uz(text), CONTENT_W - 70)
    doc.text(lines, MARGIN + 65, y)
    y += Math.max(1, lines.length) * 4.6 + 6
  })

  divider(doc, W / 2, 256, 34)
  doc.setFont('times', 'italic')
  doc.setFontSize(10.5)
  ink(doc, C.muted)
  t(doc, `Kitob ${today} sanasida shakllantirildi`, W / 2, 264, { align: 'center' })
}

// Umumiy shajara sahifasidagi maydon: yotiq sahifa, juda katta oilada tik
const TREE_AREAS = [
  { x: 17, y: 41, w: 263, h: 132, pageW: PAGE_H, pageH: PAGE_W, orientation: 'landscape', legend: 180 },
  { x: MARGIN, y: 50, w: CONTENT_W, h: 210, pageW: PAGE_W, pageH: PAGE_H, orientation: 'portrait', legend: 268 },
]

/** Butun shajara bitta sahifada — kitobning xaritasi. */
function overviewPage(doc, plan, pageNo) {
  const { o, s, area } = plan
  const { pageW, pageH } = area
  doc.addPage('a4', area.orientation)
  pageDecor(doc, { w: pageW, h: pageH })
  const top = area.y - 16
  doc.setFont('times', 'bold')
  doc.setFontSize(22)
  ink(doc, C.indigo)
  t(doc, 'Shajara bir qarashda', pageW / 2, top + 2, { align: 'center' })
  divider(doc, pageW / 2, top + 7, 36)
  drawTree(doc, plan, area.x + (area.w - o.w * s) / 2, area.y + (area.h - o.h * s) * 0.4)
  drawLegend(doc, pageW / 2, area.legend, 0.95)
  pageNumber(doc, pageNo, 'light', pageW, pageH)
}

/** Saytdagi daraxt ko'rinishida, suratlar bilan. */
function photoTreePage(doc, plan, photos, pageNo) {
  doc.addPage(plan.format, 'landscape')
  drawPhotoTree(doc, plan, { title: 'Suratli shajara', photos })
  pageNumber(doc, pageNo, 'dark', plan.W, plan.H)
}

/**
 * Mundarija — har doim bitta sahifa.
 *
 * Avval yirik ko'rinish sinaladi, sig'masa qatorlar zichlashadi va ustun
 * qo'shiladi. Juda katta oilada faqat avlodlar yoziladi: ismlar baribir
 * o'z avlodining sahifasidan topiladi.
 */
const TOC_TOP = 62
const TOC_BOTTOM = 266
const TOC_GAP = 9
const TOC_H = { section: 8.6, person: 5.5, plain: 8.6 }
const TOC_FITS = [[1, 1], [2, 1], [2, 0.9], [2, 0.8], [3, 0.85], [3, 0.75], [3, 0.66], [4, 0.66], [4, 0.58]]

/** Satrlarni bitta sahifaga taqsimlaydi: { slots, cols, k, colW }. */
export function layoutContents(rows) {
  const attempt = (list, cols, k) => {
    const rowH = r => (TOC_H[r.kind] || TOC_H.plain) * k
    const total = list.reduce((n, r) => n + rowH(r) + (r.kind === 'person' ? 0 : 3 * k), 0)
    if (total > (TOC_BOTTOM - TOC_TOP) * cols) return null
    // Ustunlar balandligi teng bo'lsin, sig'masa oxirigacha to'ldiriladi
    for (const target of [TOC_TOP + total / cols + 4 * k, TOC_BOTTOM]) {
      const slots = []
      let col = 0, y = TOC_TOP
      for (const row of list) {
        const head = row.kind !== 'person'
        // Bo'lim sarlavhasi ustun tagida yolg'iz qolmasin
        const need = rowH(row) + (row.kind === 'section' && row.gs ? TOC_H.person * k + 3 * k : 0)
        if (y > TOC_TOP && y + need > Math.min(target, TOC_BOTTOM) + 0.01) { col += 1; y = TOC_TOP }
        if (head && y > TOC_TOP) y += 3 * k
        slots.push({ row, col, y })
        y += rowH(row)
      }
      if (col < cols) return { slots, cols, k, colW: (CONTENT_W - TOC_GAP * (Math.max(cols, 2) - 1)) / Math.max(cols, 2) }
    }
    return null
  }
  for (const [cols, k] of TOC_FITS) {
    if (cols === 1 && rows.length > 12) continue
    const found = attempt(rows, cols, k)
    if (found) return found
  }
  const short = rows.filter(r => r.kind !== 'person')
  return attempt(short, 1, 1) || attempt(short, 2, 0.8) || attempt(short, 4, 0.5)
}

function contentsPage(doc, rows, pageNo) {
  const { slots, cols, k, colW } = layoutContents(rows)
  const colX = col => (cols === 1 ? MARGIN + (CONTENT_W - colW) / 2 : MARGIN + col * (colW + TOC_GAP))

  doc.setFont('times', 'bold')
  doc.setFontSize(10)
  ink(doc, C.gold)
  doc.setCharSpace(2)
  t(doc, 'MUNDARIJA', W / 2, 44, { align: 'center' })
  doc.setCharSpace(0)
  divider(doc, W / 2, 51, 30)
  // Ustunlar orasidagi nozik chiziq
  alpha(doc, 0.3)
  draw(doc, C.line)
  doc.setLineWidth(0.3)
  for (let c = 1; c < cols; c++) {
    const x = colX(c) - TOC_GAP / 2
    doc.line(x, TOC_TOP - 6, x, TOC_BOTTOM - 4)
  }
  opaque(doc)

  slots.forEach(({ row, col, y }) => {
    const isSection = row.kind === 'section'
    const x0 = colX(col)
    const indent = row.kind === 'person' ? (cols > 2 ? 3 : 7) * k : 0

    if (isSection) {
      // Sarlavha ustidagi ingichka chiziq
      alpha(doc, 0.5)
      draw(doc, C.gold)
      doc.setLineWidth(0.3)
      doc.line(x0, y - 5 * k, x0 + colW, y - 5 * k)
      opaque(doc)
    }

    const base = (isSection ? 12 : 10.5) * k
    doc.setFont('times', isSection ? 'bold' : 'normal')
    doc.setFontSize(base)
    ink(doc, isSection ? C.indigo : C.ink)
    const text = uz(row.title)
    // Uzun ism sahifa raqamiga kirib ketmasin
    const room = colW - indent - 8 * k
    if (doc.getTextWidth(text) > room) doc.setFontSize(base * room / doc.getTextWidth(text))
    t(doc, text, x0 + indent, y)
    let textW = doc.getTextWidth(text)
    if (row.note) {
      doc.setFont('times', 'italic')
      doc.setFontSize(9 * k)
      ink(doc, C.muted)
      t(doc, row.note, x0 + indent + textW + 2.5 * k, y)
      textW += 2.5 * k + doc.getTextWidth(uz(row.note))
    }

    const numStr = String(row.page)
    const numFont = () => {
      doc.setFont('times', isSection ? 'bold' : 'normal')
      doc.setFontSize((isSection ? 11.5 : 10.5) * k)
    }
    numFont()
    const from = x0 + indent + textW + 2 * k
    const to = x0 + colW - doc.getTextWidth(numStr) - 2 * k
    if (to > from) {
      alpha(doc, isSection ? 0.5 : 0.35)
      ink(doc, C.muted)
      doc.setFont('times', 'normal')
      doc.setFontSize(10 * k)
      const dotW = doc.getTextWidth('.')
      doc.text('.'.repeat(Math.max(0, Math.floor((to - from) / dotW))), from, y)
      opaque(doc)
    }

    ink(doc, isSection ? C.gold : C.inkSoft)
    numFont()
    t(doc, numStr, x0 + colW, y, { align: 'right' })

    // Satr bosilsa o'sha sahifa ochiladi
    if (row.page) doc.link(x0, y - 4 * k, colW, (TOC_H[row.kind] || TOC_H.plain) * k, { pageNumber: row.page })
  })

  pageNumber(doc, pageNo)
}

/** Avlod sarlavhasi: raqamli medalyon, nomi va qisqa hisoboti. */
function generationBanner(doc, gs, x, y) {
  const cy = y + 6.5
  fill(doc, C.indigo)
  doc.circle(x + 6.5, cy, 6.5, 'F')
  draw(doc, C.goldPale)
  doc.setLineWidth(0.4)
  doc.circle(x + 6.5, cy, 5.4, 'S')
  doc.setFont('times', 'bold')
  const badge = String(gs.badge || gs.gen)
  doc.setFontSize([15, 13, 11.5][badge.length - 1] || 9.5)
  ink(doc, C.white)
  t(doc, badge, x + 6.5, cy + 1.8, { align: 'center' })

  doc.setFontSize(18)
  ink(doc, C.indigo)
  t(doc, gs.name, x + 17, cy + 2.2)

  doc.setFont('times', 'italic')
  doc.setFontSize(10.5)
  ink(doc, C.inkSoft)
  const bits = [`${gs.total} nafar a‘zo`]
  if (gs.male) bits.push(`${gs.male} erkak`)
  if (gs.female) bits.push(`${gs.female} ayol`)
  if (gs.about) bits.unshift(gs.about)
  if (gs.avgAge) bits.push(`o‘rtacha ${gs.avgAge} yosh`)
  t(doc, bits.join('  ·  '), x + CONTENT_W, cy + 2, { align: 'right' })

  draw(doc, C.gold)
  doc.setLineWidth(0.5)
  doc.line(x + 17, y + 13, x + CONTENT_W, y + 13)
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

const STAT_START = 32
const STAT_HEAD = 21          // bo'lim nomidan birinchi blokkacha
const STAT_TOP_NEXT = 36
const STAT_BOTTOM = 271
const STAT_MIN_ROOM = 90      // shundan kam joy qolsa, yangi sahifadan boshlanadi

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
    doc.roundedRect(x, y, tw, 20, 2, 2, 'F')
    alpha(doc, 0.5)
    draw(doc, C.line)
    doc.setLineWidth(0.35)
    doc.roundedRect(x, y, tw, 20, 2, 2, 'S')
    opaque(doc)
    fill(doc, it.color || C.indigo)
    doc.rect(x, y + 1.5, 1.4, 17, 'F')

    doc.setFont('times', 'bold')
    doc.setFontSize(17)
    ink(doc, it.color || C.indigo)
    t(doc, String(it.value), x + tw / 2, y + 10, { align: 'center' })
    doc.setFont('times', 'normal')
    doc.setFontSize(8.6)
    ink(doc, C.muted)
    t(doc, it.label, x + tw / 2, y + 16.4, { align: 'center' })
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
  const h = opts.h ?? 5.4

  rows.forEach((r, i) => {
    const ry = y + i * (h + 1.8)

    doc.setFont('times', 'normal')
    doc.setFontSize(10)
    ink(doc, C.inkSoft)
    t(doc, r.label, MARGIN, ry + h - 1.1)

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
        t(doc, String(part.value), x + pw / 2, ry + h - 1.6, { align: 'center' })
      }
      x += pw
    })

    doc.setFont('times', 'bold')
    doc.setFontSize(10)
    ink(doc, C.ink)
    t(doc, r.right ?? String(r.value), MARGIN + CONTENT_W, ry + h - 1.1, { align: 'right' })
  })
  return rows.length * (h + 1.8)
}

/** Yosh piramidasi — chapda erkaklar, o'ngda ayollar. */
function pyramidRows(doc, y, rows) {
  const midW = 24
  const half = (CONTENT_W - midW) / 2
  const cx = MARGIN + half
  const max = Math.max(1, ...rows.map(r => Math.max(r.male, r.female)))
  const h = 5

  // Sarlavhalar
  doc.setFont('times', 'bold')
  doc.setFontSize(9)
  ink(doc, C.male)
  t(doc, 'ERKAKLAR', cx - 3, y - 2, { align: 'right' })
  ink(doc, C.female)
  t(doc, 'AYOLLAR', cx + midW + 3, y - 2)

  rows.forEach((r, i) => {
    const ry = y + i * (h + 2.2)
    // Ustun uchidagi raqamga joy qoladi
    const mw = (r.male / max) * (half - 6)
    const fw = (r.female / max) * (half - 6)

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
  return rows.length * (h + 2.2)
}

/** Mayda tik ustunlar (oylar, o'n yilliklar). parts — ustun bo'laklari. */
function miniColumns(doc, y, rows) {
  const gap = 2.4
  // Ustun kam bo'lsa ular haddan tashqari yo'g'onlashmasin
  const cw = Math.min(24, (CONTENT_W - gap * (rows.length - 1)) / rows.length)
  const max = Math.max(1, ...rows.map(r => r.value))
  const H0 = 22

  rows.forEach((r, i) => {
    const x = MARGIN + i * (cw + gap)
    const bh = Math.max(0.8, (r.value / max) * H0)
    fill(doc, C.creamDk)
    doc.roundedRect(x, y, cw, H0, 1, 1, 'F')
    let top = y + H0 - bh
    const parts = r.parts || [{ value: r.value, color: r.highlight ? C.gold : C.indigoLt }]
    parts.forEach(part => {
      if (!(part.value > 0)) return
      const ph = (part.value / r.value) * bh
      fill(doc, part.color)
      doc.rect(x, top, cw, ph, 'F')
      top += ph
    })
    if (!r.value) { fill(doc, C.indigoLt); doc.rect(x, top, cw, bh, 'F') }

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
    const ry = y + i * 6.8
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
      doc.line(MARGIN, ry + 2.4, MARGIN + CONTENT_W, ry + 2.4)
      opaque(doc)
    }
  })
  return items.length * 6.8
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
    if (rows.length) B.push({ title, rows, rowH: 7.2,
      render: (doc, y, rs) => barRows(doc, y, rs, opts) })
  }
  const facts = (title, rows) => {
    if (rows.length) B.push({ title, rows, rowH: 6.8,
      render: (doc, y, rs) => factList(doc, y + 3, rs) })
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
  B.push({ title: 'Umumiy ko‘rsatkichlar', atomic: true, height: 20,
    render: (doc, y) => statTiles(doc, y, tiles) })

  // 2. Avlodlar bo'yicha
  bars('Avlodlar bo‘yicha', genStats.map(g => ({
    label: g.name, value: g.total, right: `${g.total} kishi`,
    parts: [{ value: g.male, color: C.male }, { value: g.female, color: C.female }]
      .filter(x => x.value > 0),
  })))

  // 3. O'n yilliklar bo'yicha tug'ilish
  const decades = report.decades || []
  if (decades.some(d => d.total > 0)) {
    const cols = decades.map(d => ({ label: String(d.name), value: d.total,
      parts: [{ value: d.male, color: C.male }, { value: d.female, color: C.female }] }))
    B.push({ title: 'O‘n yilliklar bo‘yicha tug‘ilish', atomic: true, height: 33,
      render: (doc, y) => miniColumns(doc, y + 4, cols) })
  }

  // 4. Yosh piramidasi (hayotdagilar)
  const pyr = (report.pyramid || [])
    .map(r => ({ group: r.group, male: Math.abs(r.male || 0), female: r.female || 0 }))
    .filter(r => r.male || r.female)
  if (pyr.length) {
    B.push({ title: 'Yosh piramidasi (hayotdagilar)', rows: pyr, rowH: 7.2,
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
    B.push({ title: 'Oylar bo‘yicha tug‘ilish', atomic: true, height: 33,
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
function layoutStats(blocks, start) {
  const HEAD = 7      // sarlavha balandligi
  const AFTER = 5     // blokdan keyingi bo'shliq
  const pages = [[]]
  let y = start + STAT_HEAD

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

/**
 * @param start  bo'lim nomining joyi. STAT_START dan katta bo'lsa, bo'lim
 *               oldingi sahifaning bo'sh qolgan qismidan boshlanadi.
 */
function statPages(doc, blocks, firstPageNo, start) {
  const pages = layoutStats(blocks, start)
  pages.forEach((page, i) => {
    const shared = i === 0 && start > STAT_START
    if (!shared) {
      newPage(doc)
      pageDecor(doc)
    }
    if (i === 0) {
      doc.setFont('times', 'bold')
      doc.setFontSize(22)
      ink(doc, C.indigo)
      t(doc, 'Raqamlarda shajara', W / 2, start + 3, { align: 'center' })
      divider(doc, W / 2, start + 9, 36)
    } else {
      runningHead(doc, 'Raqamlarda shajara (davomi)')
    }
    page.forEach(b => {
      blockTitle(doc, b.title, b.y)
      b.render(doc, b.y + 4.5, b.rows)
    })
    if (!shared) pageNumber(doc, firstPageNo + i)
  })
}

// ══════════════════════════════════════════════════════════════════
//  XONADONLAR
// ══════════════════════════════════════════════════════════════════
//
// Ilgari har bir odam alohida katta varaqcha olardi, har bir avlod esa
// yangi sahifadan boshlanardi — 39 kishilik kitobning yarmi bo'sh edi.
// Endi kitob oila tuzilishiga ergashadi:
//   avlod → bir ota-onaning farzandlari → xonadon (er-xotin yonma-yon,
//   ostida farzandlari). Farzand va ota-ona ismi yonida ular yozilgan
//   sahifa raqami turadi, bosilsa o'sha sahifa ochiladi.

const GUTTER = 5              // ikki kartochka orasi
const HALF_W = (CONTENT_W - GUTTER) / 2
const PHOTO_W = 21, PHOTO_H = 26.5
const MONO_W = 15, MONO_H = 17    // surat yo'q bo'lsa — kichik monogramma
const CARD_PAD = 3.6
const NAME_SIZE = 12, NAME_LINE = 4.9
const FIELD_SIZE = 9.4, FIELD_LINE = 4.1
const KID_ROW = 4.5           // Farzandlar ro'yxatidagi bitta qator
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
    const size = cols >= 3 ? 9 : cols === 2 ? 9.6 : 10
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
 * Avlodni xonadonlarga ajratadi.
 *
 * Er-xotin bitta xonadon bo'ladi. Xonadonlar ota-onasi bo'yicha
 * guruhlanadi, shunda aka-uka va opa-singillar yonma-yon turadi.
 *
 * @returns [{ father, mother, units: [[shaxs, ...juftlari]] }]
 */
export function buildHouseholds(people, byId) {
  const here = new Map(people.map(p => [p.id, p]))
  const parents = p => [byId.get(p.father_id) || null, byId.get(p.mother_id) || null]
  const rooted = p => parents(p).some(Boolean)
  const used = new Set()
  const groups = new Map()

  const mates = p => [...new Set((p.families || []).map(f => f.partner_id))]
    .map(id => here.get(id)).filter(m => m && m.id !== p.id && !used.has(m.id))

  people.forEach(p => {
    if (used.has(p.id)) return
    // Kelin yoki kuyov juftining ota-onasi ostida turadi
    const head = rooted(p) ? p : (mates(p).find(rooted) || p)
    used.add(head.id)
    const unit = [head, ...mates(head)]
    unit.forEach(m => used.add(m.id))
    const [father, mother] = parents(head)
    const key = `${father?.id || 0}-${mother?.id || 0}`
    if (!groups.has(key)) groups.set(key, { father, mother, units: [] })
    groups.get(key).units.push(unit)
  })
  return [...groups.values()]
}

/** Matnni so'z chegarasida bo'ladi; shrift oldindan tanlangan bo'lishi kerak. */
const wrap = (doc, v, w) => doc.splitTextToSize(uz(v), w)

/** Bitta shaxs kartochkasining rejasi (chizishdan oldin o'lchanadi). */
function planCard(doc, p, ctx, { group, unit, w = HALF_W, tag, extra = [] }) {
  const photo = ctx.photos.has(p.id)
  const [pw, ph] = photo ? [PHOTO_W, PHOTO_H] : [MONO_W, MONO_H]
  const tx = CARD_PAD + 1.4 + pw + 4
  const tw = w - tx - CARD_PAD

  doc.setFont('times', 'bold')
  doc.setFontSize(NAME_SIZE)
  const nameLines = doc.splitTextToSize(uz(p.full_name || '—'), tw)

  const dead = isDead(p)
  const age = ageOf(p)
  const tags = [p.gender === 'male' ? 'Erkak' : 'Ayol']
  if (tag) tags.unshift(tag)
  if (p.child_number && (p.father_id || p.mother_id)) tags.push(`${p.child_number}-farzand`)
  if (dead) tags.push('vafot etgan')

  // Ota-onasi guruh sarlavhasida yozilgan — kartochkada takrorlanmaydi.
  // Boshqa xonadondan kelgan bo'lsa, uning ota-onasi shu yerda chiqadi.
  const father = ctx.byId.get(p.father_id), mother = ctx.byId.get(p.mother_id)
  const inHeader = p === unit[0] && group.father === (father || null) && group.mother === (mother || null)
  const near = new Set(unit.map(m => m.id))
  const spouses = (p.families || []).filter(f => !near.has(f.partner_id)).map(f => f.partner_name).filter(Boolean)
  // Faqat ma'lumoti bor maydonlar chiqadi — kitobda bo'sh "-" turmasin
  const rows = [
    ['Tug‘ilgan', p.birth_date &&
      longDate(p.birth_date) + (age != null && !dead ? ` (${age} yosh)` : '')],
    ['Vafoti', p.death_date &&
      longDate(p.death_date)],
    ['Umri', p.death_date && age != null && `${age} yil`],
    ['Joyi', p.birth_place],
    ['Otasi', !inHeader && father?.full_name],
    ['Onasi', !inHeader && mother?.full_name],
    ['Jufti', spouses.join(', ')],
    ['Telefon', p.phone],
    ...extra,
  ].filter(([, v]) => v)
  // Nomlar bitta ustunda, qiymatlar ikkinchisida: uzun qiymat keyingi
  // qatorga o'tsa ham nomlarga aralashmaydi
  doc.setFont('times', 'italic')
  doc.setFontSize(FIELD_SIZE)
  const indent = Math.max(0, ...rows.map(([name]) => doc.getTextWidth(uz(`${name}:`)))) + 1.8
  doc.setFont('times', 'normal')
  rows.forEach((r, i) => { rows[i] = { name: r[0], lines: wrap(doc, r[1], tw - indent) } })

  // Hayot yo'li shaxsiy ma'lumotlardan ajratib, yillari ustunda yoziladi
  const life = lifeRows(ctx.eventsOf.get(p.id))
  doc.setFont('times', 'bold')
  const yearW = Math.max(0, ...life.map(e => doc.getTextWidth(e.years))) + 2.4
  doc.setFont('times', 'normal')
  life.forEach(e => { e.lines = wrap(doc, e.text, tw - yearW) })

  const nameTop = CARD_PAD + 3.4
  const tagY = nameTop + (nameLines.length - 1) * NAME_LINE + 4.3
  const rowsY = tagY + 5
  const count = rows.reduce((n, r) => n + r.lines.length, 0)
  let textH = count ? rowsY + (count - 1) * FIELD_LINE + 1.4 : tagY + 1.4
  const lifeY = textH + 5
  if (life.length) {
    const n = life.reduce((sum, e) => sum + e.lines.length, 0)
    textH = lifeY + n * FIELD_LINE + 1.4
  }
  return { p, w, pw, ph, tx, tw, nameLines, tags, rows, indent, life, lifeY, yearW, nameTop, tagY, rowsY,
    h: Math.max(CARD_PAD * 2 + ph, textH + CARD_PAD - 0.6) }
}

function drawCard(doc, c, x, y, ctx) {
  const { p } = c
  const male = p.gender === 'male'
  const accent = male ? C.male : C.female
  const px = x + CARD_PAD + 1.4, py = y + CARD_PAD

  drawPhoto(doc, p, px, py, c.pw, c.ph, ctx)
  // Nechanchi farzand ekani — daraxtdagidek, burchakda
  childBadge(doc, p.child_number, x + 1.4, y + 1.4, 2.5)

  const tx = x + c.tx
  doc.setFont('times', 'bold')
  doc.setFontSize(NAME_SIZE)
  ink(doc, C.ink)
  c.nameLines.forEach((ln, i) => doc.text(ln, tx, y + c.nameTop + i * NAME_LINE))

  doc.setFont('times', 'italic')
  doc.setFontSize(9)
  ink(doc, accent)
  t(doc, c.tags.join('  ·  '), tx, y + c.tagY)

  let ry = y + c.rowsY
  doc.setFontSize(FIELD_SIZE)
  c.rows.forEach(r => {
    doc.setFont('times', 'italic')
    ink(doc, C.muted)
    t(doc, `${r.name}:`, tx, ry)
    doc.setFont('times', 'normal')
    ink(doc, C.ink)
    r.lines.forEach(ln => { doc.text(ln, tx + c.indent, ry); ry += FIELD_LINE })
  })

  if (!c.life.length) return
  ry = y + c.lifeY
  doc.setFont('times', 'bold')
  doc.setFontSize(7.5)
  ink(doc, C.gold)
  t(doc, 'HAYOT YO‘LI', tx, ry)
  const hw = doc.getTextWidth(uz('HAYOT YO‘LI')) + 2
  draw(doc, C.goldPale)
  doc.setLineWidth(0.2)
  doc.line(tx + hw, ry - 0.9, tx + c.tw, ry - 0.9)
  doc.setFontSize(FIELD_SIZE)
  c.life.forEach(e => {
    ry += FIELD_LINE
    doc.setFont('times', 'bold')
    ink(doc, C.indigo)
    doc.text(e.years, tx, ry)
    doc.setFont('times', 'normal')
    ink(doc, C.ink)
    e.lines.forEach((ln, i) => { if (i) ry += FIELD_LINE; doc.text(ln, tx + c.yearW, ry) })
  })
}

function drawPhoto(doc, p, px, py, pw, ph, ctx) {
  const male = p.gender === 'male'
  const img = ctx.photos.get(p.id)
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
    doc.setFontSize(14)
    ink(doc, male ? C.male : C.female)
    t(doc, initials || '?', px + pw / 2, py + ph / 2 + 1.7, { align: 'center' })
  }
  draw(doc, C.gold)
  doc.setLineWidth(0.35)
  doc.rect(px - 0.7, py - 0.7, pw + 1.4, ph + 1.4, 'S')
}

/** Farzandlar ro'yxati rejasi. Sahifa raqami uchun joy oldindan qoldiriladi. */
function planKids(doc, kids, w) {
  if (!kids.length) return null
  const layout = kidLayout(doc, kids.map(k => `${k.full_name} (000)`), w - CARD_PAD * 2)
  return { kids, w, ...layout, h: 6.4 + layout.rows * KID_ROW + 1.8 }
}

function drawKids(doc, plan, x, y, ctx) {
  const { kids, cols, rows, size, w } = plan
  const x0 = x + CARD_PAD
  doc.setFont('times', 'bold')
  doc.setFontSize(8)
  ink(doc, C.gold)
  t(doc, `FARZANDLARI  ·  ${kids.length} NAFAR`, x0, y + 4)

  const cw = (w - CARD_PAD * 2) / cols
  const sigadi = Math.min(kids.length, rows * cols)
  const qoldi = kids.length - sigadi
  for (let i = 0; i < sigadi; i += 1) {
    const cx = x0 + Math.floor(i / rows) * cw
    const cy = y + 6.4 + 2.6 + (i % rows) * KID_ROW

    doc.setFont('times', 'normal')
    doc.setFontSize(size)
    // Hammasi sig'masa, oxirgi katak qolganini aytadi
    if (qoldi > 0 && i === sigadi - 1) {
      doc.setFont('times', 'italic')
      ink(doc, C.muted)
      t(doc, `va yana ${qoldi + 1} nafar`, cx, cy)
      break
    }

    const kid = kids[i]
    fill(doc, kid.gender === 'male' ? C.male : C.female)
    doc.circle(cx + 0.9, cy - 1.1, 0.7, 'F')
    ink(doc, C.ink)
    const page = ctx.pageOf.get(kid.id)
    const ref = page ? ` (${page})` : ''
    // Bitta ustunda ham sig'maydigan ism — kesilgani ko'rinib tursin
    const room = cw - 5 - doc.getTextWidth(ref)
    let nomi = uz(kid.full_name)
    if (doc.getTextWidth(nomi) > room) {
      while (nomi.length > 4 && doc.getTextWidth(nomi + '...') > room) nomi = nomi.slice(0, -1)
      nomi += '...'
    }
    doc.text(nomi, cx + 2.8, cy)
    if (page) {
      const nw = doc.getTextWidth(nomi)
      ink(doc, C.gold)
      doc.text(ref, cx + 2.8 + nw, cy)
      doc.link(cx, cy - 3.4, nw + 2.8 + doc.getTextWidth(ref), KID_ROW, { pageNumber: page })
    }
  }
}

/** Xonadon foni: oq varaq, chap chetida jins rangi. */
function panel(doc, x, y, w, h, p) {
  fill(doc, C.white)
  doc.roundedRect(x, y, w, h, 1.8, 1.8, 'F')
  alpha(doc, 0.6)
  draw(doc, C.line)
  doc.setLineWidth(0.35)
  doc.roundedRect(x, y, w, h, 1.8, 1.8, 'S')
  opaque(doc)
  fill(doc, p.gender === 'male' ? C.male : C.female)
  doc.rect(x, y + 1.8, 1.2, h - 3.6, 'F')
}

/** Er-xotin orasidagi ikki halqa. */
function rings(doc, cx, cy) {
  fill(doc, C.white)
  doc.circle(cx, cy, 3.1, 'F')
  draw(doc, C.gold)
  doc.setLineWidth(0.5)
  doc.circle(cx - 0.85, cy, 1.45, 'S')
  doc.circle(cx + 0.85, cy, 1.45, 'S')
}

/** Oila a'zolarining umumiy farzandlari. */
function kidsOf(unit, ctx) {
  return [...new Set(unit.flatMap(p => ctx.childrenOf.get(p.id) || []))]
    .sort((a, b) => (a.child_number || 99) - (b.child_number || 99))
}

/**
 * Er-xotin xonadoni: kartochkalar yonma-yon, farzandlari ostida.
 * Juftining yozuvi yo'q ota (ona) bo'lsa, farzandlari o'ng yarmida turadi.
 */
function planFamily(doc, unit, kids, group, ctx) {
  const cards = unit.map(p => planCard(doc, p, ctx, { group, unit }))
  if (cards.length === 1) {
    const side = planKids(doc, kids, HALF_W)
    const h = Math.max(cards[0].h, side.h + 1.5)
    return { h, draw: (x, y) => {
      panel(doc, x, y, CONTENT_W, h, unit[0])
      drawCard(doc, cards[0], x, y, ctx)
      drawKids(doc, side, x + HALF_W + GUTTER, y + 1, ctx)
    } }
  }
  const lines = []
  let y0 = 0
  for (let i = 0; i < cards.length; i += 2) {
    const pair = cards.slice(i, i + 2)
    const h = Math.max(...pair.map(c => c.h))
    lines.push({ pair, y: y0, h })
    y0 += h
  }
  const strip = planKids(doc, kids, CONTENT_W)
  const h = y0 + (strip ? strip.h : 0)
  return { h, draw: (x, y) => {
    panel(doc, x, y, CONTENT_W, h, unit[0])
    lines.forEach((ln, li) => ln.pair.forEach((c, i) => {
      drawCard(doc, c, x + i * (HALF_W + GUTTER), y + ln.y, ctx)
      if (li || !i) return
      const mx = x + HALF_W + GUTTER / 2
      draw(doc, C.goldPale)
      doc.setLineWidth(0.3)
      doc.line(mx, y + 3, mx, y + ln.h - 2)
      rings(doc, mx, y + ln.h / 2)
    }))
    if (!strip) return
    draw(doc, C.goldPale)
    doc.setLineWidth(0.3)
    doc.line(x + CARD_PAD, y + y0 + 0.2, x + CONTENT_W - CARD_PAD, y + y0 + 0.2)
    drawKids(doc, strip, x, y + y0 + 0.6, ctx)
  } }
}

/** Oila qurmagan ikki kishi bitta qatorda; yolg'iz qolgani butun kenglikda. */
function planSingles(doc, pair, group, ctx, more = () => ({})) {
  const w = pair.length > 1 ? HALF_W : CONTENT_W
  const cards = pair.map(p => planCard(doc, p, ctx, { group, unit: [p], w, ...more(p) }))
  const h = Math.max(...cards.map(c => c.h))
  return { h, draw: (x, y) => cards.forEach((c, i) => {
    const cx = x + i * (HALF_W + GUTTER)
    panel(doc, cx, y, w, h, c.p)
    drawCard(doc, c, cx, y, ctx)
  }) }
}

/** Aka-uka va opa-singillar guruhining sarlavhasi. */
function planGroup(group, gen, ctx) {
  const people = group.units.map(u => u[0])
  const names = [group.father, group.mother].filter(Boolean)
  return { h: 6.6, draw: (doc, x, y) => {
    fill(doc, C.gold)
    doc.lines([[1.3, -1.3], [1.3, 1.3], [-1.3, 1.3], [-1.3, -1.3]], x, y + 3.2, [1, 1], 'F')
    let cx = x + 4.4
    const put = (text, style, color, page) => {
      doc.setFont('times', style)
      ink(doc, color)
      const s = uz(text)
      const w = doc.getTextWidth(s)
      doc.text(s, cx, y + 4.4)
      if (page) doc.link(cx, y, w, 6, { pageNumber: page })
      cx += w
    }
    doc.setFontSize(11)
    if (!names.length) {
      put(gen === 1 ? 'Shajara boshi' : 'Ota-onasi bazaga kiritilmagan', 'bolditalic', C.indigo)
      return
    }
    // Juda uzun ism-sharifda sarlavha qatordan chiqib ketmasin
    doc.setFont('times', 'bolditalic')
    const full = `${names.map(p => `${p.full_name} (000)`).join(' va ')} farzandlari · 00 nafar`
    const need = doc.getTextWidth(uz(full))
    if (need > CONTENT_W - 5) doc.setFontSize(11 * (CONTENT_W - 5) / need)
    names.forEach((p, i) => {
      if (i) put(' va ', 'italic', C.inkSoft)
      const page = ctx.pageOf.get(p.id)
      put(p.full_name, 'bolditalic', C.indigo, page)
      if (page) put(` (${page})`, 'normal', C.gold, page)
    })
    put(people.length === 1 ? ' farzandi' : ` farzandlari · ${people.length} nafar`, 'italic', C.inkSoft)
  } }
}

/**
 * Ketma-ket avlodlarda bittadan odam bo'lsa — ajdodlar zanjiri.
 * Har biriga alohida bo'lim ochilmaydi: hammasi bitta sarlavha ostida,
 * chapdan o'ngga, otadan o'g'ilga qarab o'qiladi.
 */
function planChain(doc, chain, ctx) {
  const people = chain.map(gs => gs._persons[0])
  const male = people.filter(p => p.gender === 'male').length
  const from = chain[0].gen, to = chain[chain.length - 1].gen
  const head = { gen: from, badge: `${from}-${to}`, name: `${from}–${to}-avlodlar`,
    about: 'ajdodlar silsilasi', total: people.length, male, female: people.length - male }
  const items = [{ ids: [], gap: 7, keep: true, sections: chain, plan: { h: 15 },
    draw: (x, y) => generationBanner(doc, head, x, y) }]
  const more = p => ({
    tag: `${chain[people.indexOf(p)].gen}-avlod`,
    extra: [['Farzandi', (ctx.childrenOf.get(p.id) || []).map(k => k.full_name).join(', ')]],
  })
  for (let i = 0; i < people.length; i += 2) {
    const pair = people.slice(i, i + 2)
    const plan = planSingles(doc, pair, {}, ctx, more)
    items.push({ ids: pair.map(p => p.id), gap: 3, plan, draw: (x, y) => {
      plan.draw(x, y)
      if (pair.length < 2) return
      fill(doc, C.gold)
      const ax = x + HALF_W + 1.4, ay = y + plan.h / 2
      doc.triangle(ax, ay - 1.7, ax, ay + 1.7, ax + 2.4, ay, 'F')
    } })
  }
  return items
}

/** Barcha avlodlar bloklari: uzun yakka zanjirlar ixchamlashtiriladi. */
function planBook(doc, sections, ctx) {
  const items = []
  for (let i = 0; i < sections.length;) {
    let j = i
    while (j < sections.length && sections[j]._persons.length === 1) j++
    if (j - i >= 3) {
      items.push(...planChain(doc, sections.slice(i, j), ctx))
      i = j
    } else {
      items.push(...planGeneration(doc, sections[i], ctx))
      i++
    }
  }
  return items
}

/** Avlodning barcha bloklari: guruh sarlavhasi va xonadonlar ketma-ketligi. */
function planGeneration(doc, gs, ctx) {
  const items = [{ ids: [], gap: 7, keep: true, sections: [gs], plan: { h: 15 },
    draw: (x, y) => generationBanner(doc, gs, x, y) }]
  buildHouseholds(gs._persons || [], ctx.byId).forEach(group => {
    const head = planGroup(group, gs.gen, ctx)
    items.push({ ids: [], gap: 3, keep: true, plan: head, draw: (x, y) => head.draw(doc, x, y) })
    let first = true
    const push = (ids, plan) => {
      items.push({ ids, gap: first ? 0.6 : 3, plan, draw: plan.draw })
      first = false
    }
    let single = null
    const flush = () => {
      if (single) push([single.id], planSingles(doc, [single], group, ctx))
      single = null
    }
    group.units.forEach(unit => {
      const kids = kidsOf(unit, ctx)
      if (unit.length === 1 && !kids.length) {
        if (!single) { single = unit[0]; return }
        push([single.id, unit[0].id], planSingles(doc, [single, unit[0]], group, ctx))
        single = null
        return
      }
      // Tartib buzilmasin: kutib turgan aka-uka avval chiqadi
      flush()
      push(unit.map(p => p.id), planFamily(doc, unit, kids, group, ctx))
    })
    flush()
  })
  return items
}

const PAGE_TOP    = 33     // Sahifa tepasidagi sarlavha ostidan
const PAGE_BOTTOM = 272

/**
 * Bloklarni sahifalarga joylaydi.
 *
 * Avlodlar uzluksiz davom etadi: yangi avlod sahifaning bo'sh qolgan
 * joyidan boshlanadi. `keep` belgili blok (sarlavha) o'zidan keyingisi
 * bilan bir sahifada qoladi — sahifa tagida yolg'iz osilib turmaydi.
 *
 * Mundarija ham, chizish ham shu bitta natijadan foydalanadi, aks holda
 * sahifa raqamlari haqiqatdan ajralib qolardi.
 */
export function packPages(items) {
  const pages = []
  let cur = []
  let y = PAGE_TOP
  for (let i = 0; i < items.length;) {
    // Ajralmas guruh: sarlavhalar va ulardan keyingi birinchi blok
    let j = i
    while (items[j].keep && j < items.length - 1) j++
    const group = items.slice(i, j + 1)
    const need = group.reduce((n, it, k) => n + it.plan.h + (k || cur.length ? it.gap || 0 : 0), 0)
    if (cur.length && y + need > PAGE_BOTTOM) {
      pages.push(cur)
      cur = []
      y = PAGE_TOP
    }
    group.forEach(it => {
      if (cur.length) y += it.gap || 0
      cur.push({ ...it, y })
      y += it.plan.h
    })
    i = j + 1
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
 * @param events    { [personId]: [{type, type_display, date, note}] } — ixtiyoriy
 * @param report    statistika bo'limi uchun raqamlar (ixtiyoriy)
 * @param photos    Map(id → { dataUrl, w, h }) — berilsa tarmoqdan yuklanmaydi (bot)
 * @param onProgress(bosqich, qilingan, jami)
 * @returns { doc, fileName }
 */
export async function buildFamilyPDF({
  persons = [], genStats = [], stats = {}, title, events = {},
  report = {}, photos: ready, onProgress,
} = {}) {
  const bookTitle = title || 'Oila shajarasi'
  const today = shortDate(new Date().toISOString().slice(0, 10))
  const year = new Date().getFullYear()

  // Rasmlarni oldindan yuklaymiz
  onProgress?.('photos', 0, persons.filter(p => p.photo_url).length)
  const photos = ready || await loadAllPhotos(persons, (d, total) =>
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

  // Sahifa raqamlari joylashuv hisoblangach to'ldiriladi. Kartochka o'lchami
  // ularga bog'liq emas, shuning uchun qayta hisoblash shart bo'lmaydi.
  const pageOf = new Map()
  const ctx = { photos, byId, childrenOf, eventsOf, pageOf }

  // Matn o'lchovi shrift metrikasiga bog'liq, shuning uchun hujjat
  // sahifalashdan oldin yaratiladi.
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  doc.setProperties({ title: uz(`${bookTitle} — shajara kitobi`) })

  // ── Sahifalarni oldindan hisoblaymiz ──
  const sections = genStats.filter(gs => gs._persons?.length)
  const pages = packPages(planBook(doc, sections, ctx))

  // Juda katta oilada bir sahifalik shajara o'qib bo'lmas darajada
  // mayda chiqadi — unda bu sahifa qo'yilmaydi (alohida A3 varaq bor).
  const tree = persons.length ? planSheet(doc, persons, TREE_AREAS, 1.3) : null
  const hasTree = !!tree && tree.s >= 0.5
  const photoTree = planPhotoTree(persons)

  const fullStats = {
    total: stats.total ?? persons.length,
    male: stats.male ?? 0, female: stats.female ?? 0,
    alive: stats.alive ?? 0, deceased: stats.deceased ?? 0,
  }
  const statBlocks = buildStatBlocks(report, fullStats, genStats)

  // Statistika oxirgi avlod sahifasining bo'sh qolgan joyidan boshlanadi
  const tail = pages[pages.length - 1]?.at(-1)
  const tailY = tail ? tail.y + tail.plan.h + 12 : Infinity
  const statStart = STAT_BOTTOM - tailY >= STAT_MIN_ROOM ? tailY : STAT_START
  const statPageCount = statBlocks.length ? layoutStats(statBlocks, statStart).length : 0

  const treeRow = { kind: 'section', title: 'Shajara bir qarashda' }
  const photoRow = { kind: 'section', title: 'Suratli shajara' }
  const statRow = { kind: 'section', title: 'Raqamlarda shajara' }
  const endRow = { kind: 'plain', title: 'Yakun' }
  const tocRows = []
  if (hasTree) tocRows.push(treeRow)
  if (photoTree) tocRows.push(photoRow)
  const personRows = []
  sections.forEach(gs => {
    tocRows.push({ kind: 'section', title: gs.name, note: `${gs._persons.length} nafar`, gs })
    gs._persons.forEach(p => {
      const row = { kind: 'person', title: p.full_name, id: p.id }
      personRows.push(row)
      tocRows.push(row)
    })
  })
  if (statPageCount) tocRows.push(statRow)
  tocRows.push(endRow)

  // Muqova(1) + So'z boshi(2) + mundarija(3) + daraxtlar + avlodlar
  const treePage = 4
  const photoPage = treePage + (hasTree ? 1 : 0)
  const firstPeoplePage = photoPage + (photoTree ? 1 : 0)
  const firstStatPage = firstPeoplePage + pages.length - (statStart > STAT_START ? 1 : 0)

  // Endi haqiqiy raqamlarni qo'yamiz
  const sectionPage = new Map()
  pages.forEach((pg, i) => pg.forEach(it => {
    it.sections?.forEach(gs => sectionPage.set(gs, firstPeoplePage + i))
    it.ids.forEach(id => pageOf.set(id, firstPeoplePage + i))
  }))
  treeRow.page = treePage
  photoRow.page = photoPage
  statRow.page = firstStatPage
  endRow.page = Math.max(firstStatPage + statPageCount, firstPeoplePage + pages.length)
  tocRows.forEach(r => { if (r.gs) r.page = sectionPage.get(r.gs) })
  personRows.forEach(r => { r.page = pageOf.get(r.id) })

  // ── Chizish ──

  coverPage(doc, {
    title: bookTitle, subtitle: 'SHAJARA KITOBI',
    stats: fullStats, genCount: sections.length, year,
  })

  newPage(doc)
  forewordPage(doc, { title: bookTitle, today, stats: fullStats, genCount: sections.length })
  pageNumber(doc, 2)

  newPage(doc)
  pageDecor(doc)
  contentsPage(doc, tocRows, 3)

  if (hasTree) overviewPage(doc, tree, treePage)
  if (photoTree) photoTreePage(doc, photoTree, photos, photoPage)

  let drawn = 0
  const totalPeople = personRows.length
  let current = null
  pages.forEach((pg, i) => {
    newPage(doc)
    pageDecor(doc)
    // Sahifa tepasida shu yerda qaysi avlodlar borligi yoziladi
    const here = []
    if (!pg[0].sections && current) here.push(current)
    pg.forEach(it => { if (it.sections) { here.push(...it.sections); current = here[here.length - 1] } })
    runningHead(doc, here.length > 1
      ? `${here[0].gen}–${here[here.length - 1].gen}-avlodlar` : here[0].name)
    pg.forEach(it => {
      it.draw(MARGIN, it.y)
      if (!it.ids.length) return
      drawn += it.ids.length
      onProgress?.('draw', drawn, totalPeople)
    })
    pageNumber(doc, firstPeoplePage + i)
  })

  if (statPageCount) statPages(doc, statBlocks, firstStatPage, statStart)

  newPage(doc)
  closingPage(doc, { title: bookTitle, today })
  pageNumber(doc, endRow.page, 'dark')

  // PDF dasturining yon panelidagi mundarija
  tocRows.filter(r => r.kind !== 'person').forEach(r =>
    doc.outline.add(null, uz(r.title), { pageNumber: r.page }))

  return { doc, fileName: `${safeName(bookTitle) || 'shajara'}-kitobi-${new Date().toISOString().slice(0, 10)}.pdf` }
}

/** Kitobni tuzadi va yuklab beradi. */
export async function exportFamilyPDF(opts) {
  const { doc, fileName } = await buildFamilyPDF(opts)
  doc.save(fileName)
}
