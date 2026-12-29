import { useEffect, useMemo, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import useAuthStore from '../../store/authStore'
import { getStatistics, getPersons, exportBackup } from '../../api/persons'
import OnboardingWizard from '../../components/OnboardingWizard'
import FamilyQuizWidget, { QUIZ_KEYFRAMES } from '../../components/FamilyQuizWidget'
import { SkeletonDashboard } from '../../components/Skeleton'
import ErrorCard from '../../components/ErrorCard'
import { fmtDate } from '../../utils/date'
import { calcAge, computeGenerations, ageLabel, isDead } from '../../utils/familyStats'
import { fs, C, useChartTheme, Panel, KpiTile, ChartTip, Donut, EmptyState } from '../../components/charts/ChartKit'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LabelList } from 'recharts'
import { personIcon } from '../../utils/avatar'
import { Sanoq } from '../../bayram/YangiYil'
import PhotoOrIcon from '../../components/PhotoOrIcon'

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba']

function daysUntil(str) {
  if (!str) return null
  const now = new Date(); now.setHours(0, 0, 0, 0)
  const bd = new Date(str + 'T00:00:00')
  let next = new Date(now.getFullYear(), bd.getMonth(), bd.getDate())
  if (next < now) next = new Date(now.getFullYear() + 1, bd.getMonth(), bd.getDate())
  return Math.round((next - now) / 86400000)
}

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return 'Xayrli tun'
  if (h < 12) return 'Xayrli tong'
  if (h < 18) return 'Xayrli kun'
  return 'Xayrli kech'
}

function Avatar({ p, size = 46 }) {
  const ring = p.gender === 'male' ? C.male : C.female
  return (
    <div style={{
      width: size, height: size, borderRadius: size * 0.3, overflow: 'hidden', flexShrink: 0,
      border: `2px solid ${ring}`, background: ring + '18', display: 'flex', alignItems: 'center',
      justifyContent: 'center', fontSize: fs(size * 0.45),
    }}>
      <PhotoOrIcon person={p} />
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════
export default function DashboardPage() {
  const [stats, setStats] = useState(null)
  const [persons, setPersons] = useState([])
  const [onboarding, setOnb] = useState(false)
  const [loadErr, setLoadErr] = useState(null)
  const [zipBusy, setZipBusy] = useState(false)
  const navigate = useNavigate()
  const { user, isAdmin } = useAuthStore()
  const admin = isAdmin()
  const t = useChartTheme()

  const loadData = useCallback(async () => {
    setLoadErr(null); setStats(null)
    try {
      const [sRes, pRes] = await Promise.all([getStatistics(), getPersons({ page_size: 10000 })])
      const list = pRes.data.results || pRes.data
      setStats(sRes.data)
      setPersons(list)
      if (sRes.data?.total === 0 && !localStorage.getItem('onboarding_done')) setOnb(true)

      // Tug'ilgan kun eslatmasi — sessiyada bir marta
      if (!sessionStorage.getItem('bday_notif_shown')) {
        sessionStorage.setItem('bday_notif_shown', '1')
        const alive = list.filter(p => p.birth_date && !isDead(p))
        const todayList = alive.filter(p => daysUntil(p.birth_date) === 0)
        const soon = alive.map(p => ({ p, d: daysUntil(p.birth_date) })).filter(x => x.d > 0 && x.d <= 3).sort((a, b) => a.d - b.d)
        if (todayList.length) toast(`🎂 Bugun: ${todayList.map(p => p.full_name).join(', ')} tug'ilgan kuni!`, { duration: 6000 })
        else if (soon.length) toast(`🎂 ${soon[0].p.full_name} — ${soon[0].d} kundan keyin tug'ilgan kuni`, { duration: 5000 })
      }
    } catch {
      setLoadErr("Ma'lumotlarni yuklashda xato. Internet aloqasini tekshiring.")
    }
  }, [])
  useEffect(() => { loadData() }, [loadData])

  const D = useMemo(() => {
    const total = persons.length
    const alive = persons.filter(p => !isDead(p))
    const genMap = total ? computeGenerations(persons) : {}
    const gens = {}
    persons.forEach(p => {
      const g = genMap[p.id] || 1
      if (!gens[g]) gens[g] = { name: `${g}-avlod`, gen: g, male: 0, female: 0 }
      p.gender === 'male' ? gens[g].male++ : gens[g].female++
    })
    const genData = Object.values(gens).sort((a, b) => a.gen - b.gen).map(g => ({ ...g, total: g.male + g.female }))
    const famIds = new Set()
    persons.forEach(p => (p.families || []).forEach(f => famIds.add(f.id)))

    const upcoming = alive.filter(p => p.birth_date)
      .map(p => ({ ...p, days: daysUntil(p.birth_date) }))
      .filter(p => p.days <= 30)
      .sort((a, b) => a.days - b.days)

    const recent = [...persons].sort((a, b) => b.id - a.id).slice(0, 5)

    const pct = n => total ? Math.round(n / total * 100) : 0
    const completeness = [
      { k: "Tug'ilgan sana", n: persons.filter(p => p.birth_date).length, icon: '📅' },
      { k: 'Surat', n: persons.filter(p => p.photo_url || p.photo).length, icon: '📷' },
      { k: "Tug'ilgan joy", n: persons.filter(p => p.birth_place).length, icon: '📍' },
      { k: 'Ota-ona bog\'langan', n: persons.filter(p => p.father_id || p.mother_id).length, icon: '🔗' },
    ].map(c => ({ ...c, pct: pct(c.n) }))
    const overall = completeness.length ? Math.round(completeness.reduce((s, c) => s + c.pct, 0) / completeness.length) : 0

    const ages = alive.map(p => calcAge(p.birth_date, null)).filter(a => a != null && a >= 0)
    return {
      total, alive: alive.length, dead: total - alive.length,
      males: persons.filter(p => p.gender === 'male').length,
      females: persons.filter(p => p.gender === 'female').length,
      genData, families: famIds.size, upcoming, recent, completeness, overall,
      avgAge: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null,
      todayCount: upcoming.filter(p => p.days === 0).length,
    }
  }, [persons])

  const handleBackup = async () => {
    setZipBusy(true)
    const id = toast.loading('📦 Zahira nusxa tayyorlanmoqda...')
    try {
      const res = await exportBackup()
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/zip' }))
      const a = document.createElement('a'); a.href = url
      a.download = `shajara-backup-${new Date().toISOString().slice(0, 10)}.zip`; a.click(); URL.revokeObjectURL(url)
      toast.success('✅ Zahira nusxa yuklandi', { id })
    } catch { toast.error('❌ Zahira nusxa olishda xato', { id }) }
    finally { setZipBusy(false) }
  }

  if (loadErr) return <div style={{ padding: 24 }}><ErrorCard message={loadErr} onRetry={loadData} /></div>
  if (!stats) return <SkeletonDashboard />

  const now = new Date()
  const displayName = user?.first_name || user?.username || ''
  const axis = { tick: { fontSize: t.tick, fill: t.muted }, tickLine: false, axisLine: false }

  const actions = [
    { icon: '🌳', label: 'Shajara daraxti', to: '/tree', bg: 'linear-gradient(135deg,#4f46e5,#7c3aed)' },
    admin && { icon: '➕', label: "Shaxs qo'shish", to: '/persons/add', bg: 'linear-gradient(135deg,#10b981,#059669)' },
    { icon: '👥', label: 'Shaxslar', to: '/persons', bg: 'linear-gradient(135deg,#0ea5e9,#2563eb)' },
    { icon: '📊', label: 'Statistika', to: '/statistics', bg: 'linear-gradient(135deg,#f59e0b,#ea580c)' },
    { icon: '🔗', label: 'Munosabat', to: '/relationship', bg: 'linear-gradient(135deg,#f43f5e,#be123c)' },
  ].filter(Boolean)

  return (
    <div style={{ minHeight: '100%', background: t.page, paddingBottom: 90 }}>
      <style>{QUIZ_KEYFRAMES + `
        .db-body { padding: 18px 20px; display:flex; flex-direction:column; gap:18px; }
        .db-kpis { display:grid; grid-template-columns: repeat(auto-fit, minmax(180px,1fr)); gap:14px; }
        .db-actions { display:grid; grid-template-columns: repeat(auto-fit, minmax(150px,1fr)); gap:12px; }
        .db-main { display:grid; grid-template-columns: minmax(0,3fr) minmax(0,2fr); gap:18px; }
        .db-row { display:grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap:18px; }
        .db-act:hover { transform: translateY(-3px); box-shadow: 0 10px 26px rgba(0,0,0,0.22) !important; }
        .db-item:hover { background: ${t.isDark ? '#273449' : '#f1f5f9'} !important; }
        @media (max-width: 1000px) { .db-main, .db-row { grid-template-columns: 1fr; } }
        @media (max-width: 640px) {
          .db-hero { padding: 20px 14px !important; }
          .db-body { padding: 12px 10px; gap: 14px; }
          .db-main, .db-row { grid-template-columns: minmax(0,1fr); gap: 14px; }
          .db-kpis { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
          .db-hero h1 { font-size: calc(22px * var(--fs, 1)) !important; }
          .db-actions { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
          .db-act { padding: 12px !important; gap: 9px !important; min-width: 0; }
          .db-act:last-child:nth-child(odd), .db-kpis > :last-child:nth-child(odd) { grid-column: 1 / -1; }
        }
      `}</style>

      {onboarding && <OnboardingWizard onComplete={() => { setOnb(false); loadData() }} />}

      {/* ══════ HERO ══════ */}
      <div className="db-hero" style={{
        background: 'linear-gradient(135deg,#312e81 0%,#4338ca 45%,#7c3aed 100%)',
        padding: '28px 26px', color: 'white', position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', right: -40, top: -60, width: 240, height: 240, borderRadius: '50%', background: 'rgba(255,255,255,0.07)' }} />
        <div style={{ position: 'absolute', right: 120, bottom: -80, width: 160, height: 160, borderRadius: '50%', background: 'rgba(255,255,255,0.05)' }} />
        <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: fs(14), opacity: 0.8, fontWeight: 600 }}>
              {WEEKDAYS[now.getDay()]}, {now.getDate()}-{MONTHS[now.getMonth()]} {now.getFullYear()}
            </div>
            <h1 style={{ fontSize: fs(30), fontWeight: 900, margin: '6px 0 4px', letterSpacing: '-0.5px' }}>
              {greeting()}{displayName ? `, ${displayName}` : ''}! 👋
            </h1>
            <div style={{ fontSize: fs(15.5), opacity: 0.88, lineHeight: 1.5 }}>
              Shajarada <b>{D.total}</b> ta shaxs, <b>{D.genData.length}</b> ta avlod.
              {D.todayCount > 0 ? <> Bugun <b>{D.todayCount}</b> kishining tug'ilgan kuni 🎉</>
                : D.upcoming.length > 0 ? <> Yaqin 30 kunda <b>{D.upcoming.length}</b> ta tug'ilgan kun.</> : null}
            </div>
            <Sanoq style={{ marginTop: 14 }} />
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button onClick={handleBackup} disabled={zipBusy} style={{
              padding: '11px 18px', borderRadius: 12, border: '1.5px solid rgba(255,255,255,0.3)', cursor: 'pointer',
              background: 'rgba(255,255,255,0.14)', color: 'white', fontSize: fs(14), fontWeight: 700, opacity: zipBusy ? 0.6 : 1,
            }}>{zipBusy ? '⏳' : '📦'} Zahira nusxa</button>
          </div>
        </div>
      </div>

      <div className="db-body">
        {/* ── KPI ── */}
        <div className="faqat-telefon bolim-nomi">Asosiy ko'rsatkichlar</div>
        <div className="db-kpis">
          <KpiTile icon="👥" label="Jami shaxslar" value={D.total} hint={`👨 ${D.males} · 👩 ${D.females}`} color={C.accent} onClick={() => navigate('/persons')} />
          <KpiTile icon="💚" label="Tirik" value={D.alive} hint={`🕯️ ${D.dead} nafar vafot etgan`} color={C.alive} />
          <KpiTile icon="🌳" label="Avlodlar" value={D.genData.length} hint={`💍 ${D.families} ta oila`} color="#7c3aed" onClick={() => navigate('/tree')} />
          <KpiTile icon="🎂" label="Yaqin tug'ilgan kunlar" value={D.upcoming.length} hint="Keyingi 30 kun ichida" color={C.amber} />
          <KpiTile icon="📅" label="O'rtacha yosh" value={D.avgAge} suffix="yosh" hint="Tirik a'zolar bo'yicha" color={C.sky} />
        </div>

        {/* ── Tezkor amallar ── */}
        <div className="faqat-telefon bolim-nomi">Tezkor amallar</div>
        <div className="db-actions">
          {actions.map(a => (
            <button key={a.to} className="db-act" onClick={() => navigate(a.to)} style={{
              background: a.bg, color: 'white', border: 'none', borderRadius: 16, padding: '16px 16px',
              display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left',
              boxShadow: '0 4px 14px rgba(0,0,0,0.14)', transition: 'transform .2s, box-shadow .2s',
            }}>
              <span style={{ fontSize: fs(26) }}>{a.icon}</span>
              <span style={{ fontSize: fs(15), fontWeight: 800, lineHeight: 1.25 }}>{a.label}</span>
            </button>
          ))}
        </div>

        {D.total === 0 ? (
          <Panel>
            <EmptyState icon="🌱" title="Shajarangizni boshlang" text="Birinchi oila a'zosini qo'shing — keyin bu yerda tug'ilgan kunlar, statistika va boshqa ma'lumotlar paydo bo'ladi."
              action={admin && <button onClick={() => navigate('/persons/add')} style={{
                padding: '12px 24px', borderRadius: 12, border: 'none', cursor: 'pointer', fontSize: fs(15), fontWeight: 800,
                background: 'linear-gradient(135deg,#10b981,#059669)', color: 'white',
              }}>➕ Birinchi shaxsni qo'shish</button>} />
          </Panel>
        ) : (
          <>
            {/* ── Tug'ilgan kunlar + jins ── */}
            <div className="db-main">
              <div className="faqat-telefon bolim-nomi">Tug'ilgan kunlar</div>
              <Panel title="Yaqinlashayotgan tug'ilgan kunlar" subtitle="Keyingi 30 kun" icon="🎂"
                right={D.upcoming.length > 0 && <span style={{ fontSize: fs(13), fontWeight: 800, padding: '5px 12px', borderRadius: 20, background: t.isDark ? '#3b2a07' : '#fef3c7', color: '#b45309' }}>{D.upcoming.length} ta</span>}
                bodyStyle={{ padding: '8px 12px 14px' }}>
                {D.upcoming.length === 0 ? <EmptyState icon="🎈" title="Yaqin 30 kunda tug'ilgan kun yo'q" /> : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {D.upcoming.slice(0, 6).map(p => {
                      const today = p.days === 0
                      const turns = (calcAge(p.birth_date, null) ?? 0) + (today ? 0 : 1)
                      return (
                        <div key={p.id} className="db-item" onClick={() => navigate(`/persons/${p.id}`)} style={{
                          display: 'flex', alignItems: 'center', gap: 14, padding: '10px 10px', borderRadius: 14, cursor: 'pointer',
                          background: today ? (t.isDark ? '#2d1f05' : '#fffbeb') : 'transparent',
                        }}>
                          <Avatar p={p} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: fs(t.telefon ? 14 : 15.5), fontWeight: 800, color: t.text, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: t.telefon ? 'normal' : 'nowrap' }}>{p.full_name}</div>
                            <div style={{ fontSize: fs(13.5), color: t.muted }}>{fmtDate(p.birth_date)} · {turns} yosh{today ? " to'ldi" : " to'ladi"}</div>
                          </div>
                          <span style={{
                            padding: '6px 12px', borderRadius: 12, fontSize: fs(13.5), fontWeight: 800, whiteSpace: 'nowrap',
                            background: today ? C.amber : p.days <= 7 ? (t.isDark ? '#3b2a07' : '#fef3c7') : t.sunken,
                            color: today ? 'white' : p.days <= 7 ? '#b45309' : t.muted,
                          }}>{today ? '🎉 Bugun' : p.days === 1 ? 'Ertaga' : `${p.days} kun`}</span>
                        </div>
                      )
                    })}
                    {D.upcoming.length > 6 && (
                      <button onClick={() => navigate('/statistics')} style={{
                        marginTop: 4, padding: 10, border: 'none', background: 'transparent', cursor: 'pointer',
                        color: C.accent, fontSize: fs(14), fontWeight: 800,
                      }}>Yana {D.upcoming.length - 6} ta → Statistika</button>
                    )}
                  </div>
                )}
              </Panel>

              <div className="faqat-telefon bolim-nomi">Oila tarkibi</div>
              <Panel title="Oila tarkibi" subtitle="Erkak va ayollar ulushi" icon="👫">
                <Donut height={190} centerLabel="shaxs" data={[
                  { name: 'Erkaklar', value: D.males, color: C.male },
                  { name: 'Ayollar', value: D.females, color: C.female },
                ]} />
              </Panel>
            </div>

            {/* ── Avlodlar + to'liqlik ── */}
            <div className="db-row">
              <Panel title="Avlodlar" subtitle="Har bir avloddagi a'zolar soni" icon="🌳"
                right={<button onClick={() => navigate('/statistics')} style={{ border: 'none', background: 'transparent', color: C.accent, fontWeight: 800, fontSize: fs(13.5), cursor: 'pointer' }}>Batafsil →</button>}>
                <ResponsiveContainer width="100%" height={t.telefon ? D.genData.length * 36 + 28 : Math.max(200, D.genData.length * 48)}>
                  <BarChart data={D.genData} layout="vertical" margin={{ top: 0, right: 36, left: 0, bottom: 0 }} barCategoryGap="24%">
                    <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} {...axis} />
                    <YAxis type="category" dataKey="name" width={t.telefon ? 58 : 80} {...axis} tick={{ ...axis.tick, fill: t.text, fontWeight: 700 }} />
                    <Tooltip cursor={{ fill: t.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(99,102,241,0.06)' }} content={<ChartTip />} />
                    <Bar dataKey="male" name="Erkak" stackId="g" fill={C.male} stroke={t.surface} strokeWidth={2} />
                    <Bar dataKey="female" name="Ayol" stackId="g" fill={C.female} stroke={t.surface} strokeWidth={2} radius={[0, 6, 6, 0]}>
                      <LabelList dataKey="total" position="right" style={{ fontSize: t.tick, fontWeight: 800, fill: t.text }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Panel>

              <div className="faqat-telefon bolim-nomi">Ma'lumotlar holati</div>
              <Panel title="Ma'lumotlar to'liqligi" subtitle="Qaysi ma'lumotlarni to'ldirish kerakligini ko'rsatadi" icon="✅"
                right={<span style={{ fontSize: fs(22), fontWeight: 900, color: D.overall >= 75 ? C.alive : D.overall >= 40 ? C.amber : '#ef4444' }}>{D.overall}%</span>}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {D.completeness.map(c => {
                    const col = c.pct >= 75 ? C.alive : c.pct >= 40 ? C.amber : '#ef4444'
                    return (
                      <div key={c.k}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: fs(14.5), color: t.text, fontWeight: 700, marginBottom: 6 }}>
                          <span>{c.icon}</span><span style={{ flex: 1 }}>{c.k}</span>
                          <span style={{ color: t.muted, fontWeight: 600 }}>{c.n}/{D.total}</span>
                          <span style={{ minWidth: 44, textAlign: 'right' }}>{c.pct}%</span>
                        </div>
                        <div style={{ height: 9, borderRadius: 5, background: t.grid, overflow: 'hidden' }}>
                          <div style={{ width: `${c.pct}%`, height: '100%', background: col, borderRadius: 5, transition: 'width .7s' }} />
                        </div>
                      </div>
                    )
                  })}
                  <div style={{ fontSize: fs(t.telefon ? 11.5 : 13), color: t.muted, lineHeight: 1.5, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                    <span>🟢 75%+ yaxshi</span><span>🟡 40–74% o'rtacha</span><span>🔴 40% dan kam — to'ldiring</span>
                  </div>
                </div>
              </Panel>
            </div>

            {/* ── Oxirgi qo'shilganlar ── */}
            <Panel title="Oxirgi qo'shilganlar" subtitle="Shajaraga eng so'nggi kiritilgan a'zolar" icon="🆕"
              right={<button onClick={() => navigate('/persons')} style={{ border: 'none', background: 'transparent', color: C.accent, fontWeight: 800, fontSize: fs(13.5), cursor: 'pointer' }}>Hammasi →</button>}
              bodyStyle={{ padding: '8px 12px 14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 6 }}>
                {D.recent.map(p => {
                  const yoshi = ageLabel(p)
                  return (
                    <div key={p.id} className="db-item" onClick={() => navigate(`/persons/${p.id}`)} style={{
                      display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, cursor: 'pointer',
                    }}>
                      <Avatar p={p} size={44} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: fs(t.telefon ? 14 : 15), fontWeight: 800, color: t.text, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: t.telefon ? 'normal' : 'nowrap' }}>{p.full_name}</div>
                        <div style={{ fontSize: fs(13), color: t.muted }}>
                          {p.birth_date ? `${p.birth_date.slice(0, 4)}-yil` : "Sana yo'q"}
                          {yoshi && ` · ${yoshi}`}{isDead(p) && ' · 🕯️'}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </Panel>

            <FamilyQuizWidget stats={stats} persons={persons} />
          </>
        )}
      </div>
    </div>
  )
}
