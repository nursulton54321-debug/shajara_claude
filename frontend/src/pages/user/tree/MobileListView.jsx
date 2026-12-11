// ── Mobil ro'yxat ko'rinishi ─────────────────────────────────────
//
// Kichik ekranda daraxt o'rniga ko'rsatiladigan avlodlar ro'yxati.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useThemeStore from '../../../store/themeStore'
import PhotoOrIcon from '../../../components/PhotoOrIcon'
import { fmtDate } from './treeConstants'
import { isDead, ageLabel } from '../../../utils/familyStats'
import { computeGenerations } from './treeLayout'

// ── MobileListView ─────────────────────────────────────────────
export function MobileListView({ rawPersons, onPersonClick, toolbarSearch = '', user }) {
  const [q, setQ]       = useState('')
  const { isDark }      = useThemeStore()
  const navigate        = useNavigate()

  // Toolbar qidiruvini ham, ichki qidiruvni ham hisobga olamiz
  const activeQ = (toolbarSearch || q).trim()

  const genMap = rawPersons.length ? computeGenerations(rawPersons) : {}

  const filtered = rawPersons.filter(p => {
    if (!activeQ) return true
    const lq = activeQ.toLowerCase()
    return (
      p.full_name?.toLowerCase().includes(lq) ||
      p.birth_place?.toLowerCase().includes(lq)
    )
  })

  // Avlodlar bo'yicha guruhlash
  const byGen = {}
  filtered.forEach(p => {
    const g = (genMap[p.id] ?? 0) + 1
    if (!byGen[g]) byGen[g] = []
    byGen[g].push(p)
  })
  const gens = Object.keys(byGen).map(Number).sort((a, b) => a - b)

  const textPrimary   = isDark ? '#f1f5f9' : '#0f172a'
  const textSecondary = isDark ? '#94a3b8' : '#64748b'
  const cardBg        = isDark ? '#1e293b' : 'white'
  const border        = isDark ? '#334155' : '#e2e8f0'

  return (
    <div style={{ flex:1, overflowY:'auto', padding:'10px 12px',
      background: isDark ? '#0f172a' : '#f8fafc', display:'flex', flexDirection:'column', gap:10 }}>

      {/* Result count — faqat qidiruv faol bo'lganda */}
      {activeQ && (
        <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', color:textSecondary, fontWeight:600 }}>
          🔍 "{activeQ}" bo'yicha {filtered.length} ta natija
        </div>
      )}

      {/* Groups */}
      {gens.length === 0 ? (
        <div style={{ textAlign:'center', padding:'40px 0', color:textSecondary }}>
          <div style={{ fontSize:'calc(40px * var(--fs, 1))', marginBottom:8 }}>🔍</div>
          <div style={{ fontSize:'calc(14px * var(--fs, 1))', fontWeight:600 }}>Natija topilmadi</div>
        </div>
      ) : gens.map(gen => (
        <div key={gen}>
          {/* Generation header */}
          {!q && (
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
              <div style={{ height:1, flex:1, background:border }}/>
              <div style={{ padding:'3px 12px', borderRadius:20, fontSize:'calc(11px * var(--fs, 1))', fontWeight:800,
                background:'linear-gradient(135deg,#6366f1,#7c3aed)', color:'white',
                boxShadow:'0 2px 8px rgba(99,102,241,.3)', flexShrink:0 }}>
                {gen}-avlod · {byGen[gen].length} kishi
              </div>
              <div style={{ height:1, flex:1, background:border }}/>
            </div>
          )}

          {/* Person cards */}
          <div style={{ display:'flex', flexDirection:'column', gap:7 }}>
            {byGen[gen].sort((a,b) => (a.child_number||99)-(b.child_number||99)).map(p => {
              const male = p.gender === 'male'
              const dead = isDead(p)
              const accent = dead ? '#6b7280' : male ? '#6366f1' : '#ec4899'
              // Vafot etgan odamga "96 yosh" deyish uni tirikdek ko'rsatadi;
              // ageLabel vafot sanasini hisobga oladi va "yil yashagan" deydi
              const yoshi = ageLabel(p)

              return (
                <div key={p.id}
                  onClick={() => onPersonClick(p.id)}
                  style={{ display:'flex', alignItems:'center', gap:11,
                    padding:'10px 12px', borderRadius:14, cursor:'pointer',
                    background:cardBg,
                    border:`1.5px solid ${dead ? border : accent + '30'}`,
                    boxShadow: dead ? 'none' : `0 2px 10px ${accent}12`,
                    opacity: dead ? 0.72 : 1,
                    transition:'all .15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform='translateX(3px)'; e.currentTarget.style.boxShadow=`0 4px 16px ${accent}22` }}
                  onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow=dead?'none':`0 2px 10px ${accent}12` }}>

                  {/* Avatar */}
                  <div style={{ width:44, height:44, borderRadius:13, flexShrink:0, overflow:'hidden',
                    border:`2px solid ${accent}`, background: male ? '#eef2ff' : '#fff0f8',
                    display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(22px * var(--fs, 1))',
                    position:'relative' }}>
                    <PhotoOrIcon person={p} />
                    {dead && (
                      <div style={{ position:'absolute', top:-4, right:-4, width:16, height:16,
                        borderRadius:'50%', background:'#6b7280', border:'2px solid white',
                        display:'flex', alignItems:'center', justifyContent:'center',
                        fontSize:'calc(7px * var(--fs, 1))', color:'white', fontWeight:900 }}>🌿</div>
                    )}
                    {p.child_number && (
                      <div style={{ position:'absolute', bottom:-4, left:-4, width:16, height:16,
                        borderRadius:'50%', background:'#f97316', border:'2px solid white',
                        display:'flex', alignItems:'center', justifyContent:'center',
                        fontSize:'calc(7px * var(--fs, 1))', color:'white', fontWeight:900 }}>{p.child_number}</div>
                    )}
                  </div>

                  {/* Info */}
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:'calc(13.5px * var(--fs, 1))', fontWeight:800, color:textPrimary,
                      lineHeight:1.2, marginBottom:2,
                      overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                      {p.full_name}
                    </div>
                    <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
                      {p.birth_date && (
                        <span style={{ fontSize:'calc(11px * var(--fs, 1))', color:textSecondary }}>
                          🎂 {fmtDate(p.birth_date)}{yoshi ? ` · ${yoshi}` : ''}
                        </span>
                      )}
                      {p.birth_place && (
                        <span style={{ fontSize:'calc(11px * var(--fs, 1))', color:textSecondary }}>
                          📍 {p.birth_place}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div style={{ display:'flex', flexDirection:'column', gap:5, flexShrink:0 }}>
                    <button
                      onClick={e => { e.stopPropagation(); navigate(`/persons/${p.id}/edit`) }}
                      style={{ padding:'4px 10px', borderRadius:8, fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:700,
                        border:'none', cursor:'pointer',
                        background:'linear-gradient(135deg,#6366f1,#7c3aed)', color:'white' }}>
                      ✏️ Tahrir
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {/* Add button — faqat login qilganlarga */}
      {user && (
        <button onClick={() => navigate('/persons/add')}
          style={{ padding:'13px', borderRadius:14, border:'none', cursor:'pointer',
            background:'linear-gradient(135deg,#10b981,#059669)', color:'white',
            fontSize:'calc(14px * var(--fs, 1))', fontWeight:800, marginTop:4,
            boxShadow:'0 4px 16px rgba(16,185,129,.35)',
            transition:'all .2s' }}
          onMouseEnter={e => e.currentTarget.style.transform='translateY(-2px)'}
          onMouseLeave={e => e.currentTarget.style.transform=''}>
          ➕ Yangi shaxs qo'shish
        </button>
      )}
    </div>
  )
}
