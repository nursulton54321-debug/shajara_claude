/**
 * Bir varaqli shajara — butun oila bitta A4 yoki A3 sahifada.
 *
 * Asosiy ko'rinish — avlodma-avlod qatorlar (rowsLayout.js): yuqoridan
 * pastga o'qiladi. Juda katta oilada bu ko'rinish mayda chiqadi, shunda
 * quyidagi zich joylashuvga o'tiladi.
 *
 * Zich joylashuvning qiyin joyi: shajara har xil shaklda bo'ladi. Ajdodlar bir nafardan
 * uzun zanjir, nabiralar esa keng qator bo'ladi — oddiy "har avlod
 * bir qator" joylashuvida yozuv o'qib bo'lmaydigan darajada kichrayadi.
 *
 * Shuning uchun har bir oila uchun bir nechta joylashuv sinaladi
 * (farzandlar yonma-yon, ustma-ust yoki bir necha ustunda; er-xotin
 * yonma-yon yoki ustma-ust) va eng yirik yozuv beradigani tanlanadi.
 * Har bir shoxda faqat foydali variantlar (Pareto chegarasi: kengroq
 * bo'lsa — albatta pastroq) saqlanadi, aks holda ularning soni
 * tasavvurdan tashqari ko'payib ketadi.
 *
 * O'lchamlar 1 masshtabda, millimetrda. Chizishda hammasi bitta
 * masshtab bilan ko'paytiriladi.
 */
import { jsPDF } from 'jspdf'
import { computeGenerations, isDead } from './familyStats'
import { layoutRows } from './rowsLayout'
import { C, fill, ink, draw, uz, t, shortDate, ageOf, safeName } from './pdfBase'

const NAME_PT = 9            // 1 masshtabdagi ism shrifti
const INFO_PT = 6.6
const NAME_LH = 3.9          // qator balandliklari
const INFO_LH = 2.85
const PAD_X = 2.6, PAD_T = 1.1, PAD_B = 1.2
const MAX_BOX_W = 44         // bundan uzun ism shrifti kichrayadi, kesilmaydi
const PLUS_W = 5, PLUS_H = 4 // er-xotin orasidagi "+" uchun joy
const INDENT = 5             // ustun yonidagi qavs uchun joy
const BRACKET = 1.2          // qavs chizig'ining ustun chetidan uzoqligi
const BUS = 0.45             // farzandlar ustidagi yotiq chiziq balandligi (oraliq ulushi)
const FRONT = 36             // har bir shoxda saqlanadigan variantlar soni
const PT = 25.4 / 72
const LABEL_W = 13           // qatorlar chapidagi "7-avlod" yozuvi
const READABLE = 6           // shundan mayda (pt) bo'lsa zich joylashuv ham sinaladi

const BADGE = [234, 88, 12]

const SOFT = {
  line:   [92, 104, 132],
  male:   [232, 239, 252],
  female: [253, 236, 243],
  maleD:  [226, 229, 236],
  femaleD:[238, 229, 230],
}

// ══════════════════════════════════════════════════════════════════
//  MATN
// ══════════════════════════════════════════════════════════════════

/** Familiya bosh harfi: "Sh", "Ch", "O'", "G'" bitta harf hisoblanadi. */
export function surnameInitial(lastName) {
  const s = uz(lastName).trim()
  if (!s) return ''
  const m = /^(sh|ch|[og]')/i.exec(s)
  const harf = m ? m[0] : s[0]
  return harf[0].toUpperCase() + harf.slice(1).toLowerCase() + '.'
}

/** "Karimov Ali Valiyevich" → "K. Ali": ism to'liq, familiya bosh harfi. */
export function sheetName(p) {
  let last = p.last_name, first = p.first_name
  if (!first) {
    // Eski server javobida ism alohida kelmaydi — to'liq ismdan ajratamiz
    const q = (p.full_name || '').trim().split(/\s+/)
    if (q.length < 2) return uz(q[0] || '?')
    ;[last, first] = q
  }
  return `${surnameInitial(last)} ${uz(first).trim()}`.trim()
}

/** Ism ostidagi qatorlar: sanalar va yosh. */
export function sheetInfo(p) {
  const born = shortDate(p.birth_date), died = shortDate(p.death_date)
  const age = ageOf(p)
  if (!isDead(p)) {
    if (!born) return ["sanasi noma'lum"]
    return [age == null ? born : `${born} · ${age} yosh`]
  }
  if (born && died) return [`${born} - ${died}`, `${age} yil yashagan`]
  if (born) return [born, 'vafot etgan']
  if (died) return [`vafoti ${died}`]
  return ['vafot etgan']
}

// ══════════════════════════════════════════════════════════════════
//  SHAJARA TUZILMASI
// ══════════════════════════════════════════════════════════════════

const kidOrder = (a, b) =>
  (a.child_number || 99) - (b.child_number || 99) ||
  (a.birth_date || '').localeCompare(b.birth_date || '')

/**
 * Shaxslarni oilalar daraxtiga aylantiradi.
 *
 * Har bir shaxs roppa-rosa bir marta joylashadi. Qarindoshlar orasidagi
 * nikohda ayol erining yonida turadi, o'z ota-onasi ostida esa unga
 * ishora (ref) qoladi — shoxi uzilib qolgandek ko'rinmasin.
 *
 * Qayta nikohda ikkinchi juft boshqa oilada allaqachon turgan bo'lsa,
 * umumiy farzandlari ustida unga ham ishora (guests) qo'yiladi: farzand
 * ota-onasidan faqat bittasiga ulanib qolmasin.
 *
 * @returns [{ people: [shaxs, ...juftlari], children: [...], ref?, guests?: Set }]
 */
export function buildUnits(persons) {
  const byId = new Map(persons.map(p => [p.id, p]))
  const partners = new Map(persons.map(p => [p.id, new Set()]))
  const kids = new Map(persons.map(p => [p.id, []]))
  const link = (a, b) => {
    if (a === b || !byId.has(a) || !byId.has(b)) return
    partners.get(a).add(b)
    partners.get(b).add(a)
  }
  persons.forEach(p => {
    ;(p.families || []).forEach(f => link(p.id, f.partner_id))
    // Nikoh yozuvi bo'lmasa ham umumiy farzand juftlikni bildiradi
    if (p.father_id && p.mother_id) link(p.father_id, p.mother_id)
    for (const pid of [p.father_id, p.mother_id]) if (kids.has(pid)) kids.get(pid).push(p)
  })
  const rooted = p => byId.has(p.father_id) || byId.has(p.mother_id)
  const mates = p => [...partners.get(p.id)].map(id => byId.get(id))

  const placed = new Set()
  const make = p => {
    placed.add(p.id)
    const people = [p]
    mates(p).forEach(m => {
      if (placed.has(m.id)) return
      // Ikkalasining ham ota-onasi bazada bo'lsa, oila erkakning shoxida
      if (rooted(m) && rooted(p) && p.gender !== 'male') return
      placed.add(m.id)
      people.push(m)
    })
    const guests = new Set()
    mates(p).forEach(m => {
      if (people.includes(m) || !kids.get(p.id).some(k => k.father_id === m.id || k.mother_id === m.id)) return
      // Ayolning farzandlari otasining oilasida turadi, u yerda ishora ham bo'ladi
      if (p.gender !== 'male') return
      guests.add(m.id)
    })
    const ids = new Set(people.map(x => x.id))
    const own = [...new Set(people.flatMap(x => kids.get(x.id)))]
      .filter(k => !byId.has(k.father_id) || ids.has(k.father_id))
      .sort(kidOrder)
    const children = own.map(k => {
      const husband = k.gender === 'male' ? null
        : mates(k).find(m => m.gender === 'male' && rooted(m) && m.id !== k.id)
      return placed.has(k.id) || (husband && !placed.has(husband.id))
        ? { ref: true, people: [k], children: [] }
        : make(k)
    })
    guests.forEach(id => people.push(byId.get(id)))
    return { people, children, guests }
  }

  const roots = []
  const tryRoot = p => { if (!placed.has(p.id)) roots.push(make(p)) }
  const free = persons.filter(p => !rooted(p))
  // Er oldin: ildizda ham oila erkakning nomidan boshlanadi
  free.filter(p => p.gender === 'male' && !mates(p).some(rooted)).forEach(tryRoot)
  free.filter(p => !mates(p).some(rooted)).forEach(tryRoot)
  persons.forEach(tryRoot)
  return roots
}

/**
 * Bir kishining bir necha nikohidan farzandlari bitta chiziqdan tushadi,
 * shuning uchun har birining ostiga onasi (yoki otasi) yoziladi.
 */
function parentNotes(roots) {
  const notes = new Map()
  const walk = u => {
    if (u.people.length > 2) {
      const [head, ...mates] = u.people
      u.children.forEach(c => {
        const k = c.people[0]
        const m = mates.find(x => x.id === k.father_id || x.id === k.mother_id)
        if (m) notes.set(k.id, `${head.gender === 'male' ? 'onasi' : 'otasi'} ${sheetName(m)}`)
      })
    }
    u.children.forEach(walk)
  }
  roots.forEach(walk)
  return notes
}

// ══════════════════════════════════════════════════════════════════
//  JOYLASHUV VARIANTLARI
// ══════════════════════════════════════════════════════════════════

/** Faqat foydali variantlar: keng bo'lsa — albatta pastroq. */
function pareto(list) {
  list.sort((a, b) => a.w - b.w || a.h - b.h)
  const out = []
  let best = Infinity
  for (const o of list) {
    if (o.h < best - 0.01) { out.push(o); best = o.h }
  }
  if (out.length <= FRONT) return out
  const step = (out.length - 1) / (FRONT - 1)
  return Array.from({ length: FRONT }, (_, i) => out[Math.round(i * step)])
}

/**
 * Shoxning konturi: har bir 1.5 mm lik qatlamda chap va o'ng cheti.
 *
 * Shoxlar to'rtburchak emas, aynan kontur bo'yicha zichlanadi: keng
 * avlodli oila yonidagi yolg'iz aka-ukasining ostiga kirib boradi.
 * Aks holda sahifaning yarmi bo'sh qolib, yozuv maydalashadi.
 *
 * @param rects [chap, o'ng, yuqori, past]   @param subs [{ o, x, y }]
 */
const Q = 1.5
function outline(h, rects, subs = []) {
  const n = Math.max(1, Math.ceil(h / Q - 1e-6))
  const lf = new Float32Array(n).fill(Infinity)
  const rt = new Float32Array(n).fill(-Infinity)
  const mark = (x0, x1, y0, y1) => {
    const to = Math.min(n - 1, Math.floor(y1 / Q - 1e-4))
    for (let i = Math.max(0, Math.floor(y0 / Q + 1e-4)); i <= to; i++) {
      if (x0 < lf[i]) lf[i] = x0
      if (x1 > rt[i]) rt[i] = x1
    }
  }
  rects.forEach(q => mark(...q))
  subs.forEach(({ o, x, y }) => {
    for (let i = 0; i < o.lf.length; i++) {
      if (o.rt[i] >= o.lf[i]) mark(x + o.lf[i], x + o.rt[i], y + i * Q, y + (i + 1) * Q)
    }
  })
  return { lf, rt }
}

/** Shaxsning o'zi emas, boshqa joydagi qutisiga ishorami. */
const isRef = (unit, p) => !!unit.ref || !!unit.guests?.has(p.id)

/** Er-xotin (yoki yolg'iz shaxs) qutilarining shakllari. */
function unitShapes(unit, M) {
  const sizes = unit.people.map(p => M.boxH(p, isRef(unit, p)))
  const n = sizes.length, bw = M.bw
  const row = {
    w: n * bw + (n - 1) * PLUS_W, h: Math.max(...sizes),
    boxes: sizes.map((h, i) => ({ x: i * (bw + PLUS_W), y: 0, h })),
  }
  row.out = row.w / 2
  row.in = bw / 2
  if (n === 1) return [row]
  let y = 0
  const col = { w: bw, boxes: sizes.map(h => { const b = { x: 0, y, h }; y += h + PLUS_H; return b }) }
  col.h = y - PLUS_H
  col.out = col.in = bw / 2
  return [row, col]
}

/** Ketma-ket bo'laklarga ajratish: k ta ustun, balandliklari teng. */
function splitColumns(heights, k) {
  let lo = Math.max(...heights), hi = heights.reduce((a, b) => a + b, 0)
  const cut = limit => {
    const cols = [[]]
    let sum = 0
    heights.forEach((h, i) => {
      if (cols[cols.length - 1].length && sum + h > limit) { cols.push([]); sum = 0 }
      cols[cols.length - 1].push(i)
      sum += h
    })
    return cols
  }
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (cut(mid).length <= k) hi = mid
    else lo = mid
  }
  return cut(hi)
}

/** Oila qutisi va ostidagi farzandlaridan bitta variant yig'adi. */
function assemble(unit, s, k, G, toLeft) {
  if (!k) {
    return { w: s.w, h: s.h, ax: s.in, unit, shape: s, ux: 0,
      ...outline(s.h, [[0, s.w, 0, s.h]]) }
  }
  const ports = k.items.map(i => i.x + i.o.port)
  const mid = (ports[0] + ports[ports.length - 1]) / 2
  // Oila qutisi farzandlarining o'rtasida turadi. Ustun ichida esa chapga
  // suriladi: aks holda qavsdan unga boradigan chiziq juda cho'zilardi.
  const kx = toLeft ? 0 : Math.max(0, s.out - mid)
  const ux = toLeft ? 0 : kx + mid - s.out
  const ky = s.h + G.vg, h = ky + k.h
  const busY = s.h + G.vg * BUS
  const out = ux + s.out
  return {
    w: Math.max(ux + s.w, kx + k.w), h, ax: ux + s.in, unit, shape: s, ux, kids: k, kx, ky,
    ...outline(h, [
      [ux, ux + s.w, 0, s.h],
      [out, out, s.h, busY],
      [Math.min(out, kx + ports[0]), Math.max(out, kx + ports[ports.length - 1]), busY, ky],
    ], [{ o: k, x: kx, y: ky }]),
  }
}

/** Bitta ustun: farzandlar ustma-ust, chap yonida qavs. */
function stackFront(raw, G) {
  const fronts = raw.map(f => pareto(f.map(o =>
    (o.kids ? assemble(o.unit, o.shape, o.kids, G, true) : o))))
  const widths = [...new Set(fronts.flat().map(o => o.w))]
  return pareto(widths.map(w => {
    let y = 0
    const items = []
    for (const f of fronts) {
      // Chegara w bo'yicha o'sib, h bo'yicha kamayadi — oxirgi sig'gani eng pasti
      let pick = null
      for (const o of f) if (o.w <= w + 0.001) pick = o
      if (!pick) return null
      items.push({ o: pick, x: INDENT, y })
      // Avlodi bor oiladan keyin ko'proq joy: uning farzandi navbatdagi
      // aka-ukaga o'xshab ko'rinmasin
      y += pick.h + G.vs + (pick.kids ? 3 : 0)
    }
    const last = items[items.length - 1]
    const h = last.y + last.o.h
    // Ajdodlar zanjirida birinchi quti — zanjir boshi
    const firstShape = last.o.shape || last.o.chain[0].shape
    return { w: w + INDENT, h, items, bracket: true, port: BRACKET,
      ...outline(h, [[BRACKET, INDENT, 0, last.y + firstShape.h / 2]], items) }
  }).filter(Boolean))
}

/** Ustunlarni yonma-yon, kontur bo'yicha zich qo'yadi. */
function rowFront(cols, G) {
  const heights = [...new Set(cols.flat().map(o => o.h))]
  return pareto(heights.map(limit => {
    const items = []
    let right = new Float32Array(0)      // shu paytgacha qo'yilganlarning o'ng cheti
    let min = 0
    for (const f of cols) {
      const o = f.find(c => c.h <= limit + 0.001)
      if (!o) return null
      let x = items.length ? -Infinity : 0
      for (let i = 0; i < Math.min(right.length, o.lf.length); i++) {
        const need = right[i] + G.hs - o.lf[i]
        if (need > x) x = need
      }
      items.push({ o, x, y: 0 })
      const next = new Float32Array(Math.max(right.length, o.rt.length)).fill(-Infinity)
      for (let i = 0; i < next.length; i++) {
        next[i] = Math.max(i < right.length ? right[i] : -Infinity,
          i < o.rt.length ? x + o.rt[i] : -Infinity)
      }
      right = next
      min = Math.min(min, x)
    }
    items.forEach(i => { i.x -= min })
    const h = Math.max(...items.map(i => i.o.h))
    return { w: Math.max(...items.map(i => i.x + i.o.w)), h, items, ...outline(h, [], items) }
  }).filter(Boolean))
}

/** Farzandlar to'plamining barcha foydali joylashuvlari. */
function blockFront(fronts, G) {
  const n = fronts.length
  const all = []
  const seen = new Set()
  const lengths = [fronts.map(f => f[0].h), fronts.map(f => f[f.length - 1].h)]
  for (let k = 1; k <= n; k++) {
    for (const hs of lengths) {
      const parts = splitColumns(hs.map(h => h + G.vs), k)
      const key = parts.map(p => p.length).join()
      if (seen.has(key)) continue
      seen.add(key)
      // Yolg'iz farzand ham qavs bilan chiziladi, agar o'zi oila boshlamagan
      // bo'lsa: ota-onasining tagida turgan qutilar bir avlodga o'xshaydi
      const lone = n === 1 && !fronts[0][0].kids && !fronts[0][0].chain
      const cols = parts.map(ids => ids.length === 1 && !lone
        ? fronts[ids[0]].map(o => ({ w: o.w, h: o.h, lf: o.lf, rt: o.rt, items: [{ o, x: 0, y: 0 }], port: o.ax }))
        : stackFront(ids.map(i => fronts[i]), G))
      all.push(...rowFront(cols, G))
    }
  }
  return pareto(all)
}

function nodeFront(unit, M, G) {
  const shapes = unitShapes(unit, M)
  if (!unit.children.length) return pareto(shapes.map(s => assemble(unit, s, null, G)))
  const kids = blockFront(unit.children.map(c => nodeFront(c, M, G)), G)
  return pareto(shapes.flatMap(s => kids.map(k => assemble(unit, s, k, G))))
}

/**
 * Bir nafardan davom etgan ajdodlar zanjiri: ustma-ust qo'yilsa butun
 * sahifa bo'yini yeb qo'yadi. Ilon izi bo'lib qatorlarga o'raladi.
 */
function chainFront(root, M, G) {
  const chain = []
  let u = root
  while (u.children.length === 1 && !u.children[0].ref) { chain.push(u); u = u.children[0] }
  if (chain.length < 3) return nodeFront(root, M, G)
  const rest = nodeFront(u, M, G)
  const shapes = chain.map(c => unitShapes(c, M).at(-1))
  const out = nodeFront(root, M, G)
  for (let per = 2; per <= chain.length; per++) {
    const step = M.bw + PLUS_W + 2
    const cells = []
    let y = 0
    for (let i = 0; i < chain.length; i += per) {
      const part = shapes.slice(i, i + per)
      const row = i / per
      part.forEach((s, j) => cells.push({
        unit: chain[i + j], shape: s, y,
        x: (row % 2 ? per - 1 - j : j) * step, row,
      }))
      y += Math.max(...part.map(s => s.h))
      cells.slice(-part.length).forEach(c => { c.end = y })     // qatorning pasti
      y += G.vg
    }
    const cw = per * step - PLUS_W - 2
    for (const o of rest) {
      const last = cells[cells.length - 1].x + M.bw / 2
      const w = Math.max(cw, o.w)
      // Zanjir oxiri davomining ustiga imkon qadar to'g'ri tushsin
      const cx = Math.min(Math.max(0, (w - o.w) / 2 + o.ax - last), w - cw)
      const h = y + o.h
      out.push({ w, h, ax: cx + M.bw / 2, chain: cells, cx, rest: o,
        rx: (w - o.w) / 2, ry: y, ...outline(h, [[0, w, 0, h]]) })
    }
  }
  return pareto(out)
}

function layout(roots, M, G) {
  const fronts = roots.map(r => chainFront(r, M, G))
  if (fronts.length === 1) return fronts[0].map(o => ({ w: o.w, h: o.h, items: [{ o, x: 0, y: 0 }] }))
  // Bog'lanmagan oilalar orasida chiziq yo'q, faqat oraliq
  return blockFront(fronts, { ...G, hs: G.hs * 2, vs: G.vs * 2.5 })
    .map(o => ({ ...o, forest: true }))
}

/**
 * Berilgan maydonga eng yirik sig'adigan variant.
 *
 * Masshtabi deyarli teng variantlardan eng kengi olinadi: shoxlar
 * bir chetga ustma-ust taxlanmay, sahifa bo'ylab yoyiladi.
 */
function bestFit(options, w, h, max) {
  const all = options.map(o => ({ o, s: Math.min(w / o.w, h / o.h, max) }))
  const top = Math.max(...all.map(x => x.s))
  return all.filter(x => x.s >= top * 0.95).reduce((a, b) => (b.o.w > a.o.w ? b : a))
}

/**
 * Shajarani maydonga joylaydi.
 *
 * @param areas  sinaladigan maydonlar [{ w, h, ... }] (tik va yotiq sahifa)
 * @returns { o, s, area, M } — variant, masshtab, tanlangan maydon
 */
export function planSheet(doc, persons, areas, maxScale = 1.5) {
  const rows = planRows(doc, persons, areas, maxScale)
  if (rows.s * NAME_PT >= READABLE) return rows
  const dense = planDense(doc, persons, areas, maxScale)
  return rows.s >= dense.s * 0.8 ? rows : dense
}

const meter = doc => (s, pt, style) => {
  doc.setFont('helvetica', style)
  doc.setFontSize(pt)
  return doc.getTextWidth(uz(s))
}

/** Avlodma-avlod qatorlar. Ortgan joy oraliqlarga taqsimlanadi. */
function planRows(doc, persons, areas, maxScale) {
  const roots = buildUnits(persons)
  const genMap = computeGenerations(persons)
  const width = meter(doc)
  const notes = parentNotes(roots)
  const info = p => (notes.has(p.id) ? [...sheetInfo(p), notes.get(p.id)] : sheetInfo(p))
  // Bitta uzun ism hamma qutini kengaytirmasin: u 20% gacha maydalashadi
  const need = persons.map(p => Math.max(
    width(sheetName(p), NAME_PT, 'bold') * 0.8,
    ...info(p).map(s => width(s, INFO_PT, 'normal'))))
  const M = { genMap, info, bw: Math.min(MAX_BOX_W, Math.max(20, ...need) + PAD_X * 1.4) }
  M.boxH = (p, ref) => PAD_T + NAME_LH + INFO_LH * (ref ? 1 : info(p).length) + PAD_B
  const boxH = (p, unit) => M.boxH(p, isRef(unit, p))

  const fit = (area, gaps) => {
    const o = layoutRows(roots, genMap, { bw: M.bw, boxH, plus: PLUS_W, ...gaps },
      area.w / area.h - LABEL_W / 200)
    o.w += LABEL_W
    return { o, s: Math.min(area.w / o.w, area.h / o.h, maxScale), area, M, rows: true }
  }
  let best = areas.map(a => fit(a, { hs: 2.6, vg: 5.5 })).reduce((a, b) => (b.s > a.s * 1.01 ? b : a))
  const least = best.s * 0.985
  let hs = 2.6, vg = 5.5
  for (const k of [1.3, 1.7, 2.2, 2.8]) {
    const a = fit(best.area, { hs, vg: 5.5 * k })
    if (a.s >= least) { best = a; vg = 5.5 * k }
    const b = fit(best.area, { hs: 2.6 * k, vg })
    if (b.s >= least) { best = b; hs = 2.6 * k }
  }
  return best
}

function planDense(doc, persons, areas, maxScale) {
  const roots = buildUnits(persons)
  const genMap = computeGenerations(persons)
  const width = meter(doc)
  const notes = parentNotes(roots)
  const info = p => (notes.has(p.id) ? [...sheetInfo(p), notes.get(p.id)] : sheetInfo(p))
  const need = persons.map(p => Math.max(
    width(sheetName(p), NAME_PT, 'bold'),
    ...info(p).map(s => width(s, INFO_PT, 'normal'))))
  const M = {
    genMap,
    bw: Math.min(MAX_BOX_W, Math.max(20, ...need) + PAD_X * 2),
    boxH: (p, ref) => PAD_T + NAME_LH + INFO_LH * (ref ? 1 : info(p).length) + PAD_B,
    info,
  }
  const gaps = (v, h) => ({ vg: 7 * v, vs: 2 * v, hs: 3.4 * h })
  const fit = (g, list) => {
    const options = layout(roots, M, g)
    return list.map(area => ({ ...bestFit(options, area.w, area.h, maxScale), area }))
      .reduce((a, b) => (b.s > a.s + 0.01 ? b : a))
  }
  let best = fit(gaps(1, 1), areas)
  // Ortib qolgan joy oraliqlarga taqsimlanadi — yozuv kichraymasa bas
  const chek = best.s * 0.985
  let v = 1, h = 1
  for (const k of [1.3, 1.7, 2.2, 2.8]) {
    const a = fit(gaps(k, h), [best.area])
    if (a.s >= chek) { best = a; v = k }
    const b = fit(gaps(v, k), [best.area])
    if (b.s >= chek) { best = b; h = k }
  }
  return { ...best, M }
}

// ══════════════════════════════════════════════════════════════════
//  CHIZISH
// ══════════════════════════════════════════════════════════════════

/** Shajarani (x, y) dan boshlab chizadi. */
export function drawTree(doc, plan, x0, y0) {
  const { o, s, M } = plan
  const X = x => x0 + x * s
  const Y = y => y0 + y * s
  const lines = [], arrows = [], boxes = [], pluses = []
  const path = (...p) => { for (let i = 1; i < p.length; i++) lines.push([...p[i - 1], ...p[i]]) }

  const putUnit = (unit, shape, ux, uy) => {
    shape.boxes.forEach((b, i) => {
      boxes.push({ p: unit.people[i], ref: isRef(unit, unit.people[i]), guest: !unit.ref, x: ux + b.x, y: uy + b.y, h: b.h })
      if (!i) return
      const a = shape.boxes[i - 1]
      if (a.x === b.x) pluses.push([ux + b.x + M.bw / 2, uy + b.y - PLUS_H / 2])
      else pluses.push([ux + b.x - PLUS_W / 2, uy + shape.boxes[0].h / 2])
    })
  }

  /** Ustunlar to'plami. from = ota-onadan tushadigan chiziqning uchi. */
  const putBlock = (blk, bx, by, from) => {
    const busY = from && from[1] + (by - from[1]) * BUS
    const ports = blk.items.map(i => bx + i.x + i.o.port)
    if (from) {
      path(from, [from[0], busY])
      path([Math.min(from[0], ...ports), busY], [Math.max(from[0], ...ports), busY])
    }
    blk.items.forEach((col, ci) => {
      const cx = bx + col.x, cy = by + col.y
      const px = ports[ci]
      let deepest = busY
      col.o.items.forEach(({ o: node, x, y }) => {
        const nx = cx + x, ny = cy + y
        const box = putNode(node, nx, ny)
        if (!from) return
        if (col.o.bracket) {
          path([px, box.y], [box.x, box.y])
          deepest = box.y
          arrows.push([box.x, box.y, 1, 0])
        } else {
          path([px, busY], [px, ny])
          arrows.push([px, ny, 0, 1])
        }
      })
      if (from && col.o.bracket) path([px, busY], [px, deepest])
    })
  }

  /** @returns birinchi qutining chap cheti va o'rta balandligi */
  const putNode = (n, x, y) => {
    if (n.chain) {
      n.chain.forEach((c, i) => {
        const ux = x + n.cx + c.x
        putUnit(c.unit, c.shape, ux, y + c.y)
        const next = n.chain[i + 1]
        const box = c.shape.boxes[0]
        const bottom = [ux + M.bw / 2, y + c.y + c.shape.h]
        if (next && next.row === c.row) {
          const right = next.x > c.x
          const my = y + c.y + Math.min(box.h, next.shape.boxes[0].h) / 2
          const to = x + n.cx + next.x + (right ? 0 : M.bw)
          path([ux + (right ? M.bw : 0), my], [to, my])
          arrows.push([to, my, right ? 1 : -1, 0])
        } else {
          const to = next ? [x + n.cx + next.x + M.bw / 2, y + next.y] : [x + n.rx + n.rest.ax, y + n.ry]
          // Qatordagi eng baland oiladan pastda burilsin, aks holda chiziq
          // qo'shni ajdodning turmush o'rtog'i qutisi ortidan o'tadi
          const my = (y + c.end + to[1]) / 2
          path(bottom, [bottom[0], my], [to[0], my], to)
          arrows.push([...to, 0, 1])
        }
      })
      putNode(n.rest, x + n.rx, y + n.ry)
      const f = n.chain[0]
      return { x: x + n.cx + f.x, y: y + f.shape.boxes[0].h / 2 }
    }
    const ux = x + n.ux
    putUnit(n.unit, n.shape, ux, y)
    if (n.kids) {
      // Er-xotin yonma-yon bo'lsa chiziq ular orasidagi "+" dan tushadi
      putBlock(n.kids, x + n.kx, y + n.ky, [ux + n.shape.out, y + n.shape.h])
    }
    return { x: ux, y: y + n.shape.boxes[0].h / 2 }
  }

  if (plan.rows) {
    const L = LABEL_W
    o.boxes.forEach(b => boxes.push({ p: b.p, ref: isRef(b.unit, b.p), guest: !b.unit.ref,
      x: L + b.x, y: b.y, h: b.h }))
    const mid = r => o.rows[r].y + (PAD_T + NAME_LH + INFO_LH + PAD_B) / 2
    o.couples.forEach(c => pluses.push([L + c.x, mid(c.row)]))
    o.links.forEach(({ from, row, busY, to }) => {
      // Er-xotin orasida chiziq "+" ning tagidan boshlanadi
      const x = L + from[0], y = from[1] ?? mid(row) + 2
      const ports = to.map(k => L + k.x)
      path([x, y], [x, busY])
      path([Math.min(x, ...ports), busY], [Math.max(x, ...ports), busY])
      to.forEach((k, i) => {
        path([ports[i], busY], [ports[i], k.y])
        arrows.push([ports[i], k.y, 0, 1])
      })
    })
    o.rows.forEach((r, i) => genLabel(doc, r.gen, X(0), Y(mid(i)), s))
  } else if (o.forest) putBlock(o, 0, 0, null)
  else putNode(o.items[0].o, 0, 0)

  // Chiziqlar qutilar ostida qolsin
  draw(doc, SOFT.line)
  doc.setLineWidth(0.3 * s)
  lines.forEach(([a, b, c, d]) => doc.line(X(a), Y(b), X(c), Y(d)))
  fill(doc, SOFT.line)
  arrows.forEach(([x, y, dx, dy]) => {
    const l = 1.5, w = 0.75
    doc.triangle(X(x), Y(y),
      X(x - dx * l + dy * w), Y(y - dy * l + dx * w),
      X(x - dx * l - dy * w), Y(y - dy * l - dx * w), 'F')
  })
  draw(doc, C.gold)
  doc.setLineWidth(0.5 * s)
  pluses.forEach(([x, y]) => plus(doc, X(x), Y(y), s))
  boxes.forEach(b => personBox(doc, b, X(b.x), Y(b.y), s, M))
  return boxes.length
}

/** Qator chapidagi "7-avlod" yozuvi. */
function genLabel(doc, gen, x, y, s) {
  fill(doc, C.indigo)
  doc.roundedRect(x, y - 1.9 * s, 11 * s, 3.8 * s, 1.9 * s, 1.9 * s, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(5.6 * s)
  ink(doc, C.white)
  t(doc, `${gen}-avlod`, x + 5.5 * s, y + 0.7 * s, { align: 'center' })
}

/** Farzand raqami nishoni — kitobda ham, daraxtda ham bir xil. */
export function childBadge(doc, n, cx, cy, r) {
  if (!n) return
  fill(doc, BADGE)
  draw(doc, C.white)
  doc.setLineWidth(r * 0.2)
  doc.circle(cx, cy, r, 'FD')
  const pt = r * (n > 9 ? 3.3 : 4)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(pt)
  ink(doc, C.white)
  t(doc, String(n), cx, cy + pt * PT * 0.35, { align: 'center' })
}

function plus(doc, x, y, s) {
  const r = 1.15 * s
  doc.line(x - r, y, x + r, y)
  doc.line(x, y - r, x, y + r)
}

function boxShape(doc, male, dead, x, y, w, h, s) {
  fill(doc, dead ? (male ? SOFT.maleD : SOFT.femaleD) : (male ? SOFT.male : SOFT.female))
  draw(doc, male ? C.male : C.female)
  doc.setLineWidth(0.32 * s)
  const r = male ? Math.min(h / 2, 3.4 * s) : 0.5 * s
  doc.roundedRect(x, y, w, h, r, r, 'FD')
}

function personBox(doc, b, x, y, s, M) {
  const w = M.bw * s, h = b.h * s
  const male = b.p.gender === 'male'
  if (b.ref) doc.setLineDashPattern([0.8 * s, 0.6 * s], 0)
  boxShape(doc, male, isDead(b.p), x, y, w, h, s)
  if (b.ref) doc.setLineDashPattern([], 0)

  const center = (text, pt, style, color, by) => {
    doc.setFont('helvetica', style)
    let size = pt * s
    doc.setFontSize(size)
    const room = w - PAD_X * 1.4 * s
    const tw = doc.getTextWidth(uz(text))
    if (tw > room) { size *= room / tw; doc.setFontSize(size) }
    ink(doc, color)
    t(doc, text, x + w / 2, by, { align: 'center' })
  }
  let ty = y + (PAD_T + NAME_LH * 0.78) * s
  center(sheetName(b.p), NAME_PT, 'bold', C.ink, ty)
  const info = b.ref ? [b.guest ? 'boshqa oilada ham' : "turmush o'rtog'i yonida"] : M.info(b.p)
  ty += INFO_LH * 1.1 * s
  info.forEach(line => { center(line, INFO_PT, 'normal', C.inkSoft, ty); ty += INFO_LH * s })

  // Nechanchi farzand ekani — chap yuqori burchakda
  if (!b.ref) childBadge(doc, b.p.child_number, x + 0.9 * s, y + 0.7 * s, 1.55 * s)
}

/** Shartli belgilar qatori (markazi cx, chizig'i y). */
export function drawLegend(doc, cx, y, k = 1) {
  const items = [
    ['Erkak', x => boxShape(doc, true, false, x, y - 1.7 * k, 7 * k, 3.4 * k, k), 7],
    ['Ayol', x => boxShape(doc, false, false, x, y - 1.7 * k, 7 * k, 3.4 * k, k), 7],
    ['Vafot etgan', x => {
      boxShape(doc, true, true, x, y - 1.7 * k, 5 * k, 3.4 * k, k)
      boxShape(doc, false, true, x + 5.8 * k, y - 1.7 * k, 5 * k, 3.4 * k, k)
    }, 10.8],
    ["Turmush o'rtog'i", x => {
      draw(doc, C.gold)
      doc.setLineWidth(0.5 * k)
      plus(doc, x + 1.4 * k, y, k)
    }, 2.8],
    ['Nechanchi farzand', x => childBadge(doc, 1, x + 1.5 * k, y, 1.5 * k), 3],
  ]
  const font = () => { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4 * k) }
  font()
  const widths = items.map(([s, , iw]) => (iw + 1.6) * k + doc.getTextWidth(s))
  const gap = 7 * k
  let x = cx - (widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1)) / 2
  items.forEach(([s, icon, iw], i) => {
    icon(x)
    font()
    ink(doc, C.inkSoft)
    t(doc, s, x + (iw + 1.6) * k, y + 0.95 * k)
    x += widths[i] + gap
  })
}

// ══════════════════════════════════════════════════════════════════
//  HUJJAT
// ══════════════════════════════════════════════════════════════════

const PAPER = { a4: [210, 297], a3: [297, 420] }

/**
 * Bir varaqli shajara hujjatini tuzadi (saqlamaydi).
 * Sahifa tik yoki yotiq bo'lishini shajara shakli hal qiladi.
 *
 * @returns { doc, namePt } — namePt: ismlar shrifti (pt). 6 dan kichik
 *          bo'lsa qog'ozda o'qish qiyin, chaqiruvchi A3 ni tavsiya qiladi.
 */
export function buildTreeSheet({ persons, title, format = 'a4', today = new Date() }) {
  const [a, b] = PAPER[format]
  const k = format === 'a3' ? 1.35 : 1           // sarlavha va hoshiya masshtabi
  const edge = 6 * k, top = 25 * k, bottom = 15 * k
  const areas = [[a, b, 'portrait'], [b, a, 'landscape']].map(([w, h, orientation]) => ({
    pageW: w, pageH: h, orientation,
    w: w - (edge + 4 * k) * 2, h: h - top - bottom,
  }))
  const meter = new jsPDF({ unit: 'mm', format })
  const plan = planSheet(meter, persons, areas, format === 'a3' ? 1.9 : 1.4)
  const { pageW, pageH, orientation } = plan.area
  const doc = new jsPDF({ unit: 'mm', format, orientation })
  doc.setProperties({ title: uz(`${title} shajarasi`) })

  // Hoshiya
  draw(doc, C.indigo)
  doc.setLineWidth(0.6 * k)
  doc.rect(edge, edge, pageW - edge * 2, pageH - edge * 2, 'S')
  draw(doc, C.gold)
  doc.setLineWidth(0.2 * k)
  doc.rect(edge + 1.4 * k, edge + 1.4 * k, pageW - (edge + 1.4 * k) * 2, pageH - (edge + 1.4 * k) * 2, 'S')

  // Sarlavha
  const cx = pageW / 2
  doc.setFont('times', 'bold')
  let size = 19 * k
  doc.setFontSize(size)
  const name = uz(`${title} shajarasi`)
  const room = pageW - edge * 2 - 16 * k
  if (doc.getTextWidth(name) > room) doc.setFontSize(size *= room / doc.getTextWidth(name))
  ink(doc, C.indigo)
  doc.text(name, cx, edge + 9.5 * k, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.6 * k)
  ink(doc, C.inkSoft)
  const dead = persons.filter(isDead).length
  const gens = Math.max(1, ...Object.values(plan.M.genMap))
  t(doc, [`${persons.length} nafar`, `${gens} avlod`, `${persons.length - dead} nafari hayot`,
    `${dead} nafari vafot etgan`, `${shortDate(isoDay(today))} holatiga`].join('  ·  '),
  cx, edge + 14.6 * k, { align: 'center' })

  // Shajara — qolgan maydonning o'rtasidan biroz yuqorida
  const { o, s } = plan
  drawTree(doc, plan, (pageW - o.w * s) / 2, top + (pageH - top - bottom - o.h * s) * 0.4)

  drawLegend(doc, cx, pageH - edge - 5 * k, k)
  return { doc, namePt: NAME_PT * s, orientation }
}

const isoDay = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'),
  String(d.getDate()).padStart(2, '0')].join('-')

/** Tuzadi va yuklab beradi. */
export function exportTreeSheet(opts) {
  const res = buildTreeSheet(opts)
  const f = (opts.format || 'a4').toUpperCase()
  res.doc.save(`${safeName(opts.title) || 'shajara'}-shajarasi-${f}-${isoDay(new Date())}.pdf`)
  return res
}
