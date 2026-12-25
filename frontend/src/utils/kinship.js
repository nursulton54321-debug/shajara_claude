/**
 * Ikki shaxs orasidagi qarindoshlik nomi.
 *
 * Nom jadvaldan emas, oila zanjiridan yasaladi: "katta bobosining amakisi",
 * "akasining xotini". Shuning uchun uzoq va nikoh orqali qarindoshlar ham
 * "uzoq qarindosh" deb qolmaydi, amaki/tog'a va aka/uka aniq ajraladi.
 */

const toInt = (v) => (v != null && v !== '' ? parseInt(v, 10) : null)
const fatherId = (p) => toInt(p.father ?? p.father_id)
const motherId = (p) => toInt(p.mother ?? p.mother_id)
const spouseIds = (p) => (p.families || []).map(f => f.partner_id).filter(Boolean)
const erkak = (p) => p?.gender === 'male'

/** Shaxslar xaritasi va bolalar xaritasi */
export function buildGraph(persons) {
  const map = {}, childrenOf = {}
  persons.forEach((p) => { map[p.id] = p; childrenOf[p.id] = [] })
  persons.forEach((p) => {
    for (const ota of [fatherId(p), motherId(p)]) {
      if (!ota) continue
      childrenOf[ota] = childrenOf[ota] || []
      if (!childrenOf[ota].includes(p.id)) childrenOf[ota].push(p.id)
    }
  })
  return { map, childrenOf }
}

/** Ajdodlar: id → { depth, via } (via — pastdagi avlod, zanjirni tiklash uchun) */
function ancestors(startId, map) {
  const res = { [startId]: { depth: 0, via: null } }
  const queue = [startId]
  while (queue.length) {
    const id = queue.shift()
    const p = map[id]
    if (!p) continue
    for (const ota of [fatherId(p), motherId(p)]) {
      if (!ota || !map[ota] || res[ota]) continue
      res[ota] = { depth: res[id].depth + 1, via: id }
      queue.push(ota)
    }
  }
  return res
}

/** Shaxsdan ajdodigacha zanjir: [shaxs, ota-onasi, …, ajdod] */
function chain(anc, id) {
  const res = []
  for (let cur = id; cur != null; cur = anc[cur].via) res.unshift(cur)
  return res
}

/** Eng yaqin umumiy ajdod orqali yo'l */
function bloodPath(a, b, map) {
  const ancA = ancestors(a, map), ancB = ancestors(b, map)
  let best = null
  for (const key of Object.keys(ancA)) {
    if (!ancB[key]) continue
    const depthA = ancA[key].depth, depthB = ancB[key].depth
    if (!best || depthA + depthB < best.total)
      best = { id: Number(key), depthA, depthB, total: depthA + depthB }
  }
  if (!best) return null
  const up = chain(ancA, best.id), down = chain(ancB, best.id).reverse().slice(1)
  return {
    lca: best,
    path: [
      { id: a, dir: 'start' },
      ...up.slice(1).map(id => ({ id, dir: 'up' })),
      ...down.map(id => ({ id, dir: 'down' })),
    ],
  }
}

/** Umumiy ajdod bo'lmasa — nikohlar orqali eng qisqa yo'l (BFS) */
function anyPath(a, b, map, childrenOf) {
  const seen = new Set([a])
  const queue = [[{ id: a, dir: 'start' }]]
  while (queue.length) {
    const path = queue.shift()
    const cur = map[path[path.length - 1].id]
    if (!cur) continue
    const next = [
      ...spouseIds(cur).map(id => ({ id, dir: 'spouse' })),
      ...[fatherId(cur), motherId(cur)].filter(Boolean).map(id => ({ id, dir: 'up' })),
      ...(childrenOf[cur.id] || []).map(id => ({ id, dir: 'down' })),
    ]
    for (const n of next) {
      if (seen.has(n.id) || !map[n.id]) continue
      const yangi = [...path, n]
      if (n.id === b) return yangi
      seen.add(n.id)
      queue.push(yangi)
    }
  }
  return null
}

const TESKARI = { up: 'down', down: 'up', spouse: 'spouse' }
const reversePath = (path) => path.map((_, i) => {
  const j = path.length - 1 - i
  return { id: path[j].id, dir: i === 0 ? 'start' : TESKARI[path[j + 1].dir] }
})

// ─── Nomlar ───────────────────────────────────────────────────

/** x y dan kattami: true / false / null (ma'lumot yetarli emas) */
function kattami(x, y) {
  if (x.birth_date && y.birth_date && x.birth_date !== y.birth_date)
    return x.birth_date < y.birth_date
  const farqli = (p, q) => !!p && !!q && p !== q
  // Farzand raqami faqat bitta nikohdagi bolalar orasida taqqoslanadi
  if (farqli(fatherId(x), fatherId(y)) || farqli(motherId(x), motherId(y))) return null
  const n = Number(x.child_number) || 0, m = Number(y.child_number) || 0
  return n && m && n !== m ? n < m : null
}

function akaUka(x, y) {
  const katta = kattami(x, y)
  if (erkak(x)) return katta === null ? 'aka-ukasi' : katta ? 'akasi' : 'ukasi'
  return katta === null ? 'opa-singlisi' : katta ? 'opasi' : 'singlisi'
}

const ajdod = (k, p) =>
  k === 1 ? (erkak(p) ? 'otasi' : 'onasi')
  : k === 2 ? (erkak(p) ? 'bobosi' : 'buvisi')
  : k === 3 ? (erkak(p) ? 'katta bobosi' : 'katta buvisi')
  : `${k}-avlod ajdodi`

const avlod = (k, p) =>
  k === 1 ? (erkak(p) ? "o'g'li" : 'qizi')
  : { 2: 'nabirasi', 3: 'evarasi', 4: 'chevarasi', 5: 'duvarasi' }[k] || `${k}-avlod nasli`

/** Ota-onaning aka-uka/opa-singlisi; ota — bog'lovchi ota yoki ona */
const amaki = (x, ota) => erkak(ota)
  ? (erkak(x) ? 'amaki' : 'amma')
  : (erkak(x) ? "tog'a" : 'xola')

const juft = (p) => (erkak(p) ? 'eri' : 'xotini')

/** Bitta qon-qarindoshlik bo'lagi: up = [Y, …, ajdod], down = [ajdod bolasi, …, X] */
function qon({ up, down }, map) {
  const dy = up.length - 1, dx = down.length
  const y = map[up[0]], x = map[dx ? down[dx - 1] : up[dy]]
  if (!dx) return [ajdod(dy, x)]
  if (!dy) return [avlod(dx, x)]
  if (dy === 1) {
    if (dx === 1) return [akaUka(x, y)]
    if (dx === 2) return ['jiyani']
    return [akaUka(map[down[0]], y), avlod(dx - 1, x)]
  }
  const bosh = dy > 2 ? [ajdod(dy - 2, map[up[dy - 2]])] : []
  const nom = amaki(map[down[0]], map[up[dy - 1]])
  if (dx === 1) return [...bosh, `${nom}si`]
  return [...bosh, `${nom}vachchasi`, ...(dx > 2 ? [avlod(dx - 2, x)] : [])]
}

/** Yo'l boshidagi shaxsga oxiridagi shaxs kim bo'lishi */
function kimi(path, map) {
  // Yo'lni bo'laklarga ajratamiz: nikoh qadami yoki "pastga, keyin tepaga"
  // burilish (umumiy farzand orqali) yangi bo'lak boshlaydi.
  const bolak = []
  let cur = { up: [path[0].id], down: [] }
  for (let i = 1; i < path.length; i++) {
    const { id, dir } = path[i]
    if (dir === 'down') cur.down.push(id)
    else if (dir === 'up' && !cur.down.length) cur.up.push(id)
    else {
      bolak.push(cur)
      if (dir === 'spouse') { bolak.push({ juft: id }); cur = { up: [id], down: [] } }
      else cur = { up: [path[i - 1].id, id], down: [] }
    }
  }
  bolak.push(cur)
  const b = bolak.filter(s => s.juft || s.up.length > 1 || s.down.length)

  const soz = []
  for (let i = 0; i < b.length; i++) {
    const s = b[i], k = b[i + 1]
    if (!s.juft && s.up.length === 1 && s.down.length === 1 && k?.juft) {
      soz.push(erkak(map[k.juft]) ? 'kuyovi' : 'kelini'); i++
    } else if (s.juft && k && !k.juft && k.up.length === 2 && !k.down.length) {
      soz.push(erkak(map[k.up[1]]) ? 'qaynotasi' : 'qaynonasi'); i++
    } else if (s.juft) soz.push(juft(map[s.juft]))
    else soz.push(...qon(s, map))
  }
  return soz.join('ning ')
}

function korinish(lca, path) {
  if (!lca) return { emoji: '💍', color: '#f43f5e' }
  const { depthA, depthB } = lca
  if (!depthA) return { emoji: depthB > 1 ? '👴' : '👪', color: '#7c3aed' }
  if (!depthB) return { emoji: '👶', color: '#059669' }
  if (path.length === 3) return { emoji: '👨‍👩‍👦', color: '#2563eb' }
  if (path.length === 4) return { emoji: '👪', color: '#d97706' }
  if (depthA === 2 && depthB === 2) return { emoji: '🤝', color: '#0891b2' }
  return { emoji: '🔗', color: '#64748b' }
}

const katta = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** Yo'l qadami yozuvi: oldingi odamga bu odam kim bo'ladi */
export const qadamNomi = (dir, p) =>
  dir === 'up' ? ajdod(1, p) : dir === 'down' ? avlod(1, p) : dir === 'spouse' ? juft(p) : ''

/** Odamlarning qisqa ismi; bir xil ismlar familiya bilan ajratiladi */
export function qisqaIsmlar(people) {
  const ism = people.map(p => p.first_name || p.full_name || '')
  return people.map((p, i) =>
    ism.filter(x => x === ism[i]).length > 1 ? (p.full_name || ism[i]) : ism[i])
}

/**
 * a va b munosabati. Bog'lanish topilmasa null.
 *   path — a dan b gacha yo'l;  lca — umumiy ajdod (nikoh orqali bo'lsa yo'q)
 *   ab   — a b ga kim;          ba  — b a ga kim
 */
export function munosabat(a, b, { map, childrenOf }) {
  if (a === b || !map[a] || !map[b]) return null
  const nikoh = spouseIds(map[a]).includes(b) || spouseIds(map[b]).includes(a)
  const blood = nikoh ? null : bloodPath(a, b, map)
  const path = nikoh ? [{ id: a, dir: 'start' }, { id: b, dir: 'spouse' }]
    : blood ? blood.path : anyPath(a, b, map, childrenOf)
  if (!path) return null
  const lca = blood?.lca
  const ab = kimi(reversePath(path), map), ba = kimi(path, map)
  return { path, lca, ab, ba, rel: { label: katta(ab), ...korinish(lca, path) } }
}
