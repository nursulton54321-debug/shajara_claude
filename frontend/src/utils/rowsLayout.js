/**
 * Shajarani yuqoridan pastga, avlodma-avlod joylaydi.
 *
 * Har avlod bitta qatorda, aka-uka va opa-singillar farzand raqami
 * bo'yicha chapdan o'ngga, er-xotin yonma-yon turadi. Shox konturi
 * qator bo'yicha hisoblanadi: farzandsiz aka-ukaning osti bo'sh
 * qolmaydi, u yerga qo'shni oilaning nabiralari kirib boradi.
 *
 * Faqat hisob: hech narsa chizmaydi. O'lchov birligi chaqiruvchiniki.
 */

/** Er chapda. Ikki va undan ko'p nikohda shaxsning o'zi juftlari orasida. */
function order(people) {
  const [head, ...mates] = people
  if (mates.length === 1) return head.gender === 'male' ? [head, mates[0]] : [mates[0], head]
  return mates.length ? [mates[1], head, mates[0], ...mates.slice(2)] : [head]
}

function prepare(roots, genMap) {
  const nodes = []
  const base = Math.min(...roots.map(u => genMap[u.people[0].id] || 1))
  const make = (unit, parentRow) => {
    const head = unit.people[0]
    // Ma'lumotda xato bo'lsa ham farzand ota-onasidan pastda turadi
    const row = Math.max((genMap[head.id] || 1) - base, parentRow + 1)
    const people = order(unit.people)
    const n = { unit, row, people, at: people.indexOf(head), a: 0.5 }
    n.kids = unit.children.map(c => make(c, row))
    nodes.push(n)
    return n
  }
  return { tops: roots.map(r => make(r, -1)), nodes, base }
}

/** Yonma-yon turgan shoxlarni kontur bo'yicha zich qo'yadi. */
function pack(list, G, wide) {
  const L = [], R = []
  const xs = list.map((n, i) => {
    let x = i ? -Infinity : 0
    n.R.forEach((_, r) => {
      if (R[r] === undefined || n.L[r] === undefined) return
      // Turli ota-onaning farzandlari orasida ko'proq joy: oilalar ajralib tursin
      const gap = r === n.row && !wide ? G.hs : G.hs * 2.4
      x = Math.max(x, R[r] + gap - n.L[r])
    })
    if (x === -Infinity) x = Math.max(...R.filter(v => v !== undefined)) + G.hs
    n.L.forEach((v, r) => { L[r] = Math.min(L[r] ?? Infinity, x + v) })
    n.R.forEach((v, r) => { R[r] = Math.max(R[r] ?? -Infinity, x + v) })
    return x
  })
  return { xs, L, R }
}

/** Shoxning konturi: oilaning chap cheti — nol. */
function measure(n, G, parentRow = n.row - 1) {
  const step = G.bw + G.plus
  n.w = n.people.length * step - G.plus
  n.in = n.at * step + G.bw / 2
  n.out = n.people.length === 2 ? n.w / 2 : n.in
  n.L = []; n.R = []
  n.L[n.row] = 0; n.R[n.row] = n.w
  // Ota-onasidan bir necha avlod pastda bo'lsa, ustidan tushadigan chiziq
  // uchun ham joy: aka-ukasining qutisi unga to'g'ri kelib qolmasin
  for (let r = parentRow + 1; r < n.row; r++) { n.L[r] = n.in - 0.5; n.R[r] = n.in + 0.5 }
  if (!n.kids.length) return
  n.kids.forEach(k => measure(k, G, n.row))
  const p = pack(n.kids, G)
  const ports = p.xs.map((x, i) => x + n.kids[i].in)
  const lo = ports[0], hi = ports[ports.length - 1]
  const dx = n.out - (lo + (hi - lo) * n.a)
  n.kx = p.xs.map(x => x + dx)
  p.L.forEach((v, r) => { n.L[r] = v + dx })
  p.R.forEach((v, r) => { n.R[r] = v + dx })
}

function measureAll(tops, G) {
  tops.forEach(t => measure(t, G))
  const p = pack(tops, G, true)
  const left = Math.min(...p.L.filter(v => v !== undefined))
  const right = Math.max(...p.R.filter(v => v !== undefined))
  return { xs: p.xs.map(x => x - left), w: right - left }
}

/**
 * @param roots   buildUnits() natijasi
 * @param genMap  shaxs id → avlod raqami (1 dan)
 * @param size    { bw, boxH(shaxs, unit), plus, hs, vg }
 * @param aspect  maydonning eni/bo'yi: shundan keng bo'lib ketmaslikka intiladi
 * @returns { w, h, rows: [{ y, h, gen }], boxes, couples, links }
 *   boxes:   [{ p, unit, x, y, h }]
 *   couples: [{ x, y, row }]      er-xotin orasidagi belgi o'rni
 *   links:   [{ from: [x, y], busY, to: [{ x, y, p }] }]
 */
export function layoutRows(roots, genMap, size, aspect = 1) {
  const G = { plus: 5, hs: 3, vg: 6, ...size }
  const { tops, nodes, base } = prepare(roots, genMap)

  // ── Qatorlar balandligi ──
  const count = Math.max(...nodes.map(n => n.row)) + 1
  const heights = Array(count).fill(0)
  const bus = Array(count).fill(false)
  nodes.forEach(n => {
    n.people.forEach(p => { heights[n.row] = Math.max(heights[n.row], G.boxH(p, n.unit)) })
    // To'g'ri tushadigan yolg'iz chiziqqa kamroq joy yetadi
    if (n.kids.length > 1 || n.people.length > 1) bus[n.row] = true
  })
  const rows = []
  let y = 0
  heights.forEach((h, r) => {
    rows.push({ y, h, gen: r + base })
    y += h + (r < count - 1 ? G.vg * (bus[r] ? 1 : 0.62) : 0)
  })
  const h = y

  // ── Eng ixcham tartib ──
  // Oila farzandlarining o'rtasida turadi, lekin shoxlar bir tomonga
  // surilib ketsa, chap yoki o'ngroqdan tushiriladi.
  const want = h * aspect
  const cost = () => Math.max(measureAll(tops, G).w, want) +
    nodes.reduce((sum, n) => sum + Math.abs(n.a - 0.5), 0) * G.bw * 0.04
  let best = cost()
  const free = nodes.filter(n => n.kids.length > 1)
  for (let pass = 0; pass < 3; pass++) {
    const start = best
    for (const n of free) {
      let keep = n.a
      for (const a of [0, 0.25, 0.5, 0.75, 1]) {
        n.a = a
        const c = cost()
        if (c < best - 1e-6) { best = c; keep = a }
      }
      n.a = keep
    }
    if (start - best < 0.5) break
  }

  // ── Koordinatalar ──
  const boxes = [], couples = [], links = []
  const { xs, w } = measureAll(tops, G)
  const put = (n, x) => {
    const top = rows[n.row].y
    const step = G.bw + G.plus
    n.people.forEach((p, i) => {
      boxes.push({ p, unit: n.unit, x: x + i * step, y: top, h: G.boxH(p, n.unit) })
      if (i) couples.push({ x: x + i * step - G.plus / 2, row: n.row })
    })
    if (!n.kids.length) return
    const bottom = top + rows[n.row].h
    const next = rows[n.row + 1].y
    links.push({
      // Er-xotin orasidagi belgidan yoki yolg'iz ota-onaning tagidan
      from: [x + n.out, n.people.length === 2 ? null : top + G.boxH(n.unit.people[0], n.unit)],
      row: n.row, busY: bottom + (next - bottom) * 0.42,
      to: n.kids.map((k, i) => ({ x: x + n.kx[i] + k.in, y: rows[k.row].y, p: k.unit.people[0] })),
    })
    n.kids.forEach((k, i) => put(k, x + n.kx[i]))
  }
  tops.forEach((t, i) => put(t, xs[i]))
  return { w, h, rows, boxes, couples, links }
}
