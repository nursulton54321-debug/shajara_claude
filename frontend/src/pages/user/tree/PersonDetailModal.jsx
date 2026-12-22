// ── Shaxs kartasi (modal oyna) ───────────────────────────────────
//
// Tugun bosilganda ochiladigan to'liq ma'lumot oynasi va uning
// ichki bo'laklari.
import { useEffect, useState } from 'react'
import { getPerson } from '../../../api/persons'
import useThemeStore from '../../../store/themeStore'
import useAuthStore from '../../../store/authStore'
import AuthModal from '../../../components/AuthModal'
import PhotoOrIcon from '../../../components/PhotoOrIcon'
import { fmtDate as globalFmtDate } from '../../../utils/date'
import { fmtDate, calcAge } from './treeConstants'
import { useModalA11y } from '../../../hooks/useModalA11y'

// ── PersonDetailModal ──────────────────────────────────────────
export function PersonDetailModal({ personId, onClose, navigate, onFocus, isFocused }) {
  const [detail, setDetail]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState(false)
  const [tab, setTab]         = useState('info')
  const [guestWarn, setGuestWarn]       = useState(false)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const { isDark } = useThemeStore()
  const { user }   = useAuthStore()

  useEffect(() => {
    if (!personId) return
    setLoading(true)
    setLoadErr(false)
    setDetail(null)
    setTab('info')
    getPerson(personId)
      .then(r => { setDetail(r.data); setLoading(false) })
      .catch(() => { setLoadErr(true); setLoading(false) })
  }, [personId])

  // Escape bilan yopiladi, Tab oyna ichida qoladi, yopilgach fokus ochgan
  // tugmaga qaytadi. `return null` dan OLDIN chaqirilishi shart.
  const oynaAtr = useModalA11y(!!personId, onClose,
    detail?.full_name ? `${detail.full_name} — ma'lumotlari` : 'Shaxs ma\'lumotlari')

  if (!personId) return null

  // Guest login modal
  if (guestWarn) return (
    <>
      {showAuthModal && <AuthModal onClose={() => { setShowAuthModal(false); setGuestWarn(false) }} />}
      <div style={{
        position:'fixed', inset:0, zIndex:9998,
        background:'rgba(2,8,23,0.72)', backdropFilter:'blur(6px)',
        display:'flex', alignItems:'center', justifyContent:'center', padding:16,
      }}>
        <div style={{
          background: isDark ? '#1e293b' : 'white',
          borderRadius:24, width:'100%', maxWidth:360,
          boxShadow:'0 20px 60px rgba(0,0,0,0.35)', overflow:'hidden',
        }}>
          <div style={{ padding:'20px 22px 16px', background:'linear-gradient(135deg,#6366f1,#7c3aed)', color:'white' }}>
            <div style={{ fontSize:'calc(28px * var(--fs, 1))', marginBottom:6 }}>🔐</div>
            <div style={{ fontSize:'calc(16px * var(--fs, 1))', fontWeight:900 }}>Kirish talab qilinadi</div>
            <div style={{ fontSize:'calc(12px * var(--fs, 1))', opacity:0.82, marginTop:3 }}>
              Tahrirlash uchun tizimga kiring
            </div>
          </div>
          <div style={{ padding:'18px 22px 20px' }}>
            <div style={{ fontSize:'calc(13px * var(--fs, 1))', color: isDark ? '#94a3b8' : '#64748b', marginBottom:16, lineHeight:1.6 }}>
              Shaxs ma'lumotlarini tahrirlash uchun <strong>login va parol</strong> bilan tizimga kirishingiz kerak.
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              <button onClick={() => setShowAuthModal(true)}
                style={{ padding:'11px', borderRadius:12, border:'none', cursor:'pointer',
                  background:'linear-gradient(135deg,#6366f1,#7c3aed)', color:'white',
                  fontSize:'calc(14px * var(--fs, 1))', fontWeight:800, boxShadow:'0 4px 14px rgba(99,102,241,0.35)' }}>
                🔑 Tizimga kirish
              </button>
              <button onClick={() => setGuestWarn(false)}
                style={{ padding:'10px', borderRadius:12, cursor:'pointer',
                  border: isDark ? '1.5px solid #334155' : '1.5px solid #e2e8f0',
                  background:'transparent', fontSize:'calc(13px * var(--fs, 1))', fontWeight:600,
                  color: isDark ? '#94a3b8' : '#64748b' }}>
                ← Orqaga
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  )

  const male   = detail?.gender === 'male'
  const dead   = !!detail?.death_date || !!detail?.deceased || !!detail?.is_deceased
  const accent = dead ? '#6b7280' : male ? '#6366f1' : '#ec4899'
  const accentLight = dead ? '#f3f4f6' : male ? '#eef2ff' : '#fff0f8'
  const heroGrad = dead
    ? 'linear-gradient(145deg,#374151 0%,#1f2937 100%)'
    : male
      ? 'linear-gradient(145deg,#4f46e5 0%,#6366f1 60%,#7c3aed 100%)'
      : 'linear-gradient(145deg,#db2777 0%,#ec4899 60%,#be185d 100%)'

  // ── Timeline qurilishi: barcha voqealar xronologik tartibda ──
  const buildTimeline = (d) => {
    if (!d) return []
    const raw = []

    // Tug'ilgan kun
    if (d.birth_date)
      raw.push({ icon:'🐣', label:"Dunyoga keldi", date:d.birth_date, color:'#10b981', order:0 })

    // Ota-ona (tug'ilgan sanasi bilan birgalikda, shuning uchun birth_date dan biroz keyin)
    if (d.father_name || d.mother_name) {
      const p = [d.father_name, d.mother_name].filter(Boolean).join(' va ')
      raw.push({ icon:'👨‍👩‍👦', label:`Ota-onasi: ${p}`, date:d.birth_date, color:'#6366f1', order:1, sub:true, ageAtEvent:null, hideYear:true })
    }

    // Reminder'lardan voqealar (birthday va death ni o'tkazib yuboramiz — allaqachon qo'shilgan)
    ;(d.reminders || []).forEach(r => {
      if (r.type === 'birthday' || r.type === 'death') return  // takror
      const ageAtEvent = (d.birth_date && r.date)
        ? calcAge(d.birth_date, r.date)
        : null
      raw.push({
        icon:    r.icon,
        label:   r.note
          ? `${r.type_display}: ${r.note}`
          : r.type_display,
        date:    r.date,
        color:   r.color || '#a855f7',
        order:   2,
        sub:     false,
        reminderType: r.type,
        ageAtEvent,
      })
    })

    // Farzandlar — ota/onaning o'sha paytdagi yoshini hisoblaymiz
    ;(d.children || []).forEach(c => {
      const ageAtEvent = (d.birth_date && c.birth_date)
        ? calcAge(d.birth_date, c.birth_date)
        : null
      raw.push({
        icon:  c.gender === 'male' ? '👦' : '👧',
        label: `Farzand: ${c.full_name}`,
        date:  c.birth_date,
        color: '#f59e0b',
        order: 3,
        sub:   true,
        ageAtEvent,
      })
    })

    // Ko'p oila: Family modeli orqali
    ;(d.families || []).forEach((fam, fi) => {
      const weddingR = (d.reminders || []).find(r => r.type === 'wedding')
      const label = `${fi === 0 ? "Turmush o'rtog'i" : `${fi + 1}-nikoh`}: ${fam.partner_name}`
      const ageAtEvent = (d.birth_date && fam.wedding_date)
        ? calcAge(d.birth_date, fam.wedding_date)
        : null
      if (fam.wedding_date) {
        // Wedding sana bor — reminder bilan takror bo'lmasin (1-oila uchun)
        if (fi > 0 || !weddingR) {
          raw.push({ icon:'💍', label, date: fam.wedding_date, color:'#f43f5e', order:4, ageAtEvent })
        }
      } else if (!weddingR || fi > 0) {
        raw.push({ icon:'💍', label, date: null, color:'#f43f5e', order:4 })
      }
      // Ajralish sanasi
      if (fam.divorce_date) {
        const ageDiv = (d.birth_date && fam.divorce_date) ? calcAge(d.birth_date, fam.divorce_date) : null
        raw.push({ icon:'💔', label:`Ajralish (${fam.partner_name})`, date: fam.divorce_date, color:'#94a3b8', order:4, ageAtEvent: ageDiv })
      }
    })

    // Vafot
    if (d.death_date)
      raw.push({ icon:'🌿', label:'Vafot etdi', date:d.death_date, color:'#6b7280', order:99 })

    // Xronologik saralash: sana bor → sana bo'yicha; sana yo'q → order bo'yicha
    const toMs = (dateStr) => dateStr ? new Date(dateStr + 'T00:00:00').getTime() : null

    raw.sort((a, b) => {
      const da = toMs(a.date)
      const db = toMs(b.date)
      if (da && db) return da !== db ? da - db : a.order - b.order
      if (da && !db) return -1   // sanali avvalroq (sana yo'qlardan oldin)
      if (!da && db) return 1
      return a.order - b.order
    })

    return raw
  }

  const timelineEvents = buildTimeline(detail)


  return (
    <div
      style={{ position:'fixed', inset:0, zIndex:9999,
        display:'flex', alignItems:'center', justifyContent:'center',
        background:'rgba(2,8,23,0.65)', backdropFilter:'blur(8px)', padding:'16px' }}
      onClick={onClose}
    >
      <div
        {...oynaAtr}
        onClick={e => e.stopPropagation()}
        style={{ background: isDark ? '#1e293b' : '#fff', borderRadius:28, width:'100%', maxWidth:480,
          maxHeight:'92vh', overflow:'hidden', display:'flex', flexDirection:'column',
          boxShadow:'0 32px 96px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.08)',
          animation:'modalIn 0.28s cubic-bezier(0.34,1.56,0.64,1)' }}
      >
        {/* ── Hero header ── */}
        <div style={{ background: heroGrad, padding:'0 0 0', flexShrink:0, position:'relative', overflow:'hidden' }}>
          {/* Deko doiralar */}
          <div style={{ position:'absolute', top:-50, right:-50, width:160, height:160, borderRadius:'50%', background:'rgba(255,255,255,0.07)', pointerEvents:'none' }} />
          <div style={{ position:'absolute', bottom:-40, left:-30, width:130, height:130, borderRadius:'50%', background:'rgba(255,255,255,0.05)', pointerEvents:'none' }} />

          {/* Close */}
          <div style={{ display:'flex', justifyContent:'flex-end', padding:'14px 16px 0' }}>
            <button onClick={onClose} style={{
              width:30, height:30, borderRadius:'50%', background:'rgba(255,255,255,0.2)',
              border:'none', cursor:'pointer', fontSize:'calc(14px * var(--fs, 1))', color:'white',
              display:'flex', alignItems:'center', justifyContent:'center',
              transition:'background 0.15s', backdropFilter:'blur(4px)',
            }}
            onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,0.35)'}
            onMouseLeave={e => e.currentTarget.style.background='rgba(255,255,255,0.2)'}>
              ✕
            </button>
          </div>

          {/* Photo + info row */}
          <div style={{ display:'flex', gap:16, alignItems:'flex-end', padding:'8px 20px 0', position:'relative' }}>
            {/* Photo */}
            <div style={{
              width:90, height:90, borderRadius:22, overflow:'hidden', flexShrink:0,
              border:'3.5px solid rgba(255,255,255,0.5)',
              background:'rgba(255,255,255,0.18)',
              display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(44px * var(--fs, 1))',
              boxShadow:'0 8px 24px rgba(0,0,0,0.25)',
            }}>
              {loading
                ? <span style={{ fontSize:'calc(28px * var(--fs, 1))', opacity:0.6 }}>⏳</span>
                : <PhotoOrIcon src={detail?.photo_url} person={detail || data} />}
            </div>

            {/* Name / badges */}
            <div style={{ flex:1, minWidth:0, paddingBottom:4, color:'white' }}>
              {loading ? (
                <div style={{ opacity:0.5, fontSize:'calc(13px * var(--fs, 1))' }}>Yuklanmoqda...</div>
              ) : (
                <>
                  <div style={{ fontSize:'calc(18px * var(--fs, 1))', fontWeight:900, lineHeight:1.2, marginBottom:6,
                    textShadow:'0 2px 8px rgba(0,0,0,0.2)' }}>
                    {detail.full_name}
                  </div>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:5 }}>
                    <span style={{ padding:'2px 10px', borderRadius:20, fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700,
                      background:'rgba(255,255,255,0.22)', backdropFilter:'blur(4px)' }}>
                      {dead ? '🌿 Vafot etgan' : male ? '👨 Erkak' : '👩 Ayol'}
                    </span>
                    {!dead && detail.age != null && (
                      <span style={{ padding:'2px 10px', borderRadius:20, fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700,
                        background:'rgba(255,255,255,0.18)' }}>
                        🎂 {detail.age} yosh
                      </span>
                    )}
                    {dead && detail.birth_date && detail.death_date && (
                      <span style={{ padding:'2px 10px', borderRadius:20, fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700,
                        background:'rgba(255,255,255,0.18)' }}>
                        {calcAge(detail.birth_date, detail.death_date)} yosh yashadi
                      </span>
                    )}
                    {detail.child_number && (
                      <span style={{ padding:'2px 10px', borderRadius:20, fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700,
                        background:'rgba(255,165,0,0.4)' }}>
                        🔢 {detail.child_number}-farzand
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Dates row */}
          {!loading && detail?.birth_date && (
            <div style={{ display:'flex', gap:16, padding:'10px 20px 8px', color:'rgba(255,255,255,0.85)', fontSize:'calc(11.5px * var(--fs, 1))' }}>
              <span>📅 {fmtDate(detail.birth_date)}{dead && detail.death_date ? ` — ${fmtDate(detail.death_date)}` : ''}</span>
              {detail.phone && <span>📞 {detail.phone}</span>}
            </div>
          )}

          {/* Tabs */}
          {!loading && !loadErr && (
            <div style={{ display:'flex', padding:'0 8px', marginTop:4 }}>
              {[['info','📋 Ma\'lumot'],['timeline','📅 Tarix']].map(([key, lbl]) => (
                <button key={key} onClick={() => setTab(key)} style={{
                  padding:'9px 16px', fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, cursor:'pointer',
                  border:'none', background:'transparent', color: tab===key ? 'white' : 'rgba(255,255,255,0.55)',
                  borderBottom: tab===key ? '2.5px solid rgba(255,255,255,0.9)' : '2.5px solid transparent',
                  transition:'all 0.15s', marginBottom:-1,
                }}>{lbl}</button>
              ))}
            </div>
          )}
        </div>

        {/* ── Body ── */}
        <div style={{ flex:1, overflowY:'auto', padding:'12px 14px', background: isDark ? '#0f172a' : 'linear-gradient(160deg,#f0f4ff 0%,#fdf4ff 50%,#fff0f8 100%)' }}>
          {loading ? (
            <div style={{ textAlign:'center', padding:'40px 0', color:'#94a3b8' }}>
              <div style={{ fontSize:'calc(40px * var(--fs, 1))', marginBottom:8, animation:'pulse 1.5s infinite' }}>🌳</div>
              <div style={{ fontSize:'calc(13px * var(--fs, 1))' }}>Yuklanmoqda...</div>
            </div>
          ) : loadErr ? (
            <div style={{ textAlign:'center', padding:'40px 0', color:'#ef4444' }}>
              <div style={{ fontSize:'calc(40px * var(--fs, 1))', marginBottom:8 }}>⚠️</div>
              <div style={{ fontSize:'calc(13px * var(--fs, 1))', fontWeight:700 }}>Ma'lumot yuklanmadi</div>
              <div style={{ fontSize:'calc(11px * var(--fs, 1))', color:'#94a3b8', marginTop:4 }}>Server bilan aloqada xato yuz berdi</div>
              <button onClick={() => { setLoadErr(false); setLoading(true); getPerson(personId).then(r=>{setDetail(r.data);setLoading(false)}).catch(()=>setLoadErr(true)) }}
                style={{ marginTop:12, padding:'6px 16px', borderRadius:10, border:'none', cursor:'pointer',
                  background:'#fef2f2', color:'#dc2626', fontSize:'calc(11px * var(--fs, 1))', fontWeight:700 }}>
                🔄 Qayta urinish
              </button>
            </div>
          ) : tab === 'info' ? (
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>

              {/* ── Ota-ona: 2-kolonnali grid ── */}
              {(detail.father_name || detail.mother_name) && (
                <div style={{ background: isDark ? '#1e293b' : 'white', borderRadius:16, padding:'10px 12px',
                  border: isDark ? '1px solid #334155' : '1px solid rgba(99,102,241,0.12)',
                  boxShadow:'0 2px 12px rgba(99,102,241,0.06)' }}>
                  <div style={{ fontSize:'max(10.5px, calc(9.5px * var(--fs, 1)))', fontWeight:800, color:'#6366f1', letterSpacing:'0.08em',
                    marginBottom:8, display:'flex', alignItems:'center', gap:5 }}>
                    <span>👨‍👩‍👦</span> OTA-ONASI
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns: detail.father_name && detail.mother_name ? '1fr 1fr' : '1fr', gap:6 }}>
                    {detail.father_name && (
                      <div onClick={detail.father ? () => { onClose(); navigate(`/persons/${detail.father}`) } : undefined}
                        style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:5,
                          padding:'8px 6px', borderRadius:12, cursor: detail.father ? 'pointer' : 'default',
                          background: isDark ? 'linear-gradient(135deg,#1e1b4b,#1e293b)' : 'linear-gradient(135deg,#eef2ff,#f5f3ff)',
                          border:'1.5px solid #c7d2fe', transition:'all 0.15s' }}
                        onMouseEnter={e => detail.father && (e.currentTarget.style.boxShadow='0 3px 10px rgba(99,102,241,0.2)')}
                        onMouseLeave={e => (e.currentTarget.style.boxShadow='')}>
                        <div style={{ width:44, height:44, borderRadius:14, overflow:'hidden', flexShrink:0,
                          background:'#ddd6fe', border:'2px solid #a5b4fc',
                          display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(22px * var(--fs, 1))' }}>
                          <PhotoOrIcon src={detail.father_photo} fallback="👨" />
                        </div>
                        <div style={{ textAlign:'center' }}>
                          <div style={{ fontSize:'max(10.5px, calc(8.5px * var(--fs, 1)))', fontWeight:700, color:'#6366f1', marginBottom:1 }}>OTASI</div>
                          <div style={{ fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700, color: isDark ? '#f1f5f9' : '#0f172a', lineHeight:1.2,
                            maxWidth:110, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                            {detail.father_name}
                          </div>
                        </div>
                      </div>
                    )}
                    {detail.mother_name && (
                      <div onClick={detail.mother ? () => { onClose(); navigate(`/persons/${detail.mother}`) } : undefined}
                        style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:5,
                          padding:'8px 6px', borderRadius:12, cursor: detail.mother ? 'pointer' : 'default',
                          background: isDark ? 'linear-gradient(135deg,#2d1b2e,#1e293b)' : 'linear-gradient(135deg,#fff0f8,#fdf4ff)',
                          border:'1.5px solid #f9a8d4', transition:'all 0.15s' }}
                        onMouseEnter={e => detail.mother && (e.currentTarget.style.boxShadow='0 3px 10px rgba(236,72,153,0.2)')}
                        onMouseLeave={e => (e.currentTarget.style.boxShadow='')}>
                        <div style={{ width:44, height:44, borderRadius:14, overflow:'hidden', flexShrink:0,
                          background:'#fbcfe8', border:'2px solid #f9a8d4',
                          display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(22px * var(--fs, 1))' }}>
                          <PhotoOrIcon src={detail.mother_photo} fallback="👩" />
                        </div>
                        <div style={{ textAlign:'center' }}>
                          <div style={{ fontSize:'max(10.5px, calc(8.5px * var(--fs, 1)))', fontWeight:700, color:'#ec4899', marginBottom:1 }}>ONASI</div>
                          <div style={{ fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700, color: isDark ? '#f1f5f9' : '#0f172a', lineHeight:1.2,
                            maxWidth:110, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                            {detail.mother_name}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── Oila(lar) ── */}
              {(detail.families || []).length > 0 && (
                <div style={{ background: isDark ? '#1e293b' : 'white', borderRadius:16, padding:'10px 12px',
                  border: isDark ? '1px solid #334155' : '1px solid rgba(244,63,94,0.15)',
                  boxShadow:'0 2px 12px rgba(244,63,94,0.05)' }}>
                  <div style={{ fontSize:'max(10.5px, calc(9.5px * var(--fs, 1)))', fontWeight:800, color:'#f43f5e',
                    letterSpacing:'0.08em', marginBottom:8, display:'flex', alignItems:'center', gap:5 }}>
                    <span>💍</span>
                    {detail.families.length > 1 ? `OILALARI (${detail.families.length} TA)` : "TURMUSH O'RTOG'I"}
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                    {(detail.families || []).map((fam, fi) => {
                      const pGender = fam.partner_gender
                      const clr     = pGender === 'male' ? '#6366f1' : '#ec4899'
                      const bg      = isDark
                        ? (pGender === 'male' ? 'linear-gradient(135deg,#1e1b4b,#1e293b)' : 'linear-gradient(135deg,#2d1b2e,#1e293b)')
                        : (pGender === 'male' ? 'linear-gradient(135deg,#eef2ff,#f5f3ff)' : 'linear-gradient(135deg,#fff0f8,#fdf4ff)')
                      const bdr     = pGender === 'male' ? '#c7d2fe' : '#f9a8d4'
                      return (
                        <div key={fam.id}
                          onClick={() => { onClose(); navigate(`/persons/${fam.partner_id}`) }}
                          style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 10px',
                            borderRadius:12, cursor:'pointer', background:bg,
                            border:`1.5px solid ${bdr}`,
                            opacity: fam.is_divorced ? 0.65 : 1,
                            transition:'all 0.15s' }}
                          onMouseEnter={e => (e.currentTarget.style.boxShadow=`0 3px 10px ${clr}30`)}
                          onMouseLeave={e => (e.currentTarget.style.boxShadow='')}>
                          <div style={{ width:40, height:40, borderRadius:12, overflow:'hidden', flexShrink:0,
                            background: pGender==='male' ? '#ddd6fe' : '#fbcfe8',
                            border:`2px solid ${bdr}`,
                            display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(18px * var(--fs, 1))' }}>
                            <PhotoOrIcon src={fam.partner_photo} fallback={pGender === 'male' ? '👨' : '👩'} />
                          </div>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                              <div style={{ fontSize:'max(10.5px, calc(8.5px * var(--fs, 1)))', fontWeight:800, color:clr }}>
                                {detail.families.length > 1 ? `${fi+1}-NIKOH` : 'JUFT'}
                              </div>
                              {fam.is_divorced && (
                                <span style={{ fontSize:'max(10.5px, calc(8px * var(--fs, 1)))', background:'#fee2e2', color:'#dc2626',
                                  padding:'1px 5px', borderRadius:5, fontWeight:700 }}>Ajralgan</span>
                              )}
                            </div>
                            <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700, color: isDark ? '#f1f5f9' : '#0f172a', lineHeight:1.2,
                              overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                              {fam.partner_name}
                            </div>
                            {fam.wedding_date && (
                              <div style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', color: isDark ? '#64748b' : '#94a3b8', marginTop:1 }}>
                                💍 {globalFmtDate(fam.wedding_date)}
                                {fam.divorce_date && ` — 💔 ${globalFmtDate(fam.divorce_date)}`}
                              </div>
                            )}
                          </div>
                          <svg width="12" height="12" fill="none" stroke={clr} viewBox="0 0 24 24" style={{ opacity:0.4, flexShrink:0 }}>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                          </svg>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* ── Farzandlar ── */}
              {detail.children?.length > 0 && (
                <div style={{ background: isDark ? '#1e293b' : 'white', borderRadius:16, padding:'10px 12px',
                  border: isDark ? '1px solid #334155' : '1px solid rgba(245,158,11,0.15)',
                  boxShadow:'0 2px 12px rgba(245,158,11,0.05)' }}>
                  <div style={{ fontSize:'max(10.5px, calc(9.5px * var(--fs, 1)))', fontWeight:800, color:'#d97706', letterSpacing:'0.08em',
                    marginBottom:8, display:'flex', alignItems:'center', gap:5 }}>
                    <span>👶</span> FARZANDLARI ({detail.children.length} TA)
                  </div>
                  {/* Scroll only when more than 4 children */}
                  <div style={{ display:'flex', flexDirection:'column', gap:5,
                    maxHeight: detail.children.length > 4 ? 210 : 'none',
                    overflowY: detail.children.length > 4 ? 'auto' : 'visible' }}>
                    {detail.children.map((c) => (
                      <div key={c.id}
                        onClick={() => { onClose(); navigate(`/persons/${c.id}`) }}
                        style={{
                          display:'flex', alignItems:'center', gap:8,
                          padding:'7px 10px', borderRadius:11, cursor:'pointer',
                          background: isDark
                            ? (c.gender==='male' ? 'linear-gradient(135deg,#1e1b4b,#1e293b)' : 'linear-gradient(135deg,#2d1b2e,#1e293b)')
                            : (c.gender==='male' ? 'linear-gradient(135deg,#eef2ff,#f5f3ff)' : 'linear-gradient(135deg,#fff0f8,#fdf4ff)'),
                          border:`1.5px solid ${c.gender==='male' ? '#c7d2fe' : '#f9a8d4'}`,
                          transition:'all 0.15s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.transform='translateX(2px)'; e.currentTarget.style.boxShadow=`0 3px 8px ${c.gender==='male'?'rgba(99,102,241,0.15)':'rgba(236,72,153,0.15)'}` }}
                        onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow='' }}
                      >
                        <div style={{
                          minWidth:26, height:26, borderRadius:8, flexShrink:0,
                          background: c.gender==='male' ? 'linear-gradient(135deg,#6366f1,#8b5cf6)' : 'linear-gradient(135deg,#ec4899,#db2777)',
                          display:'flex', alignItems:'center', justifyContent:'center',
                          color:'white', fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight:900,
                        }}>
                          {c.child_number || '—'}
                        </div>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700, color: isDark ? '#f1f5f9' : '#0f172a', lineHeight:1.2,
                            overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                            {c.full_name}
                          </div>
                          {c.birth_date && (
                            <div style={{ fontSize:'max(10.5px, calc(9.5px * var(--fs, 1)))', color: isDark ? '#64748b' : '#94a3b8', marginTop:1 }}>
                              {fmtDate(c.birth_date)}{c.death_date ? ` — ${fmtDate(c.death_date)}` : ''}
                            </div>
                          )}
                        </div>
                        <div style={{
                          width:32, height:32, borderRadius:10, overflow:'hidden', flexShrink:0,
                          background: c.gender==='male' ? '#ddd6fe' : '#fbcfe8',
                          border:`2px solid ${c.gender==='male' ? '#a5b4fc' : '#f9a8d4'}`,
                          display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(16px * var(--fs, 1))',
                        }}>
                          <PhotoOrIcon person={c} fallback={c.gender === 'male' ? '👦' : '👧'} />
                        </div>
                        <svg width="12" height="12" fill="none" stroke={c.gender==='male'?'#6366f1':'#ec4899'} viewBox="0 0 24 24" style={{ opacity:0.4, flexShrink:0 }}>
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Bo'sh holat */}
              {!detail.father_name && !detail.mother_name && !detail.families?.length && !detail.children?.length && (
                <div style={{ textAlign:'center', padding:'24px 0', color:'#94a3b8' }}>
                  <div style={{ fontSize:'calc(36px * var(--fs, 1))', marginBottom:8 }}>🌱</div>
                  <div style={{ fontSize:'calc(13px * var(--fs, 1))', fontWeight:600 }}>Oila ma'lumotlari yo'q</div>
                  <div style={{ fontSize:'calc(11px * var(--fs, 1))', marginTop:4 }}>Tahrirlash orqali qo'shing</div>
                </div>
              )}
            </div>
          ) : (
            /* ── Timeline tab ── */
            <div>
              {timelineEvents.length === 0 ? (
                <div style={{ textAlign:'center', padding:'28px 0', color:'#94a3b8' }}>
                  <div style={{ fontSize:'calc(36px * var(--fs, 1))', marginBottom:8 }}>📅</div>
                  <div style={{ fontSize:'calc(13px * var(--fs, 1))', fontWeight:600 }}>Voqealar yo'q</div>
                  <div style={{ fontSize:'calc(11px * var(--fs, 1))', marginTop:4 }}>
                    Eslatmalar qo'shish uchun admin panelga o'ting
                  </div>
                </div>
              ) : (
                <div style={{ position:'relative', paddingLeft:36, paddingBottom:8 }}>
                  {/* Chiziq */}
                  <div style={{
                    position:'absolute', left:13, top:4, bottom:4, width:2,
                    background:`linear-gradient(to bottom,${accent}cc,${accent}22)`,
                    borderRadius:2,
                  }} />

                  {timelineEvents.map((ev, i) => {
                    const year = ev.date ? new Date(ev.date + 'T00:00:00').getFullYear() : null
                    const isMain = !ev.sub
                    return (
                      <div key={i} style={{ display:'flex', gap:10, marginBottom: isMain ? 12 : 8,
                        position:'relative', alignItems:'flex-start' }}>
                        {/* Dot */}
                        <div style={{
                          position:'absolute', left:-28, top: isMain ? 2 : 3,
                          width: isMain ? 22 : 16, height: isMain ? 22 : 16,
                          borderRadius:'50%',
                          background: isMain ? ev.color : '#f8fafc',
                          border:`2.5px solid ${ev.color}`,
                          display:'flex', alignItems:'center', justifyContent:'center',
                          fontSize: isMain ? 10 : 8,
                          boxShadow: isMain ? `0 2px 10px ${ev.color}60` : 'none',
                          color:'white', flexShrink:0,
                          marginLeft: isMain ? 0 : 3,
                        }}>
                          {isMain ? ev.icon : ''}
                        </div>

                        {/* Card */}
                        <div style={{
                          flex:1,
                          background: isMain ? (isDark ? '#1e293b' : 'white') : 'transparent',
                          borderRadius: isMain ? 13 : 8,
                          padding: isMain ? '9px 13px' : '4px 10px',
                          border: isMain ? `1px solid ${ev.color}30` : 'none',
                          boxShadow: isMain ? `0 2px 10px ${ev.color}15` : 'none',
                        }}>
                          {/* Yil badge — faqat sanali eventlarda */}
                          {year && isMain && (
                            <div style={{ display:'flex', alignItems:'center', gap:5, marginBottom:4, flexWrap:'wrap' }}>
                              <div style={{ display:'inline-flex', alignItems:'center', gap:4,
                                padding:'1px 7px', borderRadius:8,
                                background:`${ev.color}15`, color:ev.color,
                                fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight:800 }}>
                                📅 {year}
                                {ev.date && ` · ${fmtDate(ev.date)}`}
                              </div>
                              {ev.ageAtEvent != null && ev.ageAtEvent >= 0 && (
                                <div style={{ display:'inline-flex', alignItems:'center',
                                  padding:'1px 8px', borderRadius:8,
                                  background:`${ev.color}22`, color:ev.color,
                                  fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight:900 }}>
                                  {ev.ageAtEvent} yoshida
                                </div>
                              )}
                            </div>
                          )}

                          <div style={{
                            fontSize: isMain ? 12.5 : 11.5,
                            fontWeight: isMain ? 700 : 500,
                            color: isMain ? (isDark ? '#f1f5f9' : '#0f172a') : (isDark ? '#94a3b8' : '#64748b'),
                            lineHeight:1.35,
                          }}>
                            {ev.label}
                          </div>

                          {/* Sub event date */}
                          {ev.sub && ev.date && (
                            <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:1, flexWrap:'wrap' }}>
                              <span style={{ fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', color:'#94a3b8' }}>{fmtDate(ev.date)}</span>
                              {ev.ageAtEvent != null && ev.ageAtEvent >= 0 && (
                                <span style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', fontWeight:800, color:ev.color, background:`${ev.color}15`, padding:'1px 6px', borderRadius:7 }}>
                                  {ev.ageAtEvent} yoshida
                                </span>
                              )}
                              {ev.ageAtEvent == null && !ev.hideYear && year && (
                                <span style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', color:'#94a3b8', fontWeight:700 }}>{year}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Eslatma qo'shish havolasi */}
              <div style={{ margin:'8px 0 4px', padding:'10px 14px', borderRadius:12,
                background: isDark ? '#0f2a1a' : '#f0fdf4',
                border: isDark ? '1px dashed #166534' : '1px dashed #86efac', textAlign:'center' }}>
                <div style={{ fontSize:'calc(11px * var(--fs, 1))', color: isDark ? '#4ade80' : '#15803d', fontWeight:600 }}>
                  ➕ Yangi voqea qo'shish uchun Admin paneli → Eslatmalar bo'limiga o'ting
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        {!loading && !loadErr && (
          <div style={{ padding:'10px 16px 14px', borderTop: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
            background: isDark ? '#1e293b' : 'white', display:'flex', flexDirection:'column', gap:8, flexShrink:0 }}>

            {/* Focus tugmasi — katta va ko'zga ko'rinarli */}
            {onFocus && (
              <button
                onClick={() => { onFocus(personId); onClose() }}
                style={{
                  width:'100%', padding:'10px', borderRadius:13, cursor:'pointer',
                  fontSize:'calc(13px * var(--fs, 1))', fontWeight:800, transition:'all 0.18s',
                  background: isFocused
                    ? 'linear-gradient(135deg,#f59e0b,#d97706)'
                    : (isDark ? 'rgba(245,158,11,0.12)' : '#fffbeb'),
                  color: isFocused ? 'white' : '#92400e',
                  border: `1.5px solid ${isFocused ? '#f59e0b' : '#fde68a'}`,
                  boxShadow: isFocused ? '0 4px 14px rgba(245,158,11,0.4)' : 'none',
                }}>
                🎯 {isFocused ? "Focus rejimini o'chirish" : 'Shu shaxsga fokuslanish'}
              </button>
            )}

            <div style={{ display:'flex', gap:8 }}>
              <button
                onClick={() => { onClose(); navigate(`/persons/${personId}`) }}
                style={{ flex:1, padding:'10px', borderRadius:13, border:'none', cursor:'pointer',
                  background:accentLight, color:accent, fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:700, transition:'all 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.opacity='0.8'}
                onMouseLeave={e => e.currentTarget.style.opacity='1'}>
                👤 Profil
              </button>
              <button
                onClick={() => {
                  if (!user) { setGuestWarn(true); return }
                  onClose(); navigate(`/persons/${personId}/edit`)
                }}
                style={{
                  flex:2, padding:'10px', borderRadius:13, border:'none', cursor:'pointer',
                  background:`linear-gradient(135deg,${accent},${dead?'#4b5563':male?'#7c3aed':'#db2777'})`,
                  color:'white', fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:700,
                  boxShadow:`0 4px 12px ${accent}50`, transition:'all 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.opacity='0.9'}
                onMouseLeave={e => e.currentTarget.style.opacity='1'}>
                ✏️ Tahrirlash
              </button>
              <button aria-label="Oynani yopish" onClick={onClose} style={{
                padding:'10px 14px', borderRadius:13,
                border: isDark ? '1.5px solid #334155' : '1.5px solid #e2e8f0',
                background: isDark ? '#0f172a' : 'white',
                cursor:'pointer', fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:600,
                color: isDark ? '#94a3b8' : '#94a3b8',
              }}>✕</button>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
      `}</style>
    </div>
  )
}

// ── RelRow: ota-ona / juft satri ──────────────────────────────
function RelRow({ label, name, gender, photo, onClick }) {
  const male = gender === 'male'
  const accent = male ? '#6366f1' : '#ec4899'
  const { isDark } = useThemeStore()
  return (
    <div onClick={onClick || undefined} style={{
      display:'flex', alignItems:'center', gap:10, padding:'8px 12px',
      borderRadius:13, cursor: onClick ? 'pointer' : 'default',
      background: male
        ? (isDark ? 'linear-gradient(135deg,#1e1b4b,#1e293b)' : 'linear-gradient(135deg,#eef2ff,#f5f3ff)')
        : (isDark ? 'linear-gradient(135deg,#2d1b2e,#1e293b)' : 'linear-gradient(135deg,#fff0f8,#fdf4ff)'),
      border:`1.5px solid ${male ? '#c7d2fe' : '#f9a8d4'}`,
      transition:'all 0.15s',
    }}
    onMouseEnter={e => { if (onClick) e.currentTarget.style.transform='translateX(3px)' }}
    onMouseLeave={e => { e.currentTarget.style.transform='' }}>
      {/* Avatar: rasm yoki ikonka */}
      <div style={{
        width:40, height:40, borderRadius:12, overflow:'hidden', flexShrink:0,
        background: male ? '#ddd6fe' : '#fbcfe8',
        border:`2px solid ${male ? '#a5b4fc' : '#f9a8d4'}`,
        display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(20px * var(--fs, 1))',
        boxShadow:`0 2px 8px ${accent}25`,
      }}>
        <PhotoOrIcon src={photo} fallback={male ? '👨' : '👩'} />
      </div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontSize:'max(10.5px, calc(9.5px * var(--fs, 1)))', fontWeight:700, color:accent,
          textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:1 }}>{label}</div>
        <div style={{ fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:700, color: isDark ? '#f1f5f9' : '#0f172a', lineHeight:1.2 }}>{name}</div>
      </div>
      {onClick && (
        <svg width="14" height="14" fill="none" stroke={accent} viewBox="0 0 24 24" style={{ opacity:0.5, flexShrink:0 }}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
        </svg>
      )}
    </div>
  )
}

// ── ModalSection ──────────────────────────────────────────────
function ModalSection({ icon, title, accent, children }) {
  const { isDark } = useThemeStore()
  return (
    <div style={{ background: isDark ? '#1e293b' : 'white', borderRadius:16, overflow:'hidden',
      border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
      boxShadow:'0 1px 6px rgba(0,0,0,0.05)' }}>
      <div style={{ padding:'8px 12px 6px', display:'flex', alignItems:'center', gap:6,
        borderBottom: isDark ? '1px solid #334155' : '1px solid #f1f5f9' }}>
        <span style={{ fontSize:'calc(13px * var(--fs, 1))' }}>{icon}</span>
        <span style={{ fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight:800, color:'#94a3b8',
          textTransform:'uppercase', letterSpacing:'0.07em' }}>{title}</span>
      </div>
      <div style={{ padding:'10px 12px' }}>{children}</div>
    </div>
  )
}

function InfoSection({ icon, title, children }) {
  const { isDark } = useThemeStore()
  return (
    <div style={{ background: isDark ? '#0f172a' : '#f8fafc', borderRadius:14, padding:'12px 14px',
      border: isDark ? '1px solid #334155' : '1px solid #f1f5f9' }}>
      <div style={{ fontSize:'calc(11px * var(--fs, 1))', fontWeight:700, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:10 }}>
        {icon} {title}
      </div>
      {children}
    </div>
  )
}

function InfoRow({ label, value, color }) {
  const { isDark } = useThemeStore()
  return (
    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'4px 0' }}>
      <span style={{ fontSize:'calc(12px * var(--fs, 1))', color: isDark ? '#94a3b8' : '#64748b' }}>{label}</span>
      <span style={{ fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, color: color || (isDark ? '#f1f5f9' : '#0f172a') }}>{value}</span>
    </div>
  )
}
