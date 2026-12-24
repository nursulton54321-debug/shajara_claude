/**
 * "Tug'ilgan kunlar" paneli — filtrlar bilan.
 *
 * Oddiy ro'yxat o'rniga: yil bo'ylab oylik tasma (bosib filtrlasa bo'ladi),
 * davr/jins/avlod/yosh bo'yicha tanlovlar, qidiruv va saralash. Yuqorida
 * yaqin kunlar qisqacha jamlanadi.
 */
import { Fragment, useMemo, useState } from 'react'
import { C, fs, useChartTheme, EmptyState, Panel } from './ChartKit'
import { fmtDate } from '../../utils/date'
import PhotoOrIcon from '../PhotoOrIcon'

const OYLAR = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
const OY_TOLIQ = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul',
  'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']

const DAVRLAR = [
  { id: 7,   label: '7 kun' },
  { id: 30,  label: '30 kun' },
  { id: 60,  label: '60 kun' },
  { id: 90,  label: '90 kun' },
  { id: 366, label: 'Butun yil' },
]

const YOSHLAR = [
  { id: 'all',    label: 'Hammasi' },
  { id: 'child',  label: 'Bolalar',   test: a => a < 18 },
  { id: 'adult',  label: 'Kattalar',  test: a => a >= 18 && a < 65 },
  { id: 'elder',  label: 'Keksalar',  test: a => a >= 65 },
]

const SARALASH = [
  { id: 'soon',  label: 'Eng yaqin' },
  { id: 'age',   label: 'Yosh bo‘yicha' },
  { id: 'name',  label: 'Ism bo‘yicha' },
  { id: 'month', label: 'Sana bo‘yicha' },
]

/** Yumaloq sana — 10, 20, 30… yosh to'ladigan yubiley. */
const yubiley = (turns) => turns > 0 && turns % 10 === 0

/** Ro'yxat bo'limlari — necha kun qolganiga qarab */
const kunToifasi = (kun) => kun === 0 ? '🎉 Bugun'
  : kun <= 7 ? 'Shu hafta'
  : kun <= 30 ? '30 kun ichida'
  : 'Keyinroq'

export default function BirthdayBoard({ people, onOpen }) {
  const t = useChartTheme()
  const [davr, setDavr] = useState(60)
  const [oy, setOy] = useState(null)          // null = hammasi
  const [jins, setJins] = useState('all')
  const [avlod, setAvlod] = useState('all')
  const [yosh, setYosh] = useState('all')
  const [faqatYubiley, setFaqatYubiley] = useState(false)
  const [saralash, setSaralash] = useState('soon')
  const [qidiruv, setQidiruv] = useState('')
  const [filtrOchiq, setFiltrOchiq] = useState(false)   // faqat telefonda
  const tanlangan = [jins !== 'all', yosh !== 'all', avlod !== 'all', faqatYubiley].filter(Boolean).length

  const avlodlar = useMemo(
    () => [...new Set(people.map(p => p.gen))].sort((a, b) => a - b), [people])

  const oyBoyicha = useMemo(() => {
    const n = Array(12).fill(0)
    people.forEach(p => { n[p.month - 1]++ })
    return n
  }, [people])

  const royxat = useMemo(() => {
    const q = qidiruv.trim().toLowerCase()
    let r = people.filter(p => {
      if (oy == null && p.daysUntil > davr) return false
      if (oy != null && p.month !== oy) return false
      if (jins !== 'all' && p.gender !== jins) return false
      if (avlod !== 'all' && p.gen !== avlod) return false
      const y = YOSHLAR.find(x => x.id === yosh)
      if (y?.test && !y.test(p.age)) return false
      if (faqatYubiley && !yubiley(p.turns)) return false
      if (q && !(p.full_name || '').toLowerCase().includes(q)) return false
      return true
    })
    if (saralash === 'age') r = [...r].sort((a, b) => b.age - a.age)
    else if (saralash === 'name') r = [...r].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''))
    else if (saralash === 'month') r = [...r].sort((a, b) => (a.birth_date.slice(5)).localeCompare(b.birth_date.slice(5)))
    else r = [...r].sort((a, b) => a.daysUntil - b.daysUntil)
    return r
  }, [people, davr, oy, jins, avlod, yosh, faqatYubiley, saralash, qidiruv])

  const bugun = royxat.filter(p => p.daysUntil === 0).length
  const haftada = royxat.filter(p => p.daysUntil <= 7).length
  const yubileylar = royxat.filter(p => yubiley(p.turns)).length

  const chip = (on, rang = C.accent) => ({
    padding: '6px 12px', borderRadius: 999, cursor: 'pointer', whiteSpace: 'nowrap',
    fontSize: fs(13), fontWeight: 700, transition: 'all .15s',
    border: `1.5px solid ${on ? rang : t.border}`,
    background: on ? rang : 'transparent',
    color: on ? '#fff' : t.muted,
  })

  const maxOy = Math.max(1, ...oyBoyicha)

  return (
    <>
      <Panel title="Tug'ilgan kunlar taqvimi" icon="🎂"
        subtitle="Oyni bosing — o'sha oyda tug'ilganlar ko'rinadi">
        {/* Oylik tasma */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 5, alignItems: 'end' }}>
          {oyBoyicha.map((n, i) => {
            const on = oy === i + 1
            const h = 18 + Math.round((n / maxOy) * 54)
            return (
              <button key={i} type="button" title={`${OY_TOLIQ[i]}: ${n} ta`}
                onClick={() => setOy(on ? null : i + 1)}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                  background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                }}>
                <span style={{ fontSize: fs(12), fontWeight: 800, color: on ? C.accent : t.muted }}>{n || ''}</span>
                <span style={{
                  width: '100%', height: h, borderRadius: 7,
                  background: on ? C.accent : (n ? C.accent + '55' : t.grid),
                  transition: 'all .2s',
                }} />
                <span style={{ fontSize: fs(11), fontWeight: on ? 800 : 600, color: on ? C.accent : t.faint }}>
                  {OYLAR[i]}
                </span>
              </button>
            )
          })}
        </div>

        {/* Filtrlar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
          {oy == null && (
            <div className="bb-qator" style={{ '--n': 5, display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: fs(12.5), fontWeight: 700, color: t.faint, minWidth: 54 }}>Davr</span>
              {DAVRLAR.map(d => (
                <button key={d.id} type="button" onClick={() => setDavr(d.id)} style={chip(davr === d.id)}>
                  {d.label}
                </button>
              ))}
            </div>
          )}
          {oy != null && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: fs(13.5), fontWeight: 800, color: t.text }}>
                🗓️ {OY_TOLIQ[oy - 1]} oyida tug'ilganlar
              </span>
              <button type="button" onClick={() => setOy(null)} style={chip(false)}>✕ Oy filtrini olib tashlash</button>
            </div>
          )}

          <button type="button" className="faqat-telefon bb-filtr" aria-expanded={filtrOchiq}
            onClick={() => setFiltrOchiq(v => !v)} style={{
              border: `1.5px solid ${tanlangan ? C.accent : t.border}`, background: t.sunken, color: t.text,
            }}>
            <span>⚙️ Filtrlar{tanlangan > 0 && ` (${tanlangan})`}</span>
            <span style={{ color: t.muted, fontWeight: 600 }}>jins, yosh, avlod {filtrOchiq ? '▲' : '▼'}</span>
          </button>

          <div className={`bb-qator ${filtrOchiq ? '' : 'bb-yopiq'}`} style={{ '--n': 3, display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: fs(12.5), fontWeight: 700, color: t.faint, minWidth: 54 }}>Jins</span>
            <button type="button" onClick={() => setJins('all')} style={chip(jins === 'all')}>Hammasi</button>
            <button type="button" onClick={() => setJins('male')} style={chip(jins === 'male', C.male)}>👨 Erkak</button>
            <button type="button" onClick={() => setJins('female')} style={chip(jins === 'female', C.female)}>👩 Ayol</button>
          </div>

          <div className={`bb-qator ${filtrOchiq ? '' : 'bb-yopiq'}`} style={{ '--n': 4, display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: fs(12.5), fontWeight: 700, color: t.faint, minWidth: 54 }}>Yosh</span>
            {YOSHLAR.map(y => (
              <button key={y.id} type="button" onClick={() => setYosh(y.id)} style={chip(yosh === y.id)}>
                {y.label}
              </button>
            ))}
            <button type="button" className="bb-keng" onClick={() => setFaqatYubiley(v => !v)} style={chip(faqatYubiley, C.amber)}>
              🎉 Yubiley (10, 20, 30…)
            </button>
          </div>

          {avlodlar.length > 1 && (
            <div className={`bb-qator ${filtrOchiq ? '' : 'bb-yopiq'}`} style={{ '--n': avlodlar.length < 5 ? avlodlar.length + 1 : 4, display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: fs(12.5), fontWeight: 700, color: t.faint, minWidth: 54 }}>Avlod</span>
              <button type="button" onClick={() => setAvlod('all')} style={chip(avlod === 'all')}>Hammasi</button>
              {avlodlar.map(g => (
                <button key={g} type="button" onClick={() => setAvlod(g)} style={chip(avlod === g)}>
                  {g}-avlod
                </button>
              ))}
            </div>
          )}

          <div className="bb-qidiruv" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={qidiruv} onChange={e => setQidiruv(e.target.value)}
              placeholder="🔍 Ism yoki familiya…"
              style={{
                flex: '1 1 200px', padding: '8px 13px', borderRadius: 999,
                border: `1.5px solid ${t.border}`, background: t.sunken,
                color: t.text, fontSize: fs(13.5), outline: 'none',
              }} />
            <select value={saralash} onChange={e => setSaralash(e.target.value)}
              style={{
                padding: '8px 13px', borderRadius: 999, border: `1.5px solid ${t.border}`,
                background: t.sunken, color: t.text, fontSize: fs(13.5), fontWeight: 700, cursor: 'pointer',
              }}>
              {SARALASH.map(o => <option key={o.id} value={o.id}>↕ {o.label}</option>)}
            </select>
          </div>
        </div>

        {/* Qisqacha */}
        <div className="bb-jami" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 16, paddingTop: 14,
          borderTop: `1px solid ${t.border}`, fontSize: fs(13.5), color: t.muted, fontWeight: 600 }}>
          <span><b style={{ color: t.text }}>{royxat.length}</b> ta topildi</span>
          {bugun > 0 && <span style={{ color: C.amber, fontWeight: 800 }}>🎉 Bugun: {bugun}</span>}
          {oy == null && <span>Bir haftada: <b style={{ color: t.text }}>{haftada}</b></span>}
          {yubileylar > 0 && <span>Yubiley: <b style={{ color: t.text }}>{yubileylar}</b></span>}
        </div>
      </Panel>

      <Panel title={oy != null ? `${OY_TOLIQ[oy - 1]} oyi` : 'Ro‘yxat'} icon="📋"
        subtitle={`${royxat.length} ta shaxs`}>
        {royxat.length === 0 ? (
          <EmptyState icon="🎂" title="Hech kim topilmadi"
            text="Filtrlarni kengaytiring — davrni uzaytiring yoki oy tanlovini olib tashlang." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(330px,100%),1fr))', gap: 12 }}>
            {royxat.map((p, i) => {
              // Yaqinlik bo'yicha saralanganda toifa sarlavhasi bilan ajratiladi
              const toifa = saralash === 'soon' ? kunToifasi(p.daysUntil) : null
              const yangiToifa = toifa && (i === 0 || kunToifasi(royxat[i - 1].daysUntil) !== toifa)
              const bugungi = p.daysUntil === 0
              const yaqin = p.daysUntil > 0 && p.daysUntil <= 7
              const yub = yubiley(p.turns)
              const ring = bugungi ? C.amber : p.gender === 'male' ? C.male : C.female
              return (
                <Fragment key={p.id}>
                  {yangiToifa && (
                    <div style={{ gridColumn: '1 / -1', fontSize: fs(12.5), fontWeight: 800, color: t.muted, marginTop: i ? 6 : 0 }}>
                      {toifa} <span style={{ fontWeight: 600 }}>· {royxat.filter(x => kunToifasi(x.daysUntil) === toifa).length} ta</span>
                    </div>
                  )}
                <div className="bb-karta" onClick={() => onOpen(p.id)} style={{
                  display: 'flex', flexDirection: 'column', gap: 10, padding: '13px 15px',
                  borderRadius: 16, cursor: 'pointer',
                  background: bugungi ? (t.isDark ? '#2d1f05' : '#fffbeb') : t.sunken,
                  border: `1.5px solid ${bugungi ? C.amber : yub ? C.amber + '70' : t.border}`,
                }}>
                  {/*
                    Yuqori qator: rasm, ism va "necha kun qolgani".
                    Kun belgisi o'ng yuqori burchakda turadi — ilgari u pastda,
                    uzun sana qatoridan keyin alohida qatorga tushib ketar va
                    kartalar turli balandlikda chiqardi.
                  */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <div className="bb-rasm" style={{
                      width: 50, height: 50, borderRadius: 14, overflow: 'hidden',
                      flexShrink: 0, flexGrow: 0, flexBasis: 50,
                      border: `2.5px solid ${ring}`, background: ring + '18',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: fs(22),
                    }}>
                      <PhotoOrIcon person={p} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontSize: fs(t.telefon ? 14 : 15), fontWeight: 800, color: t.text, lineHeight: 1.3,
                        // So'zlar butunligicha ko'chsin; faqat juda uzun so'z bo'linadi
                        overflowWrap: 'break-word', wordBreak: 'normal', hyphens: 'auto',
                      }}>
                        {p.full_name}
                      </div>
                      {yub && (
                        <span style={{
                          display: 'inline-block', marginTop: 4, padding: '1px 8px', borderRadius: 8,
                          fontSize: fs(11.5), fontWeight: 800, color: C.amber,
                          background: C.amber + '1f', whiteSpace: 'nowrap',
                        }}>🎉 yubiley</span>
                      )}
                    </div>
                    <span style={{
                      padding: t.telefon ? '4px 8px' : '5px 11px', borderRadius: 10, fontSize: fs(t.telefon ? 11.5 : 12.5), fontWeight: 800,
                      whiteSpace: 'nowrap', flexShrink: 0,
                      background: bugungi ? C.amber : yaqin ? (t.isDark ? '#3b2a07' : '#fef3c7') : t.surface,
                      color: bugungi ? 'white' : yaqin ? '#b45309' : t.muted,
                      border: bugungi ? 'none' : `1px solid ${t.border}`,
                    }}>
                      {bugungi ? '🎉 Bugun' : p.daysUntil === 1 ? 'Ertaga' : `${p.daysUntil} kun`}
                    </span>
                  </div>

                  {/* Pastki qator: sana, yosh, avlod — uchtasi alohida o'qiladi */}
                  <div className="bb-malumot" style={{
                    display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap',
                    paddingTop: 9, borderTop: `1px solid ${t.border}`,
                    fontSize: fs(12.5), color: t.muted, fontWeight: 600,
                  }}>
                    <span style={{ whiteSpace: 'nowrap' }}>📅 {fmtDate(p.birth_date)}</span>
                    <span className="bb-nuqta" style={{ color: t.faint }}>·</span>
                    <span style={{ whiteSpace: 'nowrap' }}>
                      🎂 <b style={{ color: t.text }}>{p.turns} yosh</b> {bugungi ? "to'ldi" : "to'ladi"}
                    </span>
                    <span className="bb-nuqta" style={{ color: t.faint }}>·</span>
                    <span style={{ whiteSpace: 'nowrap' }}>🌳 {p.gen}-avlod</span>
                  </div>
                </div>
                </Fragment>
              )
            })}
          </div>
        )}
      </Panel>
    </>
  )
}
