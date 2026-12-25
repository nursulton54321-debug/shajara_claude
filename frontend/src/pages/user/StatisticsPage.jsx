import { useEffect, useState, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPersons, exportBackup } from '../../api/persons'
import toast from 'react-hot-toast'
import { fmtDate } from '../../utils/date'
import { SkeletonBlock } from '../../components/Skeleton'
import logger from '../../utils/logger'
import ErrorCard from '../../components/ErrorCard'
import AnimCount from '../../components/AnimCount'
import LeafletMap from '../../components/charts/LeafletMap'
import { fs, C, useChartTheme, Panel, KpiTile, ChartTip, LegendRow, Donut, EmptyState , SegLabel } from '../../components/charts/ChartKit'
import { calcAge, isDead, getCoords, getPlaceLabel, computeGenerations, orderByLineage } from '../../utils/familyStats'
import BirthdayBoard from '../../components/charts/BirthdayBoard'
import PhotoOrIcon from '../../components/PhotoOrIcon'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList, CartesianGrid,
  AreaChart, Area, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts'
import { FAMILY_TITLE } from '../../utils/family'

const MONTH_NAMES = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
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

const TABS = [
  { id: 'overview', label: 'Umumiy', icon: '📋' },
  { id: 'generations', label: 'Avlodlar', icon: '🌳' },
  { id: 'age', label: 'Yosh va umr', icon: '⏳' },
  { id: 'time', label: 'Tarix', icon: '📈' },
  { id: 'map', label: 'Xarita', icon: '🗺️' },
  { id: 'birthdays', label: "Tug'ilgan kunlar", icon: '🎂' },
]

/**
 * "Qiziqarli faktlar" kartasidagi rasm.
 *
 * Fakt shaxs haqida bo'lsa — bazadagi surati (yo'q bo'lsa jinsga mos
 * ikonka), oila haqida bo'lsa — er-xotinning ikkala surati ustma-ust,
 * oy yoki joy haqida bo'lsa — oddiy belgisi.
 */
function FaktRasm({ people, icon, color, t }) {
  const list = (people || []).filter(Boolean)
  const doira = (o) => ({
    width: o, height: o, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    border: `2px solid ${color}`, background: color + '1f', fontSize: fs(o * 0.5),
  })

  if (list.length === 0) {
    return <span style={{ ...doira(44), borderStyle: 'dashed', fontSize: fs(22) }}>{icon}</span>
  }
  if (list.length === 1) {
    return <span style={doira(44)}><PhotoOrIcon person={list[0]} /></span>
  }
  return (
    <span style={{ display: 'flex', flexShrink: 0 }}>
      {list.slice(0, 2).map((p, i) => (
        <span key={p.id} title={p.full_name} style={{
          ...doira(38), marginLeft: i ? -12 : 0,
          boxShadow: `0 0 0 2px ${t.sunken}`, zIndex: 2 - i,
        }}>
          <PhotoOrIcon person={p} />
        </span>
      ))}
    </span>
  )
}

// ══════════════════════════════════════════════════════════════════
export default function StatisticsPage() {
  const [persons, setPersons] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState(null)
  const [activeTab, setActiveTab] = useState('overview')
  const [pdfLoading, setPdfLoading] = useState(false)
  const [sheetLoading, setSheetLoading] = useState(null)   // 'a4' | 'a3' | null
  const [zipLoading, setZipLoading] = useState(false)
  const navigate = useNavigate()
  const t = useChartTheme()

  const loadData = useCallback(async () => {
    setLoading(true); setLoadErr(null)
    try {
      const r = await getPersons({ page_size: 10000 })
      setPersons(Array.isArray(r.data) ? r.data : (r.data?.results || []))
    } catch {
      setLoadErr("Statistika ma'lumotlarini yuklashda xato yuz berdi")
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { loadData() }, [loadData])

  // ── Barcha hisob-kitoblar bitta joyda ──────────────────────────
  const S = useMemo(() => {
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
  }, [persons])

  const handleExportPDF = async () => {
    // Ikki marta bosilsa ikkita kitob tuzilib ketmasin
    if (pdfLoading) return
    setPdfLoading(true)
    const tid = toast.loading('📖 Shajara kitobi tayyorlanmoqda...')
    try {
      const { exportFamilyPDF } = await import('../../utils/exportPDF.js')

      // Hayot voqealari — kitobdagi "hayot yo'li" qatori uchun
      let events = {}
      try {
        const { getReminders } = await import('../../api/reminders')
        const r = await getReminders({ active: 'true' })
        const rows = Array.isArray(r.data) ? r.data : (r.data?.results || [])
        rows.forEach(ev => {
          if (!events[ev.person]) events[ev.person] = []
          events[ev.person].push(ev)
        })
        Object.values(events).forEach(list =>
          list.sort((a, b) => (a.date || '').localeCompare(b.date || '')))
      } catch { /* voqealarsiz ham kitob tuziladi */ }

      await exportFamilyPDF({
        persons, genStats: S.genStats, events,
        title: FAMILY_TITLE,
        stats: { total: S.total, male: S.males, female: S.females, alive: S.alive, deceased: S.dead },
        // Kitobdagi "Raqamlarda shajara" bo'limi — sahifadagi diagrammalar bilan bir manbadan
        report: {
          decades: S.decades,
          pyramid: S.pyramidData,
          lifeBuckets: S.lifeBuckets,
          months: S.months,
          topMonth: S.topMonth,
          places: S.placeData,
          familiesCount: S.families.length,
          avgKids: S.avgKids,
          biggestFamily: S.biggestFamily,
          oldest: S.oldest,
          youngest: S.youngest,
          longestLived: S.longestLived,
          avgAge: S.avgAge,
          avgLife: S.avgLife,
          lifeM: S.lifeM,
          lifeF: S.lifeF,
        },
        onProgress: (bosqich, qilingan, jami) => {
          const matn = bosqich === 'photos'
            ? `🖼 Suratlar yuklanmoqda ${qilingan}/${jami}`
            : `📖 Kitob tuzilmoqda ${qilingan}/${jami}`
          toast.loading(matn, { id: tid })
        },
      })
      toast.success('📖 Shajara kitobi yuklandi!', { id: tid })
    } catch (e) {
      logger.error('PDF export xatosi:', e)
      toast.error('❌ Kitob tuzilmadi: ' + (e?.message || e), { id: tid })
    } finally {
      setPdfLoading(false)
    }
  }

  // Butun shajara bitta varaqda: ism, familiya bosh harfi, sanalar, yosh
  const handleExportSheet = async (format) => {
    if (sheetLoading) return
    setSheetLoading(format)
    const nomi = format.toUpperCase()
    const tid = toast.loading(`🌳 ${nomi} shajara tayyorlanmoqda...`)
    try {
      const { exportTreeSheet } = await import('../../utils/treeSheetPDF.js')
      const { namePt } = exportTreeSheet({ persons, title: FAMILY_TITLE, format })
      // 6 pt dan mayda yozuvni qog'ozda o'qish qiyin
      const mayda = namePt < 6
      toast.success(mayda && format === 'a4'
        ? "🌳 A4 yuklandi. Yozuv mayda chiqdi, A3 qulayroq bo'ladi"
        : `🌳 ${nomi} shajara yuklandi!`, { id: tid })
    } catch (e) {
      logger.error('Bir varaqli shajara xatosi:', e)
      toast.error('❌ Shajara tuzilmadi: ' + (e?.message || e), { id: tid })
    } finally {
      setSheetLoading(null)
    }
  }

  const handleExportBackup = async () => {
    setZipLoading(true)
    const tid = toast.loading('📦 Zahira nusxa tayyorlanmoqda...')
    try {
      const res = await exportBackup()
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/zip' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `shajara-backup-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('✅ Zahira nusxa yuklandi!', { id: tid })
    } catch {
      toast.error('❌ ZIP xatosi', { id: tid })
    } finally {
      setZipLoading(false)
    }
  }

  if (loadErr) return <div style={{ padding: 24 }}><ErrorCard message={loadErr} onRetry={loadData} /></div>

  if (loading) return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SkeletonBlock height={120} radius={20} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 14 }}>
        {[0, 1, 2, 3].map(i => <SkeletonBlock key={i} height={110} radius={18} />)}
      </div>
      <SkeletonBlock height={300} radius={20} />
    </div>
  )

  const axis = { tick: { fontSize: t.tick, fill: t.muted }, tickLine: false, axisLine: false }
  const grid = <CartesianGrid strokeDasharray="3 3" stroke={t.grid} vertical={false} />
  const cursor = { fill: t.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(99,102,241,0.06)' }
  const pct = (a, b) => (b ? Math.round(a / b * 100) : 0)

  return (
    <div style={{ minHeight: '100%', background: t.page, paddingBottom: 90 }}>
      <style>{`
        .st-grid-2 { display:grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap:18px; }
        .st-grid-3 { display:grid; grid-template-columns: repeat(auto-fit, minmax(min(330px,100%),1fr)); gap:16px; }
        .st-kpis { display:grid; grid-template-columns: repeat(auto-fit, minmax(196px, 1fr)); gap:12px; }
        .st-tabs::-webkit-scrollbar { display:none; }
        @media (max-width: 900px)  { .st-grid-2 { grid-template-columns: 1fr; } }
        @media (max-width: 640px) {
          .st-hero { padding: 18px 14px !important; }
          .st-body { padding: 12px 10px !important; gap: 14px !important; }
          .st-kpis { grid-template-columns: 1fr 1fr; gap: 10px; }
          .st-hero h1 { font-size: calc(22px * var(--fs, 1)) !important; }
          .st-tabs-qator { padding: 8px 10px 2px !important; }
          .st-tabs { gap: 2px !important; padding: 4px !important; overflow: visible !important; }
          .st-tabs button { flex: 1 1 0 !important; min-width: 0; flex-direction: column; gap: 3px !important;
            justify-content: flex-start !important; padding: 7px 1px !important; white-space: normal !important; }
          .st-tab-lbl { font-size: calc(10.5px * var(--fs, 1)) !important; font-weight: 700 !important; line-height: 1.15; }
        }
      `}</style>

      {/* ══════ HERO ══════ */}
      <div className="st-hero" style={{
        background: 'linear-gradient(135deg,#4338ca 0%,#6d28d9 55%,#7c3aed 100%)',
        padding: '26px 26px 22px', color: 'white', position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', top: -70, right: -50, width: 220, height: 220, borderRadius: '50%', background: 'rgba(255,255,255,0.07)' }} />
        <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16, justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: fs(13), opacity: 0.75, letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 700 }}>Tahlil va vizualizatsiya</div>
            <h1 style={{ fontSize: fs(30), fontWeight: 900, letterSpacing: '-0.5px', margin: '4px 0' }}>📊 Shajara statistikasi</h1>
            <div style={{ fontSize: fs(15), opacity: 0.85 }}>
              <b><AnimCount to={S.total} /></b> ta shaxs · <b>{S.genStats.length}</b> ta avlod · <b>{S.families.length}</b> ta oila
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {[
              { onClick: handleExportPDF, busy: pdfLoading, icon: '📖', label: 'Shajara kitobi' },
              { onClick: () => handleExportSheet('a4'), busy: sheetLoading === 'a4', icon: '🌳', label: 'Bir varaqda (A4)' },
              { onClick: () => handleExportSheet('a3'), busy: sheetLoading === 'a3', icon: '🌳', label: 'Bir varaqda (A3)' },
              { onClick: handleExportBackup, busy: zipLoading, icon: '📦', label: 'Zahira (ZIP)' },
            ].map(b => (
              <button key={b.label} onClick={b.onClick} disabled={b.busy} style={{
                padding: '11px 18px', borderRadius: 12, border: '1.5px solid rgba(255,255,255,0.3)', cursor: 'pointer',
                background: 'rgba(255,255,255,0.14)', color: 'white', fontSize: fs(14), fontWeight: 700,
                opacity: b.busy ? 0.6 : 1, backdropFilter: 'blur(4px)',
              }}>{b.busy ? '⏳' : b.icon} {b.label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* ══════ TABS ══════ */}
      <div className="st-tabs-qator" style={{ position: 'sticky', top: 0, zIndex: 20, background: t.page, padding: '12px 20px 4px' }}>
        <div className="st-tabs" role="tablist" style={{
          display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none',
          background: t.surface, borderRadius: 16, padding: 6, border: `1px solid ${t.border}`,
        }}>
          {TABS.map(tab => {
            const on = activeTab === tab.id
            return (
              <button key={tab.id} role="tab" aria-selected={on} onClick={() => setActiveTab(tab.id)} style={{
                flex: '1 0 auto', padding: '11px 16px', borderRadius: 12, border: 'none', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, whiteSpace: 'nowrap',
                background: on ? 'linear-gradient(135deg,#4f46e5,#7c3aed)' : 'transparent',
                color: on ? 'white' : t.muted, boxShadow: on ? '0 4px 14px rgba(79,70,229,0.35)' : 'none',
              }}>
                <span style={{ fontSize: fs(18) }}>{tab.icon}</span>
                <span className="st-tab-lbl" style={{ fontSize: fs(14.5), fontWeight: 800 }}>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="st-body" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {S.total === 0 ? (
          <Panel><EmptyState icon="🌱" title="Hali ma'lumot yo'q" text="Shaxslar qo'shilgach, bu yerda statistika paydo bo'ladi." /></Panel>
        ) : (
          <>
            {/* ═════════════ UMUMIY ═════════════ */}
            {activeTab === 'overview' && (
              <>
                <div className="faqat-telefon bolim-nomi">Asosiy ko'rsatkichlar</div>
                <div className="st-kpis">
                  <KpiTile icon="👥" label="Jami shaxslar" value={S.total} hint={`${S.withBirthCount} tasida tug'ilgan sana bor`} color={C.accent} />
                  <KpiTile icon="🌳" label="Avlodlar" value={S.genStats.length} hint={S.genStats.length ? `Eng kattasi: ${[...S.genStats].sort((a, b) => b.total - a.total)[0].name}` : null} color="#7c3aed" />
                  <KpiTile icon="💍" label="Oilalar" value={S.families.length} hint={S.avgKids ? `O'rtacha ${S.avgKids} farzand` : null} color={C.female} />
                  <KpiTile icon="💚" label="Tirik" value={S.alive} hint={`${pct(S.alive, S.total)}% · 🕯️ ${S.dead} vafot etgan`} color={C.alive} />
                  <KpiTile icon="🎂" label="O'rtacha yosh" value={S.avgAge} suffix="yosh" hint={S.aliveAgesCount ? `${S.aliveAgesCount} ta tirik a'zo bo'yicha` : "Sana kiritilmagan"} color={C.amber} />
                  <KpiTile icon="⏳" label="O'rtacha umr" value={S.avgLife} suffix="yil" hint={S.lifespans.length ? `${S.lifespans.length} ta marhum bo'yicha` : "Vafot sanalari yo'q"} color={C.dead} />
                </div>

                <div className="faqat-telefon bolim-nomi">Oila tarkibi</div>
                <div className="st-grid-2">
                  <Panel title="Jins nisbati" subtitle="Erkak va ayol a'zolar ulushi" icon="👫">
                    <Donut centerLabel="shaxs" data={[
                      { name: 'Erkaklar', value: S.males, color: C.male },
                      { name: 'Ayollar', value: S.females, color: C.female },
                    ]} />
                  </Panel>
                  <Panel title="Hayot holati" subtitle="Tirik va vafot etgan a'zolar" icon="💚">
                    <Donut centerLabel="shaxs" data={[
                      { name: 'Tirik', value: S.alive, color: C.alive },
                      { name: 'Vafot etgan', value: S.dead, color: C.dead },
                    ]} />
                  </Panel>
                </div>

                <Panel title="Avlodlar tarkibi" subtitle="Har bir avlodda nechta erkak va ayol bor" icon="🌳">
                  <ResponsiveContainer width="100%" height={t.telefon ? S.genStats.length * 38 + 30 : Math.max(220, S.genStats.length * 52)}>
                    <BarChart data={S.genStats} layout="vertical" margin={{ top: 4, right: 40, left: 4, bottom: 0 }} barCategoryGap="22%">
                      <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} {...axis} />
                      <YAxis type="category" dataKey="name" width={t.telefon ? 58 : 84} {...axis} tick={{ ...axis.tick, fontWeight: 700, fill: t.text }} />
                      <Tooltip cursor={cursor} content={<ChartTip />} />
                      <Bar dataKey="male" name="Erkak" stackId="g" fill={C.male} stroke={t.surface} strokeWidth={2}>
                        <LabelList dataKey="male" content={<SegLabel />} />
                      </Bar>
                      <Bar dataKey="female" name="Ayol" stackId="g" fill={C.female} stroke={t.surface} strokeWidth={2} radius={[0, 6, 6, 0]}>
                        <LabelList dataKey="female" content={<SegLabel />} />
                        <LabelList dataKey="total" position="right" style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <LegendRow items={[{ label: 'Erkak', color: C.male, value: S.males }, { label: 'Ayol', color: C.female, value: S.females }]} />
                </Panel>

                <div className="faqat-telefon bolim-nomi">Faktlar</div>
                <Panel title="Qiziqarli faktlar" subtitle="Ma'lumotlardan avtomatik topilgan" icon="💡">
                  {/*
                    Kartaning tuzilishi hamma faktda bir xil: yuqorida fakt nomi,
                    pastida rasm va shaxs. Ilgari nom rasmning yonida turardi va
                    uzun nom ikki qatorga bo'linib, kartalar turli balandlikda
                    chiqardi.
                  */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(252px,1fr))', gap: 12 }}>
                    {[
                      S.oldest && { i: '👴', k: 'Eng keksa tirik a\'zo', v: S.oldest.full_name, s: `${calcAge(S.oldest.birth_date, null)} yosh`, id: S.oldest.id, people: [S.oldest], color: C.sky },
                      S.youngest && { i: '👶', k: 'Eng yosh a\'zo', v: S.youngest.full_name, s: `${calcAge(S.youngest.birth_date, null)} yosh · ${fmtDate(S.youngest.birth_date)}`, id: S.youngest.id, people: [S.youngest], color: C.alive },
                      S.longestLived && { i: '🕊️', k: 'Eng uzoq umr ko\'rgan', v: S.longestLived.p.full_name, s: `${S.longestLived.a} yil umr ko'rgan`, id: S.longestLived.p.id, people: [S.longestLived.p], color: C.dead },
                      S.biggestFamily && { i: '👨‍👩‍👧‍👦', k: 'Eng ko\'p farzandli oila', v: S.biggestFamily.names || '—', s: `${S.biggestFamily.count} ta farzand`, people: S.biggestFamily.persons, color: C.female },
                      S.topMonth?.count > 0 && { i: '📅', k: "Eng ko'p tug'ilgan oy", v: S.topMonth.full, s: `${S.topMonth.count} ta a'zo`, color: C.accent },
                      S.places[0] && { i: '📍', k: "Eng ko'p tug'ilgan joy", v: S.places[0].place, s: `${S.places[0].persons.length} ta a'zo`, color: C.amber },
                    ].filter(Boolean).map(f => (
                      <div key={f.k} onClick={f.id ? () => navigate(`/persons/${f.id}`) : undefined} style={{
                        display: 'flex', flexDirection: 'column', gap: 10, padding: '13px 15px', borderRadius: 14,
                        background: t.sunken, border: `1px solid ${t.border}`, cursor: f.id ? 'pointer' : 'default',
                      }}>
                        <div style={{
                          fontSize: fs(11.5), color: t.muted, fontWeight: 800,
                          letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.3,
                        }}>{f.k}</div>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                          <FaktRasm people={f.people} icon={f.i} color={f.color} t={t} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: fs(14.5), color: t.text, fontWeight: 800, lineHeight: 1.3, overflowWrap: 'break-word' }}>{f.v}</div>
                            <div style={{ fontSize: fs(12.5), color: t.muted, marginTop: 2 }}>{f.s}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Panel>
              </>
            )}

            {/* ═════════════ AVLODLAR ═════════════ */}
            {activeTab === 'generations' && (
              <>
                <div className="faqat-telefon bolim-nomi">Umumiy ko'rinish</div>
                <Panel title="Avlodlar bo'yicha a'zolar" subtitle="Ustun — avloddagi shaxslar soni, erkak va ayolga ajratilgan" icon="🌳">
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={S.genStats} margin={{ top: 26, right: t.telefon ? 0 : 8, left: t.telefon ? 0 : -8, bottom: 0 }} barCategoryGap="28%">
                      {grid}
                      <XAxis dataKey="name" {...axis} tick={{ ...axis.tick, fontWeight: 700 }} />
                      <YAxis allowDecimals={false} hide={t.telefon} {...axis} />
                      <Tooltip cursor={cursor} content={<ChartTip />} />
                      <Bar dataKey="male" name="Erkak" stackId="g" fill={C.male} stroke={t.surface} strokeWidth={2}>
                        <LabelList dataKey="male" content={<SegLabel />} />
                      </Bar>
                      <Bar dataKey="female" name="Ayol" stackId="g" fill={C.female} stroke={t.surface} strokeWidth={2} radius={[6, 6, 0, 0]}>
                        <LabelList dataKey="female" content={<SegLabel />} />
                        <LabelList dataKey="total" position="top" style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <LegendRow items={[{ label: 'Erkak', color: C.male }, { label: 'Ayol', color: C.female }]} />
                </Panel>

                <div className="faqat-telefon bolim-nomi">Har bir avlod alohida</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))', gap: 14 }}>
                  {S.genStats.map(g => (
                    <div key={g.gen} style={{ background: t.surface, borderRadius: 18, padding: 18, border: `1px solid ${t.border}` }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                        <div style={{
                          width: 46, height: 46, borderRadius: 14, color: 'white', fontSize: fs(19), fontWeight: 900,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: `linear-gradient(135deg,hsl(${230 + g.gen * 25},70%,58%),hsl(${250 + g.gen * 25},70%,45%))`,
                        }}>{g.gen}</div>
                        <div>
                          <div style={{ fontSize: fs(17), fontWeight: 800, color: t.text }}>{g.name}</div>
                          <div style={{ fontSize: fs(13.5), color: t.muted }}>{g.total} ta shaxs{g.avgAge != null ? ` · o'rtacha ${g.avgAge} yosh` : ''}</div>
                        </div>
                      </div>
                      {[
                        { l: 'Erkak', v: g.male, c: C.male },
                        { l: 'Ayol', v: g.female, c: C.female },
                        { l: 'Tirik', v: g.alive, c: C.alive },
                        { l: 'Vafot etgan', v: g.dead, c: C.dead },
                      ].map(r => (
                        <div key={r.l} style={{ marginBottom: 9 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: fs(13.5), color: t.text, fontWeight: 600, marginBottom: 4 }}>
                            <span>{r.l}</span><span><b>{r.v}</b> <span style={{ color: t.muted }}>· {pct(r.v, g.total)}%</span></span>
                          </div>
                          <div style={{ height: 7, borderRadius: 4, background: t.grid, overflow: 'hidden' }}>
                            <div style={{ width: `${pct(r.v, g.total)}%`, height: '100%', background: r.c, borderRadius: 4, transition: 'width .6s' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* ═════════════ YOSH VA UMR ═════════════ */}
            {activeTab === 'age' && (
              <>
                <div className="faqat-telefon bolim-nomi">O'rtacha ko'rsatkichlar</div>
                <div className="st-kpis">
                  <KpiTile icon="🎂" label="O'rtacha yosh" value={S.avgAge} suffix="yosh" hint="Tirik a'zolar" color={C.amber} />
                  <KpiTile icon="⏳" label="O'rtacha umr" value={S.avgLife} suffix="yil" hint="Vafot etganlar" color={C.dead} />
                  <KpiTile icon="👨" label="Erkaklar umri" value={S.lifeM} suffix="yil" hint="O'rtacha" color={C.male} />
                  <KpiTile icon="👩" label="Ayollar umri" value={S.lifeF} suffix="yil" hint="O'rtacha" color={C.female} />
                </div>

                <div className="faqat-telefon bolim-nomi">Yosh taqsimoti</div>
                <div className="st-grid-2">
                  <Panel title="Yosh piramidasi" subtitle="Tirik a'zolar: chapda erkaklar, o'ngda ayollar" icon="📊">
                    {S.aliveAgesCount === 0 ? <EmptyState icon="📅" title="Tug'ilgan sanalar yo'q" /> : (
                      <>
                        <ResponsiveContainer width="100%" height={t.telefon ? 260 : 340}>
                          <BarChart data={S.pyramidData} layout="vertical" stackOffset="sign" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap="14%">
                            <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
                            <XAxis type="number" allowDecimals={false} tickFormatter={v => Math.abs(v)} {...axis}
                              domain={[-S.pyramidMax, S.pyramidMax]} ticks={[-S.pyramidMax, 0, S.pyramidMax]} />
                            <YAxis type="category" dataKey="group" width={t.telefon ? 44 : 58} {...axis} />
                            <Tooltip cursor={cursor} content={<ChartTip labelFormatter={l => `${l} yosh`} />} />
                            <Bar dataKey="male" name="Erkak" stackId="p" fill={C.male} radius={[0, 6, 6, 0]}>
                              <LabelList dataKey="male" content={<SegLabel />} />
                            </Bar>
                            <Bar dataKey="female" name="Ayol" stackId="p" fill={C.female} radius={[0, 6, 6, 0]}>
                              <LabelList dataKey="female" content={<SegLabel />} />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                        <LegendRow items={[{ label: 'Erkak', color: C.male, value: S.maleAlive }, { label: 'Ayol', color: C.female, value: S.femaleAlive }]} />
                      </>
                    )}
                  </Panel>

                  <Panel title="Umr davomiyligi" subtitle="Vafot etganlar necha yoshda olamdan o'tgan" icon="🕊️">
                    {S.lifespans.length === 0 ? <EmptyState icon="🕊️" title="Ma'lumot yo'q" text="Vafot etganlarning tug'ilgan va vafot sanalari kiritilsa, taqsimot shu yerda ko'rinadi." /> : (
                      <ResponsiveContainer width="100%" height={t.telefon ? 180 : 340}>
                        <BarChart data={S.lifeBuckets} margin={{ top: 26, right: t.telefon ? 0 : 8, left: t.telefon ? 0 : -12, bottom: 0 }} barCategoryGap="22%">
                          {grid}
                          <XAxis dataKey="name" {...axis} interval={0} />
                          <YAxis allowDecimals={false} hide={t.telefon} domain={t.telefon ? [0, 'dataMax'] : undefined} {...axis} />
                          <Tooltip cursor={cursor} content={<ChartTip labelFormatter={l => `${l} yosh`} />} />
                          <Bar dataKey="count" name="Marhumlar" fill="#64748b" radius={[6, 6, 0, 0]}>
                            <LabelList dataKey="count" position="top" formatter={v => v || ''} style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </Panel>
                </div>

                <div className="faqat-telefon bolim-nomi">Rekordchilar</div>
                <div className="st-grid-3">
                  {[
                    { e: '👴', l: 'Eng keksa tirik a\'zo', p: S.oldest, c: C.amber },
                    { e: '👶', l: 'Eng yosh a\'zo', p: S.youngest, c: C.alive },
                    { e: '🕊️', l: "Eng uzoq umr ko'rgan", p: S.longestLived?.p, c: '#64748b', age: S.longestLived?.a },
                  ].map(card => (
                    <div key={card.l} onClick={card.p ? () => navigate(`/persons/${card.p.id}`) : undefined} style={{
                      background: t.surface, borderRadius: 18, padding: 18, border: `1px solid ${t.border}`,
                      display: 'flex', alignItems: 'center', gap: 14, cursor: card.p ? 'pointer' : 'default',
                    }}>
                      <div style={{
                        width: 58, height: 58, borderRadius: 16, overflow: 'hidden', flexShrink: 0, fontSize: fs(28),
                        display: 'flex', alignItems: 'center', justifyContent: 'center', background: card.c + '22', border: `2px solid ${card.c}`,
                      }}>
                        <PhotoOrIcon person={card.p} src={card.p?.photo_url} fallback={card.e} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: fs(12.5), color: t.muted, fontWeight: 700 }}>{card.l}</div>
                        {/* To'liq ism qirqilmasin — kerak bo'lsa ikkinchi qatorga o'tsin */}
                        <div style={{
                          fontSize: fs(15), color: t.text, fontWeight: 800, lineHeight: 1.3,
                          overflowWrap: 'break-word', wordBreak: 'normal', hyphens: 'auto',
                        }}>{card.p?.full_name || '—'}</div>
                        {card.p?.birth_date && <div style={{ fontSize: fs(13), color: t.muted }}>{card.p.birth_date.slice(0, 4)}-yil</div>}
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: fs(30), fontWeight: 900, color: t.text, lineHeight: 1 }}>
                          {card.age ?? (card.p ? calcAge(card.p.birth_date, null) : '—')}
                        </div>
                        <div style={{ fontSize: fs(12.5), color: t.muted }}>{card.age != null ? 'yil' : 'yosh'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* ═════════════ TARIX ═════════════ */}
            {activeTab === 'time' && (
              <>
                {S.decades.length === 0 ? (
                  <Panel><EmptyState icon="📅" title="Tug'ilgan sanalar kiritilmagan" text="Shaxslarga tug'ilgan sana qo'shilsa, oilaning o'sish tarixi shu yerda chiziladi." /></Panel>
                ) : (
                  <>
                    <div className="faqat-telefon bolim-nomi">O'sish</div>
                    <Panel title="Oilaning o'sishi" subtitle="Har o'n yillik oxirida shajarada qayd etilgan va o'sha paytda hayot bo'lgan a'zolar" icon="📈">
                      <ResponsiveContainer width="100%" height={t.telefon ? 250 : 330}>
                        <AreaChart data={S.growth} margin={{ top: 26, right: 16, left: t.telefon ? -30 : -8, bottom: 14 }}>
                          <defs>
                            <linearGradient id="gCum" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={C.accent} stopOpacity={0.35} />
                              <stop offset="100%" stopColor={C.accent} stopOpacity={0.02} />
                            </linearGradient>
                            <linearGradient id="gLiv" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={C.alive} stopOpacity={0.35} />
                              <stop offset="100%" stopColor={C.alive} stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          {grid}
                          <XAxis dataKey="name" {...axis} />
                          <YAxis allowDecimals={false} {...axis} />
                          <Tooltip content={<ChartTip labelFormatter={(l, p) => p?.[0]?.payload?.label || l} />} />
                          {/*
                            Har bir o'n yillik ustidagi raqam ko'rinib tursin —
                            ilgari qiymatni faqat sichqonchani olib borib bilish
                            mumkin edi, bosma nusxada esa umuman ko'rinmasdi.
                            Jami — nuqtadan yuqorida, hayot bo'lganlar — pastida,
                            shunda ikkisi teng bo'lganda ham ustma-ust tushmaydi.
                          */}
                          <Area type="monotone" dataKey="cumulative" name="Jami tug'ilgan" stroke={C.accent} strokeWidth={2.5} fill="url(#gCum)" dot={{ r: 4, fill: C.accent, stroke: t.surface, strokeWidth: 2 }}>
                            <LabelList dataKey="cumulative" position="top" offset={10}
                              style={{ fontSize: t.tick - 1, fontWeight: 800, fill: C.accent }} />
                          </Area>
                          <Area type="monotone" dataKey="living" name="Hayot bo'lgan" stroke={C.alive} strokeWidth={2.5} fill="url(#gLiv)" dot={{ r: 4, fill: C.alive, stroke: t.surface, strokeWidth: 2 }}>
                            <LabelList dataKey={d => d.living === d.cumulative ? '' : d.living} position="bottom" offset={10}
                              style={{ fontSize: t.tick - 1, fontWeight: 800, fill: C.alive }} />
                          </Area>
                        </AreaChart>
                      </ResponsiveContainer>
                      <LegendRow items={[{ label: "Jami tug'ilgan", color: C.accent }, { label: "O'sha paytda hayot bo'lgan", color: C.alive }]} />
                    </Panel>

                    <div className="faqat-telefon bolim-nomi">Tug'ilishlar</div>
                    <div className="st-grid-2">
                      <Panel title="O'n yilliklar bo'yicha tug'ilish" subtitle="Qaysi davrlarda nechta farzand dunyoga kelgan" icon="👶">
                        <ResponsiveContainer width="100%" height={300}>
                          <BarChart data={S.decades} margin={{ top: 24, right: t.telefon ? 0 : 6, left: t.telefon ? 0 : -14, bottom: 0 }} barCategoryGap="20%">
                            {grid}
                            <XAxis dataKey="name" {...axis} interval="preserveStartEnd" minTickGap={t.telefon ? 1 : 5}
                              tickFormatter={v => t.telefon ? v : `${v}-lar`} />
                            <YAxis allowDecimals={false} hide={t.telefon} {...axis} />
                            <Tooltip cursor={cursor} content={<ChartTip labelFormatter={(l, p) => p?.[0]?.payload?.label || l} />} />
                            <Bar dataKey="male" name="O'g'il" stackId="d" fill={C.male} stroke={t.surface} strokeWidth={2}>
                              <LabelList dataKey="male" content={<SegLabel />} />
                            </Bar>
                            <Bar dataKey="female" name="Qiz" stackId="d" fill={C.female} stroke={t.surface} strokeWidth={2} radius={[5, 5, 0, 0]}>
                              <LabelList dataKey="female" content={<SegLabel />} />
                              <LabelList dataKey="total" position="top" formatter={v => v || ''} style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                        <LegendRow items={[{ label: "O'g'il", color: C.male }, { label: 'Qiz', color: C.female }]} />
                      </Panel>

                      <Panel title="Tug'ilgan oylar" subtitle="Yil davomida tug'ilgan kunlar taqsimoti" icon="🗓️">
                        {t.telefon ? (
                          <ResponsiveContainer width="100%" height={170}>
                            <BarChart data={S.months} margin={{ top: 22, right: 0, left: 0, bottom: 0 }} barCategoryGap="18%">
                              <XAxis dataKey="name" {...axis} interval={0} tick={{ ...axis.tick, fontSize: 10.5 }} />
                              <YAxis hide allowDecimals={false} />
                              <Tooltip cursor={cursor} content={<ChartTip labelFormatter={(l, p) => p?.[0]?.payload?.full || l} />} />
                              <Bar dataKey="count" name="Tug'ilganlar" fill={C.amber} radius={[5, 5, 0, 0]}>
                                <LabelList dataKey="count" position="top" formatter={v => v || ''} style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        ) : (
                        <ResponsiveContainer width="100%" height={300}>
                          <RadarChart data={S.months} outerRadius="74%">
                            <PolarGrid stroke={t.border} />
                            <PolarAngleAxis dataKey="name" tick={{ fontSize: t.tick, fill: t.text, fontWeight: 600 }} />
                            <PolarRadiusAxis tick={false} axisLine={false} allowDecimals={false} />
                            <Tooltip content={<ChartTip labelFormatter={(l, p) => p?.[0]?.payload?.full || l} />} />
                            <Radar dataKey="count" name="Tug'ilganlar" stroke={C.amber} strokeWidth={2.5} fill={C.amber} fillOpacity={0.3}
                              dot={{ r: 4, fill: C.amber, stroke: t.surface, strokeWidth: 2 }} />
                          </RadarChart>
                        </ResponsiveContainer>
                        )}
                        {S.topMonth?.count > 0 && (
                          <div style={{ textAlign: 'center', fontSize: fs(14), color: t.muted }}>
                            Eng ko'p: <b style={{ color: t.text }}>{S.topMonth.full}</b> — {S.topMonth.count} ta a'zo
                          </div>
                        )}
                      </Panel>
                    </div>

                    {S.weddingData.length > 0 && <div className="faqat-telefon bolim-nomi">Nikohlar</div>}
                    {S.weddingData.length > 0 && (
                      <Panel title="To'ylar tarixi" subtitle="O'n yilliklar bo'yicha qayd etilgan nikohlar" icon="💍">
                        <ResponsiveContainer width="100%" height={t.telefon ? 150 : 240}>
                          <BarChart data={S.weddingData} margin={{ top: 24, right: t.telefon ? 0 : 6, left: t.telefon ? 0 : -14, bottom: 0 }} barCategoryGap="30%">
                            {grid}
                            <XAxis dataKey="name" {...axis} minTickGap={t.telefon ? 1 : 5} tickFormatter={v => t.telefon ? v : `${v}-lar`} />
                            <YAxis allowDecimals={false} hide={t.telefon} domain={t.telefon ? [0, 'dataMax'] : undefined} {...axis} />
                            <Tooltip cursor={cursor} content={<ChartTip labelFormatter={(l, p) => p?.[0]?.payload?.label || l} />} />
                            <Bar dataKey="count" name="To'ylar" fill={C.female} radius={[6, 6, 0, 0]}>
                              <LabelList dataKey="count" position="top" formatter={v => v || ''} style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </Panel>
                    )}
                  </>
                )}
              </>
            )}

            {/* ═════════════ XARITA ═════════════ */}
            {activeTab === 'map' && (
              S.places.length === 0 ? (
                <Panel>
                  <EmptyState icon="🗺️" title="Tug'ilgan joy ma'lumotlari yo'q"
                    text={`Shaxsni tahrirlashda "Tug'ilgan joy" maydonini to'ldiring (masalan: Toshkent, Andijon viloyati).`}
                    action={<button onClick={() => navigate('/persons')} style={{
                      padding: '11px 22px', borderRadius: 12, border: 'none', cursor: 'pointer',
                      background: 'linear-gradient(135deg,#0ea5e9,#0284c7)', color: 'white', fontSize: fs(14), fontWeight: 700,
                    }}>👥 Shaxslarga o'tish</button>} />
                </Panel>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <Panel title="Tug'ilgan joylar xaritasi" subtitle="Doira qanchalik katta bo'lsa, shuncha ko'p a'zo" icon="🗺️">
                    {S.mapPersons.length ? <LeafletMap mapPersons={S.mapPersons} isDark={t.isDark} navigate={navigate} />
                      : <EmptyState icon="📍" title="Joylar xaritada aniqlanmadi" text="Viloyat yoki shahar nomini aniqroq yozing." />}
                  </Panel>
                  <Panel title="Joylar reytingi" subtitle={`${S.places.length} ta joy · eng ko'p 10 tasi`} icon="📍">
                    <ResponsiveContainer width="100%" height={t.telefon ? S.placeData.length * 36 + 8 : Math.max(220, S.placeData.length * 46)}>
                      <BarChart data={S.placeData} layout="vertical" margin={{ top: 0, right: 36, left: 4, bottom: 0 }} barCategoryGap="24%">
                        <XAxis type="number" hide allowDecimals={false} />
                        <YAxis type="category" dataKey="name" width={t.telefon ? 98 : 130} {...axis} tick={{ ...axis.tick, fill: t.text, fontWeight: 600 }} />
                        <Tooltip cursor={cursor} content={<ChartTip />} />
                        <Bar dataKey="count" name="A'zolar" fill={C.sky} radius={[0, 6, 6, 0]}>
                          <LabelList dataKey="count" position="right" style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </Panel>
                </div>
              )
            )}

            {/* ═════════════ TUG'ILGAN KUNLAR ═════════════ */}
            {activeTab === 'birthdays' && (
              <BirthdayBoard people={S.upcoming} onOpen={pid => navigate(`/persons/${pid}`)} />
            )}
          </>
        )}
      </div>
    </div>
  )
}
