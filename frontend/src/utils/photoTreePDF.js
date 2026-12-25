/**
 * Kitobdagi suratli daraxt — saytdagi "Shajara daraxti" ko'rinishida:
 * to'q fon, har avlod o'z qatorida, kartada surat va farzand raqami.
 */
import { computeGenerations, isDead } from './familyStats'
import { fill, ink, draw, alpha, opaque, uz, t, shortDate, ageOf } from './pdfBase'
import { layoutRows } from './rowsLayout'
import { buildUnits, childBadge } from './treeSheetPDF'

const CARD_W = 41, CARD_H = 16.5, PLUS = 3.4
const PHOTO_X = 3, PHOTO_W = 11, PHOTO_H = 12.5
const TEXT_X = 16
const LABEL = 16
const NAME = 8.6              // 1 masshtabda, pt

const N = {
  top:    [30, 27, 75],
  bottom: [17, 17, 38],
  card:   [21, 27, 54],
  text:   [241, 245, 255],
  soft:   [165, 175, 205],
  male:   [129, 140, 248],
  female: [244, 114, 182],
  pill:   [99, 82, 221],
}
const tone = p => (p.gender === 'male' ? N.male : N.female)

/** Sahifa: A4 yotiq, yozuv mayda chiqsa A3. Undan ham mayda bo'lsa — null. */
const PAGES = [['a4', 297, 210, 5.2], ['a3', 420, 297, 4.2]]

export function planPhotoTree(persons) {
  if (!persons.length) return null
  const roots = buildUnits(persons)
  const genMap = computeGenerations(persons)
  for (const [format, W, H, least] of PAGES) {
    const k = W / 297
    const area = { x: 9 * k, y: 24 * k, w: W - 18 * k, h: H - 44 * k }
    const fit = (hs, vg) => {
      const o = layoutRows(roots, genMap, { bw: CARD_W, boxH: () => CARD_H, plus: PLUS, hs, vg }, area.w / area.h)
      return { o, s: Math.min(area.w / (o.w + LABEL), area.h / o.h, 1.25 * k) }
    }
    let best = fit(3, 7)
    if (best.s * NAME < least) continue
    const floor = best.s * 0.985
    for (const vg of [9, 12, 16, 20]) {
      const b = fit(3, vg)
      if (b.s >= floor) best = b
    }
    return { ...best, format, W, H, k, area }
  }
  return null
}

export function drawPhotoTree(doc, plan, { title, photos }) {
  const { o, s, W, H, k, area } = plan
  // Fon: yuqoridan pastga to'qlashadi
  const steps = 48
  for (let i = 0; i < steps; i++) {
    fill(doc, N.top.map((v, c) => Math.round(v + (N.bottom[c] - v) * i / (steps - 1))))
    doc.rect(0, H * i / steps, W, H / steps + 0.3, 'F')
  }
  doc.setFont('times', 'bold')
  doc.setFontSize(20 * k)
  ink(doc, N.text)
  t(doc, title, W / 2, 15 * k, { align: 'center' })

  const x0 = area.x + (area.w - (o.w + LABEL) * s) / 2
  const y0 = area.y + (area.h - o.h * s) * 0.4
  const X = x => x0 + (x + LABEL) * s, Y = y => y0 + y * s

  // ── Chiziqlar: har farzandga o'z rangida ──
  doc.setLineWidth(0.38 * s)
  o.links.forEach(({ from, row, busY, to }) => {
    const x = from[0], y = from[1] ?? o.rows[row].y + CARD_H / 2
    const middle = to.reduce((a, b) => a + b.x, 0) / to.length
    draw(doc, N.male)
    doc.line(X(x), Y(y), X(x), Y(busY))
    // Uzoqdagi farzanddan boshlab: ustma-ust tushgan joyda yaqini ko'rinadi
    ;[...to].sort((a, b) => Math.abs(b.x - middle) - Math.abs(a.x - middle)).forEach(c => {
      draw(doc, tone(c.p))
      fill(doc, tone(c.p))
      doc.line(X(x), Y(busY), X(c.x), Y(busY))
      doc.line(X(c.x), Y(busY), X(c.x), Y(c.y))
      doc.triangle(X(c.x), Y(c.y), X(c.x - 0.8), Y(c.y - 1.7), X(c.x + 0.8), Y(c.y - 1.7), 'F')
    })
  })

  // ── Avlod yozuvlari ──
  o.rows.forEach(r => {
    const cy = Y(r.y + CARD_H / 2)
    fill(doc, N.pill)
    doc.roundedRect(x0, cy - 2.3 * s, 12.5 * s, 4.6 * s, 2.3 * s, 2.3 * s, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.4 * s)
    ink(doc, N.text)
    t(doc, `${r.gen}-avlod`, x0 + 6.25 * s, cy + 0.8 * s, { align: 'center' })
  })

  o.boxes.forEach(b => card(doc, b, X(b.x), Y(b.y), s, photos))
  o.couples.forEach(c => heart(doc, X(c.x), Y(o.rows[c.row].y + CARD_H / 2), s))
}

/** Er-xotin orasidagi yurakcha. */
function heart(doc, x, y, s) {
  fill(doc, [251, 113, 133])
  const r = 0.75 * s
  doc.circle(x - r * 0.85, y - r * 0.4, r, 'F')
  doc.circle(x + r * 0.85, y - r * 0.4, r, 'F')
  doc.triangle(x - r * 1.72, y + r * 0.08, x + r * 1.72, y + r * 0.08, x, y + r * 2.1, 'F')
}

function card(doc, b, x, y, s, photos) {
  const { p } = b
  const c = tone(p)
  const w = CARD_W * s, h = CARD_H * s
  fill(doc, N.card)
  draw(doc, c)
  doc.setLineWidth(0.22 * s)
  // Boshqa joydagi kartasiga ishora — uzuq chiziqli
  const ref = b.unit.ref || b.unit.guests?.has(p.id)
  if (ref) doc.setLineDashPattern([0.9 * s, 0.7 * s], 0)
  doc.roundedRect(x, y, w, h, 1.6 * s, 1.6 * s, 'FD')
  if (ref) doc.setLineDashPattern([], 0)
  fill(doc, c)
  doc.rect(x, y + 1.5 * s, 0.9 * s, h - 3 * s, 'F')

  const px = x + PHOTO_X * s, py = y + (CARD_H - PHOTO_H) / 2 * s
  portrait(doc, p, px, py, PHOTO_W * s, PHOTO_H * s, photos.get(p.id), c)
  doc.setLineWidth(0.3 * s)
  draw(doc, c)
  doc.roundedRect(px, py, PHOTO_W * s, PHOTO_H * s, 0.8 * s, 0.8 * s, 'S')

  const tx = x + TEXT_X * s
  const line = (text, pt, style, color, dy) => {
    if (!text) return
    let size = pt * s
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    const room = (CARD_W - TEXT_X - 1.2) * s
    const tw = doc.getTextWidth(uz(text))
    if (tw > room) doc.setFontSize(size *= room / tw)
    ink(doc, color)
    t(doc, text, tx, y + dy * s)
  }
  const [last, first] = names(p)
  const age = ageOf(p)
  const born = shortDate(p.birth_date), died = shortDate(p.death_date)
  line(last.toUpperCase(), 5.4, 'bold', c, 4)
  line(first, NAME, 'bold', N.text, 7.6)
  line(ref ? 'boshqa joyda ham bor' : isDead(p) ? (age != null ? `${age} yil yashagan` : 'vafot etgan')
    : age != null ? `${age} yosh` : '', 6, 'normal', N.soft, 11)
  line(born && died ? `${born} - ${died}` : born || (died && `vafoti ${died}`), 5.4, 'normal', N.soft, 14)
  if (!ref) childBadge(doc, p.child_number, x + 0.6 * s, y + 0.6 * s, 1.9 * s)
}

function names(p) {
  if (p.first_name) return [p.last_name || '', p.first_name]
  const q = (p.full_name || '?').trim().split(/\s+/)
  return q.length < 2 ? ['', q[0]] : [q[0], q[1]]
}

function portrait(doc, p, x, y, w, h, img, color) {
  doc.saveGraphicsState()
  doc.roundedRect(x, y, w, h, w * 0.07, w * 0.07, null)
  doc.clip()
  doc.discardPath()
  if (img) {
    const k = Math.max(w / img.w, h / img.h)
    const dw = img.w * k, dh = img.h * k
    // Kitob kartasidagi surat bilan bitta fayl: hajm oshmaydi
    doc.addImage(img.dataUrl, x - (dw - w) / 2, y - (dh - h) * 0.3, dw, dh, `ph${p.id}`, 'MEDIUM')
  } else {
    // Surat yo'q — odam shakli
    fill(doc, [37, 44, 82])
    doc.rect(x, y, w, h, 'F')
    alpha(doc, 0.75)
    fill(doc, color)
    doc.circle(x + w / 2, y + h * 0.38, w * 0.2, 'F')
    doc.ellipse(x + w / 2, y + h * 1.02, w * 0.38, h * 0.36, 'F')
    opaque(doc)
  }
  doc.restoreGraphicsState()
}
