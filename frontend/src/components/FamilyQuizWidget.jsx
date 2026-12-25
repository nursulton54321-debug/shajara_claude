import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import useThemeStore from '../store/themeStore'
import { calcAge, isDead } from '../utils/familyStats'

// Oila a'zolari haqida interaktiv faktlar va savollar (Dashboard uchun)
// Yosh hisobi bitta joyda — utils/familyStats.js (kalendar bo'yicha)
const ageFrom = (birth, end) => calcAge(birth, end)
function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)]

export const QUIZ_KEYFRAMES = `
@keyframes floatY {
  0%,100% { transform: translateY(0px) }
  50%      { transform: translateY(-7px) }
}
@keyframes floatY2 {
  0%,100% { transform: translateY(0px) }
  50%      { transform: translateY(-5px) }
}
@keyframes pulse-glow {
  0%,100% { box-shadow: 0 0 0 0 rgba(99,102,241,0) }
  50%      { box-shadow: 0 0 0 8px rgba(99,102,241,0.18) }
}
@keyframes countUp {
  from { opacity:0; transform: translateY(14px) scale(0.85) }
  to   { opacity:1; transform: translateY(0) scale(1) }
}
@keyframes shimmer {
  0%   { background-position: -200% center }
  100% { background-position:  200% center }
}
@keyframes revIn {
  from { opacity:0; transform: translateY(8px) }
  to   { opacity:1; transform: translateY(0) }
}
@keyframes bounceIn {
  0%   { transform: scale(0.7); opacity:0 }
  60%  { transform: scale(1.1); opacity:1 }
  100% { transform: scale(1) }
}
@keyframes slideUp {
  from { opacity:0; transform: translateY(20px) }
  to   { opacity:1; transform: translateY(0) }
}
@keyframes wiggle {
  0%,100% { transform: rotate(0deg) }
  25%      { transform: rotate(-12deg) }
  75%      { transform: rotate(12deg) }
}
@keyframes heartbeat {
  0%,100% { transform: scale(1) }
  15%      { transform: scale(1.25) }
  30%      { transform: scale(1) }
  45%      { transform: scale(1.15) }
}
`

export default function FamilyQuizWidget({ stats, persons }) {
  const { isDark } = useThemeStore()
  const navigate   = useNavigate()
  const [cards, setCards] = useState([])
  const [idx, setIdx]     = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [selected, setSelected] = useState(null)
  const [anim, setAnim]   = useState(false)

  const buildGraph = useCallback((ps) => {
    const pm = {}
    ps.forEach(p => { pm[p.id] = p })
    const childrenOf = {}
    ps.forEach(p => {
      if (p.father_id) { childrenOf[p.father_id] = childrenOf[p.father_id] || []; childrenOf[p.father_id].push(p) }
      if (p.mother_id) { childrenOf[p.mother_id] = childrenOf[p.mother_id] || []; childrenOf[p.mother_id].push(p) }
    })
    const siblingsOf = (p) => {
      const s = new Set()
      if (p.father_id) (childrenOf[p.father_id]||[]).forEach(c => { if (c.id!==p.id) s.add(c) })
      if (p.mother_id) (childrenOf[p.mother_id]||[]).forEach(c => { if (c.id!==p.id) s.add(c) })
      return [...s]
    }
    const grandparentsOf = (p) => {
      const gps = []
      const add = (pid) => { const par = pm[pid]; if (!par) return; if (par.father_id && pm[par.father_id]) gps.push(pm[par.father_id]); if (par.mother_id && pm[par.mother_id]) gps.push(pm[par.mother_id]) }
      if (p.father_id) add(p.father_id)
      if (p.mother_id) add(p.mother_id)
      return gps
    }
    const unclesAuntsOf = (p) => {
      const ua = []
      const addParSibs = (pid) => { const par = pm[pid]; if (par) siblingsOf(par).forEach(s => ua.push(s)) }
      if (p.father_id) addParSibs(p.father_id)
      if (p.mother_id) addParSibs(p.mother_id)
      return ua
    }
    const grandchildrenOf = (p) => {
      const gc = []
      ;(childrenOf[p.id]||[]).forEach(c => { (childrenOf[c.id]||[]).forEach(gc2 => gc.push(gc2)) })
      return gc
    }
    return { pm, childrenOf, siblingsOf, grandparentsOf, unclesAuntsOf, grandchildrenOf }
  }, [])

  const buildCards = useCallback(() => {
    if (!stats || persons.length < 2) return []
    const { pm, childrenOf, siblingsOf, grandparentsOf, unclesAuntsOf, grandchildrenOf } = buildGraph(persons)
    const all = [...persons]
    const res = []
    const name = (p) => p?.full_name || '—'

    const byBirth = all.filter(p=>p.birth_date).sort((a,b)=>new Date(a.birth_date)-new Date(b.birth_date))
    const oldest  = byBirth[0]
    const youngest= all.filter(p=>p.birth_date&&!isDead(p)).sort((a,b)=>new Date(b.birth_date)-new Date(a.birth_date))[0]
    const topParent = all.map(p=>({...p,kc:(childrenOf[p.id]||[]).length})).sort((a,b)=>b.kc-a.kc)[0]

    if (oldest) {
      // Vafot etgan, sanasi noma'lum bo'lsa yoshi aytilmaydi
      const age = isDead(oldest) && !oldest.death_date ? null : ageFrom(oldest.birth_date, oldest.death_date)
      res.push({ type:'fact', icon:'🧓', title:"Eng katta a'zo", accent:'#f59e0b',
        text:`${name(oldest)} — oilangizning eng katta a'zosi${age!=null?(oldest.death_date?`, ${age} yil yashagan`:`, ${age} yoshda`):''}!`,
        personId:oldest.id })
    }
    if (youngest) {
      const age = ageFrom(youngest.birth_date, null)
      res.push({ type:'fact', icon:'👶', title:"Eng yosh a'zo", accent:'#10b981',
        text:`${name(youngest)} — oilangizning eng yosh a'zosi${age!=null?`, atigi ${age} yosh`:''}!`,
        personId:youngest.id })
    }
    if (topParent?.kc > 0) {
      res.push({ type:'fact', icon:'👨‍👧‍👦', title:"Eng ko'p farzand", accent:'#6366f1',
        text:`${name(topParent)} — ${topParent.kc} ta farzandning ${topParent.gender==='male'?'otasi':'onasi'}!`,
        personId:topParent.id })
    }
    const withGPs = all.filter(p => grandparentsOf(p).length > 0)
    if (withGPs.length) {
      const p = rnd(withGPs)
      const gps = grandparentsOf(p)
      res.push({ type:'fact', icon:'👴', title:'Bobo/Buvi', accent:'#8b5cf6',
        text:`${name(p)}ning ${gps.length === 1 ? (gps[0].gender==='male'?'bobosi':'buvisi') : 'bobo va buvisi'}: ${gps.map(name).join(' va ')}.`,
        personId: p.id })
    }
    const withParents = all.filter(p => (p.father_id && pm[p.father_id]) || (p.mother_id && pm[p.mother_id]))
    if (withParents.length >= 2) {
      const child = rnd(withParents)
      const isFather = child.father_id && pm[child.father_id]
      const parent   = isFather ? pm[child.father_id] : pm[child.mother_id]
      const role     = isFather ? 'otasi' : 'onasi'
      const wrong    = shuffle(all.filter(p=>p.id!==parent.id&&p.id!==child.id)).slice(0,3)
      if (wrong.length >= 2) {
        res.push({ type:'quiz', icon:'👨‍👧', title:"Qarindoshlik savoli", accent:'#6366f1',
          question:`${name(child)}ning ${role} kim?`,
          options: shuffle([{label:name(parent),correct:true},...wrong.map(p=>({label:name(p),correct:false}))]).slice(0,4),
          explanation:`To'g'ri! ${name(parent)} — ${name(child)}ning ${role}.`,
          relatedId: child.id })
      }
    }
    const withChildren = all.filter(p => (childrenOf[p.id]||[]).length > 0)
    if (withChildren.length) {
      const parent = rnd(withChildren)
      const kids   = childrenOf[parent.id] || []
      const oneKid = rnd(kids)
      const wrong  = shuffle(all.filter(p=>!kids.includes(p)&&p.id!==parent.id)).slice(0,3)
      if (wrong.length >= 2 && oneKid) {
        const role = parent.gender==='male' ? 'otasi' : 'onasi'
        res.push({ type:'quiz', icon:'👶', title:"Farzand savoli", accent:'#10b981',
          question:`${name(oneKid)}ning ${role} kim?`,
          options: shuffle([{label:name(parent),correct:true},...wrong.map(p=>({label:name(p),correct:false}))]).slice(0,4),
          explanation:`To'g'ri! ${name(parent)} — ${name(oneKid)}ning ${role}.`,
          relatedId: oneKid.id })
      }
    }
    const withSibs = all.filter(p => siblingsOf(p).length > 0)
    if (withSibs.length) {
      const p    = rnd(withSibs)
      const sibs = siblingsOf(p)
      const sib  = rnd(sibs)
      const role = p.gender==='male' ? (sib.gender==='male'?'akasi/ukasi':'singlisi/opasi') : (sib.gender==='male'?'akasi/ukasi':'opasi/singlisi')
      res.push({ type:'fact', icon:'👫', title:"Aka-uka / Opa-singil", accent:'#f43f5e',
        text:`${name(p)} va ${name(sib)} — bir-birlarining ${role}!`, personId: p.id })
    }
    const withGrandkids = all.filter(p => grandchildrenOf(p).length > 0)
    if (withGrandkids.length) {
      const gp  = rnd(withGrandkids)
      const gcs = grandchildrenOf(gp)
      const gc  = rnd(gcs)
      const wrong = shuffle(all.filter(p=>!gcs.includes(p)&&p.id!==gp.id)).slice(0,3)
      if (wrong.length >= 2 && gc) {
        const role = gp.gender==='male' ? 'bobosi' : 'buvisi'
        res.push({ type:'quiz', icon:'👴', title:"Bobo/Buvi savoli", accent:'#8b5cf6',
          question:`${name(gc)}ning ${role} kim?`,
          options: shuffle([{label:name(gp),correct:true},...wrong.map(p=>({label:name(p),correct:false}))]).slice(0,4),
          explanation:`To'g'ri! ${name(gp)} — ${name(gc)}ning ${role}.`,
          relatedId: gc.id })
      }
    }
    const withUA = all.filter(p => unclesAuntsOf(p).length > 0)
    if (withUA.length) {
      const p   = rnd(withUA)
      const uas = unclesAuntsOf(p)
      const ua  = rnd(uas)
      const role= ua.gender==='male' ? "tog'asi/amakisi" : "xolasi/ammasi"
      res.push({ type:'fact', icon:'🤝', title:"Tog'a / Xola / Amma", accent:'#0ea5e9',
        text:`${name(ua)} — ${name(p)}ning ${role}!`, personId: p.id })
    }
    const withNephews = all.filter(p => {
      const sibs = siblingsOf(p)
      return sibs.some(s => (childrenOf[s.id]||[]).length > 0)
    })
    if (withNephews.length) {
      const p    = rnd(withNephews)
      const sibs = siblingsOf(p).filter(s => (childrenOf[s.id]||[]).length > 0)
      if (sibs.length) {
        const sib     = rnd(sibs)
        const nephew  = rnd(childrenOf[sib.id]||[])
        const role    = nephew?.gender==='male' ? "jiyani (o'g'il)" : "jiyani (qiz)"
        if (nephew) {
          res.push({ type:'fact', icon:'👦', title:"Jiyan", accent:'#f97316',
            text:`${name(nephew)} — ${name(p)}ning ${role}!`, personId: nephew.id })
        }
      }
    }
    res.push({ type:'riddle', icon:'🧩', title:'Topishmoq', accent:'#0ea5e9',
      question:"Otamning akasining o'g'li menga nima bo'ladi?",
      answer:"Amakivachcha (cousin)! 👨‍👦\nOtangizning aka-ukasining farzandi — amakivachchangiz." })
    res.push({ type:'riddle', icon:'🌳', title:'Shajara bilim', accent:'#10b981',
      question:"Onaning onasi kimga buvi bo'ladi?\nOtaning otasi kimga bobo bo'ladi?",
      answer:"Ikkalasi ham nevaraga buvi va bobo bo'ladi! 👴👵\nNevara — bobo va buvining avlodi." })
    res.push({ type:'riddle', icon:'🤔', title:'Mulohaza', accent:'#7c3aed',
      question:`Agar har bir a'zoning 2 ta farzandi bo'lsa,\n${stats.total} kishili oilangiz\n3 avloddan keyin nechta bo'ladi?`,
      answer:`Taxminan ${stats.total*4}–${stats.total*8} kishi!\nShuning uchun shajara saqlash juda muhim 📚` })
    res.push({ type:'riddle', icon:'❓', title:'Qarindoshlik', accent:'#f43f5e',
      question:"Otamning singlisi menga nima bo'ladi?\nOnaming akasi menga nima bo'ladi?",
      answer:"Otangizning singlisi — ammangiz! 👩\nOnangizning akasi — tog'angiz! 👨" })
    if (stats.total > 1) {
      res.push({ type:'quiz', icon:'🎯', title:"Statistika savoli", accent:'#7c3aed',
        question:`Oilangizda jami nechta a'zo bor?`,
        options: shuffle([stats.total,Math.max(1,stats.total-2),stats.total+3,Math.max(1,stats.total+1)]
          .filter((v,i,a)=>a.indexOf(v)===i).slice(0,4))
          .map(v=>({label:`${v} ta`,correct:v===stats.total})),
        explanation:`To'g'ri! Oilangizda hozirda ${stats.total} ta a'zo.` })
    }
    if (stats.male > 0 && stats.female > 0) {
      res.push({ type:'quiz', icon:'⚥', title:"Jins nisbati", accent:'#ec4899',
        question:"Oilangizda kimlar ko'proq — erkaklar yoki ayollar?",
        options:[
          {label:`👨 Erkaklar (${stats.male})`, correct:stats.male>stats.female},
          {label:`👩 Ayollar (${stats.female})`,  correct:stats.female>stats.male},
          {label:`🤝 Teng (${stats.male})`,       correct:stats.male===stats.female},
        ],
        explanation:(stats.male>stats.female?'Erkaklar':stats.male===stats.female?'Teng':'Ayollar') + " ko'proq — " + Math.max(stats.male,stats.female) + " ta!" })
    }
    return shuffle(res)
  }, [stats, persons, buildGraph])

  useEffect(() => {
    const c = buildCards()
    setCards(c); setIdx(0); setRevealed(false); setSelected(null)
  }, [buildCards])

  const go = useCallback((dir) => {
    setAnim(true)
    setTimeout(() => {
      setIdx(i => (i+dir+cards.length) % Math.max(cards.length,1))
      setRevealed(false); setSelected(null); setAnim(false)
    }, 170)
  }, [cards.length])

  if (!cards.length) return null
  const card = cards[idx]
  const acc  = card.accent
  const mLabel = {fact:'💡 Qiziqarli fakt', quiz:'🎯 Test savoli', riddle:'🧩 Topishmoq'}[card.type]

  return (
    <div style={{
      borderRadius:18, overflow:'hidden',
      background: isDark ? `linear-gradient(135deg,${acc}18,#1e293b)` : `linear-gradient(135deg,${acc}08,#fff)`,
      border: `1.5px solid ${acc}35`,
      boxShadow: `0 6px 24px ${acc}18`,
    }}>
      {/* Header */}
      <div style={{
        background: `linear-gradient(135deg,${acc},${acc}cc)`,
        padding: '9px 16px',
        display:'flex', alignItems:'center', justifyContent:'space-between',
      }}>
        <span style={{ fontSize:'calc(12px * var(--fs, 1))', fontWeight:900, color:'white', letterSpacing:'.07em', textTransform:'uppercase' }}>
          {mLabel}
        </span>
        <div style={{ display:'flex', gap:5 }}>
          {cards.map((_,i) => (
            <div key={i}
              onClick={() => { if(i!==idx){ setAnim(true); setTimeout(()=>{ setIdx(i); setRevealed(false); setSelected(null); setAnim(false) },150) }}}
              style={{
                width:i===idx?16:6, height:6, borderRadius:4, cursor:'pointer',
                background: i===idx?'white':'rgba(255,255,255,.35)',
                transition:'all .22s cubic-bezier(0.34,1.56,0.64,1)',
              }}/>
          ))}
        </div>
      </div>

      {/* Body */}
      <div style={{
        padding: '16px 18px 10px', minHeight:130,
        transition: 'opacity 0.17s, transform 0.17s',
        opacity: anim ? 0 : 1,
        transform: anim ? 'translateY(5px) scale(0.98)' : 'none',
      }}>
        {card.type==='fact' && (
          <div style={{ display:'flex', gap:13, alignItems:'flex-start' }}>
            <div style={{
              width:48, height:48, borderRadius:14, flexShrink:0,
              background:`${acc}20`, display:'flex', alignItems:'center', justifyContent:'center',
              fontSize:'calc(24px * var(--fs, 1))', border:`1.5px solid ${acc}35`,
              animation:'floatY2 3s ease infinite',
            }}>{card.icon}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight:900, color:acc, textTransform:'uppercase',
                letterSpacing:'.08em', marginBottom:5 }}>{card.title}</div>
              <p style={{ fontSize:'calc(14px * var(--fs, 1))', fontWeight:600, lineHeight:1.55, color:isDark?'#e2e8f0':'#1e293b', margin:0 }}>
                {card.text}
              </p>
              {card.personId && (
                <button onClick={() => navigate(`/persons/${card.personId}`)}
                  style={{
                    marginTop:10, fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700, color:acc,
                    background:`${acc}14`, border:`1px solid ${acc}30`,
                    borderRadius:9, padding:'5px 13px', cursor:'pointer',
                    display:'inline-flex', alignItems:'center', gap:5,
                    transition:'all 0.18s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background=acc; e.currentTarget.style.color='white' }}
                  onMouseLeave={e => { e.currentTarget.style.background=`${acc}14`; e.currentTarget.style.color=acc }}>
                  👤 Profilni ko'rish →
                </button>
              )}
            </div>
          </div>
        )}

        {card.type==='quiz' && (
          <div>
            <div style={{ display:'flex', gap:11, marginBottom:12 }}>
              <span style={{ fontSize:'calc(22px * var(--fs, 1))', flexShrink:0, animation:'bounceIn 0.4s ease' }}>{card.icon}</span>
              <p style={{ fontSize:'calc(14px * var(--fs, 1))', fontWeight:700, lineHeight:1.5, color:isDark?'#e2e8f0':'#1e293b', margin:0 }}>
                {card.question}
              </p>
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:7 }}>
              {(card.options||[]).map((opt, oi) => {
                const done = revealed || selected !== null
                const isSel = selected === oi
                const bg = !done ? (isDark?'#1e293b':'#f8fafc')
                  : opt.correct ? '#d1fae5' : isSel ? '#fee2e2' : (isDark?'#1e293b':'#f8fafc')
                const bdr = !done ? `1.5px solid ${isDark?'#334155':'#e2e8f0'}`
                  : opt.correct ? '1.5px solid #10b981' : isSel ? '1.5px solid #ef4444'
                  : `1.5px solid ${isDark?'#334155':'#e2e8f0'}`
                const clr = !done ? (isDark?'#e2e8f0':'#374151')
                  : opt.correct ? '#065f46' : isSel ? '#991b1b' : (isDark?'#64748b':'#9ca3af')
                return (
                  <button key={oi} disabled={!!done}
                    onClick={() => { setSelected(oi); setRevealed(true) }}
                    style={{
                      background:bg, border:bdr, color:clr, borderRadius:11,
                      padding:'9px 13px', textAlign:'left', fontSize:'calc(13px * var(--fs, 1))', fontWeight:600,
                      display:'flex', alignItems:'center', gap:8, cursor: done?'default':'pointer',
                      transition:'transform 0.15s cubic-bezier(0.34,1.56,0.64,1)',
                    }}
                    onMouseEnter={e => { if (!done) e.currentTarget.style.transform='translateX(4px)' }}
                    onMouseLeave={e => { e.currentTarget.style.transform='none' }}>
                    <span style={{
                      width:22, height:22, borderRadius:6, flexShrink:0, fontSize:'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight:900,
                      background: opt.correct&&revealed ? '#10b981' : isSel&&!opt.correct ? '#ef4444' : `${acc}20`,
                      color: opt.correct&&revealed ? 'white' : isSel&&!opt.correct ? 'white' : acc,
                      display:'flex', alignItems:'center', justifyContent:'center',
                    }}>
                      {revealed ? (opt.correct?'✓':isSel?'✗':String.fromCharCode(65+oi)) : String.fromCharCode(65+oi)}
                    </span>
                    {opt.label}
                  </button>
                )
              })}
            </div>
            {revealed && (
              <div style={{
                marginTop:10, padding:'9px 13px', borderRadius:12, animation:'revIn 0.28s',
                background: selected!==null&&card.options?.[selected]?.correct ? '#d1fae5' : '#fef3c7',
                border: `1px solid ${selected!==null&&card.options?.[selected]?.correct?'#10b981':'#f59e0b'}`,
                fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:600, display:'flex', gap:7,
                color: selected!==null&&card.options?.[selected]?.correct ? '#065f46' : '#92400e',
              }}>
                <span style={{ flexShrink:0 }}>{selected!==null&&card.options?.[selected]?.correct ? '🎉' : '💡'}</span>
                <span>{card.explanation}</span>
              </div>
            )}
            {!revealed && (
              <p style={{ fontSize:'calc(11px * var(--fs, 1))', color:'#94a3b8', margin:'8px 0 0', fontStyle:'italic' }}>
                Javobni tanlang 👆
              </p>
            )}
          </div>
        )}

        {card.type==='riddle' && (
          <div>
            <div style={{ display:'flex', gap:11, marginBottom:12 }}>
              <span style={{ fontSize:'calc(22px * var(--fs, 1))', flexShrink:0 }}>{card.icon}</span>
              <p style={{
                fontSize:'calc(14px * var(--fs, 1))', fontWeight:700, lineHeight:1.55,
                color:isDark?'#e2e8f0':'#1e293b', margin:0, whiteSpace:'pre-line',
              }}>{card.question}</p>
            </div>
            {!revealed ? (
              <button onClick={() => setRevealed(true)} style={{
                background:`linear-gradient(135deg,${acc},${acc}bb)`, color:'white',
                border:'none', borderRadius:12, padding:'10px 0', fontSize:'calc(13px * var(--fs, 1))', fontWeight:700,
                cursor:'pointer', width:'100%', boxShadow:`0 4px 14px ${acc}40`,
                transition:'all 0.18s',
              }}
                onMouseEnter={e => { e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.boxShadow=`0 8px 20px ${acc}55` }}
                onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow=`0 4px 14px ${acc}40` }}>
                🔍 Javobni ko'rish
              </button>
            ) : (
              <div style={{
                padding:'11px 15px', borderRadius:13, animation:'revIn 0.28s',
                background:`${acc}14`, border:`1.5px solid ${acc}30`,
                fontSize:'calc(13.5px * var(--fs, 1))', fontWeight:600, lineHeight:1.55,
                color:isDark?'#e2e8f0':'#1e293b', whiteSpace:'pre-line',
              }}>
                ✨ {card.answer}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{
        padding:'8px 16px 13px', display:'flex', alignItems:'center',
        justifyContent:'space-between', borderTop:`1px solid ${acc}20`,
      }}>
        <button onClick={() => go(-1)} style={{
          padding:'6px 14px', borderRadius:9, fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:600, cursor:'pointer',
          background: isDark?'#1e293b':'#f8fafc',
          border:`1px solid ${isDark?'#334155':'#e2e8f0'}`,
          color: isDark?'#94a3b8':'#64748b',
          transition:'all 0.15s',
        }}
          onMouseEnter={e => { e.currentTarget.style.borderColor=acc; e.currentTarget.style.color=acc }}
          onMouseLeave={e => { e.currentTarget.style.borderColor=isDark?'#334155':'#e2e8f0'; e.currentTarget.style.color=isDark?'#94a3b8':'#64748b' }}>
          ← Oldingi
        </button>
        <span style={{ fontSize:'calc(11px * var(--fs, 1))', color:isDark?'#64748b':'#9ca3af', fontWeight:700 }}>
          {idx+1} / {cards.length}
        </span>
        <button onClick={() => go(1)} style={{
          padding:'6px 14px', borderRadius:9, fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:800, cursor:'pointer',
          background:`linear-gradient(135deg,${acc},${acc}bb)`, border:'none',
          color:'white', boxShadow:`0 3px 12px ${acc}40`, transition:'all 0.15s',
        }}
          onMouseEnter={e => { e.currentTarget.style.transform='translateY(-1px)'; e.currentTarget.style.boxShadow=`0 6px 18px ${acc}50` }}
          onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow=`0 3px 12px ${acc}40` }}>
          Keyingi →
        </button>
      </div>
    </div>
  )
}
