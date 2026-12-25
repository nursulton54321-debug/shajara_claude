/**
 * PDF hujjatlari uchun umumiy asos: ranglar, matn va sana yordamchilari.
 *
 * Shajara kitobi (exportPDF.js) ham, bir varaqli shajara (treeSheetPDF.js)
 * ham shu yerdan foydalanadi.
 */
import { calcAge, isDead } from './familyStats'

export const C = {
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

export const fill = (d, c) => d.setFillColor(c[0], c[1], c[2])
export const ink  = (d, c) => d.setTextColor(c[0], c[1], c[2])
export const draw = (d, c) => d.setDrawColor(c[0], c[1], c[2])

/** Shaffoflik — xira naqshlar uchun. */
export function alpha(doc, a) {
  doc.setGState(new doc.GState({ opacity: a }))
}
export function opaque(doc) {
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
    .replace(/\u00A0/g, ' ')
    // Qolgan lotin bo'lmagan belgilar (emoji va h.k.) olib tashlanadi
    .replace(/[^\x20-\x7E\u00A0-\u024F]/g, '')
}

export const t = (doc, text, x, y, opts) => doc.text(uz(text), x, y, opts)

// ── Sana va yosh ──────────────────────────────────────────────────
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']

export function longDate(iso) {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d)) return ''
  return `${d.getDate()}-${MONTHS[d.getMonth()]}, ${d.getFullYear()}`
}

export function shortDate(iso) {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d)) return ''
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}

/**
 * Yosh: tirik bo'lsa bugungi, vafot etgan bo'lsa vafotidagi.
 * Vafot etgan, lekin sanasi noma'lum bo'lsa — null: bugungi kungacha
 * hisoblansa kitobda umri aslidan uzun yozilib qoladi.
 */
export function ageOf(p) {
  if (!p.birth_date || (isDead(p) && !p.death_date)) return null
  return calcAge(p.birth_date, p.death_date)
}

/** Fayl nomi uchun xavfsiz matn. */
export const safeName = s => uz(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')
