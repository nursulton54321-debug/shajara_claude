/**
 * Oila bo'yicha barcha hisob-kitoblar bitta joyda.
 *
 * Statistika sahifasi ham, shajara kitobi ham (saytda va Telegram botda)
 * shu raqamlardan foydalanadi, shuning uchun ular bir-biridan farq qilmaydi.
 */
import { calcAge, isDead, getCoords, getPlaceLabel, computeGenerations, orderByLineage } from './familyStats'

export const MONTH_NAMES = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const MONTH_SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
const AGE_GROUPS = ['0–9', '10–19', '20–29', '30–39', '40–49', '50–59', '60–69', '70–79', '80+']

const avg = arr => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null

function daysUntil(str) {
  if (!str) return null
  const now = new Date(); now.setHours(0, 0, 0, 0)
  const bd = new Date(str + 'T00:00:00')
  let next = new Date(now.getFullYear(), bd.getMonth(), bd.getDate())
  if (next < now) next = new Date(now.getFullYear() + 1, bd.getMonth(), bd.getDate())
  return Math.round((next - now) / 86400000)
}

export function buildReport(persons) {
  const total = persons.length
  const males = persons.filter(p => p.gender === 'male')
  const females = persons.filter(p => p.gender === 'female')
  const dead = persons.filter(isDead)
  const alive = persons.filter(p => !isDead(p))
  const byId = Object.fromEntries(persons.map(p => [p.id, p]))

  // Avlodlar
  const genMap = total ? computeGenerations(persons) : {}
  const genObj = {}
  persons.forEach(p => {
    const g = genMap[p.id] || 1
    if (!genObj[g]) genObj[g] = { gen: g, name: `${g}-avlod`, male: 0, female: 0, alive: 0, dead: 0, ages: [], _persons: [] }
    const o = genObj[g]
    p.gender === 'male' ? o.male++ : o.female++
    isDead(p) ? o.dead++ : o.alive++
    const a = isDead(p) ? null : calcAge(p.birth_date, null)
    if (a != null && a >= 0) o.ages.push(a)
    o._persons.push(p)
  })
  // Avlod ichidagi tartib daraxtdagidek bo'lsin — aka-uka yonma-yon,
  // juftlar birga. Faqat farzand raqami bo'yicha saralansa, turli
  // oilalarning farzandlari aralashib ketadi.
  const lineage = total ? orderByLineage(persons, genMap) : new Map()
  const genStats = Object.values(genObj).sort((a, b) => a.gen - b.gen).map(g => ({
    ...g, total: g.male + g.female, avgAge: avg(g.ages),
    _persons: lineage.get(g.gen) || g._persons,
  }))

  // Oilalar (er-xotin juftliklari, takrorlarsiz)
  const famSet = new Map()
  persons.forEach(p => (p.families || []).forEach(f => { if (!famSet.has(f.id)) famSet.set(f.id, { ...f, a: p.id }) }))
  const families = [...famSet.values()]

  // Farzandlar soni — ota-ona juftligi bo'yicha
  const kids = {}
  persons.forEach(p => {
    if (!p.father_id && !p.mother_id) return
    const k = `${p.father_id || 0}-${p.mother_id || 0}`
    kids[k] = (kids[k] || 0) + 1
  })
  const kidCounts = Object.values(kids)
  const biggestKey = Object.entries(kids).sort((a, b) => b[1] - a[1])[0]
  let biggestFamily = null
  if (biggestKey) {
    const [f, m] = biggestKey[0].split('-').map(Number)
    const juft = [byId[f], byId[m]].filter(Boolean)
    biggestFamily = {
      names: juft.map(p => p.full_name).join(' va '),
      // Kartada ota-onaning rasmi ko'rinishi uchun shaxslarning o'zi ham kerak
      persons: juft,
      count: biggestKey[1],
    }
  }

  // Yosh piramidasi (tiriklar — joriy yosh)
  const pyramid = AGE_GROUPS.map(g => ({ group: g, male: 0, female: 0 }))
  alive.forEach(p => {
    const a = calcAge(p.birth_date, null)
    if (a == null || a < 0) return
    const i = Math.min(Math.floor(a / 10), 8)
    p.gender === 'male' ? pyramid[i].male-- : pyramid[i].female++
  })
  const pyramidData = [...pyramid].reverse()
  // Ikki tomon bir xil masshtabda bo'lsin
  const pyramidMax = Math.max(1, ...pyramid.flatMap(g => [Math.abs(g.male), Math.abs(g.female)]))

  // Umr davomiyligi (vafot etganlar, ikkala sana ma'lum)
  const lifespans = dead.map(p => ({ p, a: p.birth_date && p.death_date ? calcAge(p.birth_date, p.death_date) : null })).filter(x => x.a != null && x.a >= 0)
  const lifeBuckets = ['<40', '40–49', '50–59', '60–69', '70–79', '80–89', '90+'].map(name => ({ name, count: 0 }))
  lifespans.forEach(({ a }) => {
    const i = a < 40 ? 0 : Math.min(Math.floor(a / 10) - 3, 6)
    lifeBuckets[i].count++
  })
  const longestLived = lifespans.sort((a, b) => b.a - a.a)[0] || null
  const lifeM = avg(lifespans.filter(x => x.p.gender === 'male').map(x => x.a))
  const lifeF = avg(lifespans.filter(x => x.p.gender === 'female').map(x => x.a))

  const aliveAges = alive.map(p => calcAge(p.birth_date, null)).filter(a => a != null && a >= 0)
  const withBirth = alive.filter(p => p.birth_date).sort((a, b) => a.birth_date.localeCompare(b.birth_date))
  const oldest = withBirth[0] || null
  const youngest = withBirth[withBirth.length - 1] || null

  // Tarix: o'n yilliklar bo'yicha tug'ilish va o'sish
  const years = persons.filter(p => p.birth_date).map(p => +p.birth_date.slice(0, 4))
  let decades = [], growth = []
  if (years.length) {
    const from = Math.floor(Math.min(...years) / 10) * 10
    const to = Math.floor(new Date().getFullYear() / 10) * 10
    for (let d = from; d <= to; d += 10) {
      decades.push({
        name: `${d}`,
        label: `${d}–${d + 9}`,
        male: persons.filter(p => p.gender === 'male' && p.birth_date && Math.floor(+p.birth_date.slice(0, 4) / 10) * 10 === d).length,
        female: persons.filter(p => p.gender === 'female' && p.birth_date && Math.floor(+p.birth_date.slice(0, 4) / 10) * 10 === d).length,
      })
      const last = decades[decades.length - 1]
      last.total = last.male + last.female
    }
    let acc = 0
    growth = decades.map(d => {
      acc += d.male + d.female
      const end = d.name === String(to) ? new Date().getFullYear() : +d.name + 9
      const livingThen = persons.filter(p => p.birth_date && +p.birth_date.slice(0, 4) <= end &&
        !(p.death_date && +p.death_date.slice(0, 4) <= end)).length
      return { name: d.name, label: `${end}-yil oxiri`, cumulative: acc, living: livingThen }
    })
  }

  // Oylar bo'yicha tug'ilish
  const months = MONTH_SHORT.map((name, i) => ({ name, full: MONTH_NAMES[i], count: 0 }))
  persons.forEach(p => { if (p.birth_date) months[+p.birth_date.slice(5, 7) - 1].count++ })
  const topMonth = [...months].sort((a, b) => b.count - a.count)[0]

  // To'ylar
  const weddings = families.filter(f => f.wedding_date)
  const wedDecades = {}
  weddings.forEach(f => { const d = Math.floor(+f.wedding_date.slice(0, 4) / 10) * 10; wedDecades[d] = (wedDecades[d] || 0) + 1 })
  // Oraliqdagi bo'sh o'n yilliklar ham 0 bilan ko'rsatiladi — vaqt o'qi buzilmasin
  const wedKeys = Object.keys(wedDecades).map(Number)
  const weddingData = []
  if (wedKeys.length) {
    for (let d = Math.min(...wedKeys); d <= Math.max(...wedKeys); d += 10) {
      weddingData.push({ name: `${d}`, label: `${d}–${d + 9}`, count: wedDecades[d] || 0 })
    }
  }

  // Joylar
  const grouped = {}
  persons.forEach(p => {
    if (!p.birth_place) return
    const coords = getCoords(p.birth_place)
    const label = coords ? getPlaceLabel(p.birth_place) : p.birth_place.trim()
    const key = coords ? coords.join(',') : 'x:' + label.toLowerCase()
    if (!grouped[key]) grouped[key] = { coords, place: label, persons: [] }
    grouped[key].persons.push(p)
  })
  const places = Object.values(grouped).sort((a, b) => b.persons.length - a.persons.length)
  const mapPersons = places.filter(p => p.coords)
  const placeData = places.slice(0, 10).map(p => ({ name: p.place, count: p.persons.length }))

  // Tug'ilgan kunlar
  const upcoming = alive.filter(p => p.birth_date)
    .map(p => ({
      ...p,
      gen: genMap[p.id] || 1,
      age: calcAge(p.birth_date, null) ?? 0,
      month: +p.birth_date.slice(5, 7),
      daysUntil: daysUntil(p.birth_date),
      turns: (calcAge(p.birth_date, null) ?? 0) + (daysUntil(p.birth_date) === 0 ? 0 : 1),
    }))
    .sort((a, b) => a.daysUntil - b.daysUntil)

  return {
    total, males: males.length, females: females.length, alive: alive.length, dead: dead.length,
    maleAlive: males.filter(p => !isDead(p)).length, femaleAlive: females.filter(p => !isDead(p)).length,
    genStats, families, kidCounts, biggestFamily, avgKids: kidCounts.length ? (kidCounts.reduce((a, b) => a + b, 0) / kidCounts.length).toFixed(1) : null,
    pyramidData, pyramidMax, lifeBuckets, lifespans, longestLived, lifeM, lifeF, avgLife: avg(lifespans.map(x => x.a)),
    avgAge: avg(aliveAges), aliveAgesCount: aliveAges.length, oldest, youngest,
    decades, growth, months, topMonth, weddingData,
    places, mapPersons, placeData, upcoming, genMap,
    withBirthCount: years.length,
  }
}

/** Shajara kitobi (exportFamilyPDF) kutadigan ko'rinish. */
export function bookData(persons, S = buildReport(persons)) {
  return {
    persons,
    genStats: S.genStats,
    stats: { total: S.total, male: S.males, female: S.females, alive: S.alive, deceased: S.dead },
    report: {
      decades: S.decades, pyramid: S.pyramidData, lifeBuckets: S.lifeBuckets,
      months: S.months, topMonth: S.topMonth, places: S.placeData,
      familiesCount: S.families.length, avgKids: S.avgKids, biggestFamily: S.biggestFamily,
      oldest: S.oldest, youngest: S.youngest, longestLived: S.longestLived,
      avgAge: S.avgAge, avgLife: S.avgLife, lifeM: S.lifeM, lifeF: S.lifeF,
    },
  }
}

/** Voqealar ro'yxatini shaxslar bo'yicha guruhlaydi (sana tartibida). */
export function groupEvents(rows) {
  const out = {}
  rows.forEach(ev => { (out[ev.person] ||= []).push(ev) })
  Object.values(out).forEach(list =>
    list.sort((a, b) => (a.date || '').localeCompare(b.date || '')))
  return out
}
