// ── Daraxt tugunlari va bog'lanishlari ───────────────────────────
//
// ReactFlow chizadigan har bir element: shaxs kartasi, juftlik
// tuguni, avlod yorlig'i va uchta bog'lanish turi.
import { useState, useContext } from 'react'
import { Handle, Position } from '@xyflow/react'
import { createPortal } from 'react-dom'
import useThemeStore from '../../../store/themeStore'
import PhotoOrIcon from '../../../components/PhotoOrIcon'
import { PW, PH, CW, HoverCtx, fmtDate, calcAge } from './treeConstants'

// ── PersonNode ─────────────────────────────────────────────────
function PersonNode({ data }) {
  const male      = data.gender === 'male'
  const dead      = !!data.death_date || !!data.deceased || !!data.is_deceased   // barcha deceased belgilari
  const dimmed    = data.dimDeceased && dead
  const showGray  = dimmed   // faqat dimmed rejimda kulrang ko'rsatiladi
  const isFocused = data.isFocused
  // Hover-highlight: Context orqali o'qiladi (ReactFlow node memo'ni chetlab o'tadi)
  const { hoveredId, connectedIds } = useContext(HoverCtx)
  const dimByHover = !!(hoveredId && !connectedIds?.has(String(data.id)))
  const { isDark } = useThemeStore()
  const [hoverPos, setHoverPos] = useState(null)

  // Odatda barcha kartalar bir xil ko'rinadi (jins bo'yicha rang)
  // Faqat "Vafot etgan" rejimida vafot etganlar kulrang bo'ladi
  const accent  = showGray ? '#94a3b8' : male ? '#818cf8' : '#f472b6'
  const accent2 = showGray ? '#64748b' : male ? '#6366f1' : '#ec4899'
  const gFrom   = showGray
    ? (isDark ? '#1e293b' : '#f8fafc')
    : male
      ? (isDark ? '#1e1b4b' : '#eef2ff')
      : (isDark ? '#2d1b2e' : '#fff0f8')
  const gTo     = isDark ? '#0f172a' : '#ffffff'

  const ageNow     = calcAge(data.birth_date, null)
  const ageAtDeath = data.death_date ? calcAge(data.birth_date, data.death_date) : null
  const PHOTO      = 48

  // Name: split to first+last
  const nameParts  = (data.full_name || '').trim().split(' ')
  const lastName   = nameParts[0] || ''
  const firstName  = nameParts.slice(1).join(' ')

  return (
    <div
      style={{
        position: 'relative', width: PW, userSelect: 'none', cursor: 'pointer',
        opacity: dimByHover ? 0.18 : 1,
        filter: dimByHover ? 'brightness(0.5) grayscale(40%)' : 'none',
        transition: 'opacity 0.2s, filter 0.2s',
      }}
      onClick={() => data.onPersonClick && data.onPersonClick(data.id)}
      onMouseEnter={e => {
        const rect = e.currentTarget.getBoundingClientRect()
        const x = rect.right + 10 > window.innerWidth - 240 ? rect.left - 250 : rect.right + 10
        setHoverPos({ x, y: Math.max(8, Math.min(rect.top, window.innerHeight - 300)) })
      }}
      onMouseLeave={() => setHoverPos(null)}
    >
      {/* ── Hover preview card ─────────────────────── */}
      {hoverPos && createPortal(
        <div style={{
          position: 'fixed', left: hoverPos.x, top: hoverPos.y, zIndex: 99999,
          width: 256, pointerEvents: 'none',
          background: isDark ? 'rgba(15,23,42,0.97)' : 'rgba(255,255,255,0.98)',
          borderRadius: 18, overflow: 'hidden',
          border: `1.5px solid ${accent}50`,
          backdropFilter: 'blur(20px)',
          boxShadow: isDark
            ? `0 24px 64px rgba(0,0,0,0.65), 0 0 0 1px ${accent}28`
            : `0 24px 64px rgba(0,0,0,0.13), 0 0 0 1px ${accent}22`,
          animation: 'confirmFadeIn 0.15s ease',
        }}>
          {/* Header strip */}
          <div style={{
            height: 4,
            background: showGray
              ? 'linear-gradient(90deg,#64748b,#94a3b8)'
              : `linear-gradient(90deg,${accent2},${accent})`,
          }} />

          <div style={{ padding: '14px 14px 0' }}>
            {/* Photo + name row */}
            <div style={{ display: 'flex', gap: 11, alignItems: 'flex-start', marginBottom: 11 }}>
              <div style={{
                width: 64, height: 64, borderRadius: 14, overflow: 'hidden', flexShrink: 0,
                border: `2px solid ${accent}`,
                background: `linear-gradient(135deg,${gFrom},${gTo})`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'calc(32px * var(--fs, 1))',
                boxShadow: `0 4px 14px ${accent}38`,
              }}>
                <PhotoOrIcon person={data} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontWeight: 800, fontSize: 'calc(13.5px * var(--fs, 1))',
                  color: isDark ? '#f1f5f9' : '#0f172a',
                  lineHeight: 1.25, marginBottom: 5, wordBreak: 'break-word',
                }}>
                  {data.full_name}
                </div>
                {!dead && ageNow != null && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center',
                    background: `${accent}22`, borderRadius: 8, padding: '2px 9px',
                    fontSize: 'calc(12.5px * var(--fs, 1))', fontWeight: 800, color: accent2,
                  }}>{ageNow} yosh</div>
                )}
                {dead && ageAtDeath != null && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    background: 'rgba(100,116,139,0.15)', borderRadius: 8, padding: '2px 9px',
                    fontSize: 'calc(11.5px * var(--fs, 1))', fontWeight: 700, color: '#94a3b8',
                  }}>🌿 {ageAtDeath} yoshida vafot etdi</div>
                )}
                {/* Gender badge */}
                <div style={{
                  marginTop: 5, fontSize: 'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight: 600,
                  color: isDark ? '#64748b' : '#94a3b8',
                }}>
                  {male ? '♂ Erkak' : '♀ Ayol'}
                  {dead ? ' · Vafot etgan' : ''}
                </div>
              </div>
            </div>

            {/* Info rows */}
            <div style={{
              display: 'flex', flexDirection: 'column', gap: 6,
              paddingBottom: 11,
              borderBottom: `1px solid ${isDark ? 'rgba(148,163,184,0.1)' : 'rgba(0,0,0,0.07)'}`,
            }}>
              {data.birth_date && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 'calc(13px * var(--fs, 1))', width: 18, textAlign: 'center', flexShrink: 0 }}>🐣</span>
                  <div>
                    <div style={{ fontSize: 'max(10.5px, calc(9.5px * var(--fs, 1)))', color: isDark ? '#475569' : '#94a3b8', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Tug'ilgan sana</div>
                    <div style={{ fontSize: 'calc(11.5px * var(--fs, 1))', color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}>{fmtDate(data.birth_date)}</div>
                  </div>
                </div>
              )}
              {dead && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 'calc(13px * var(--fs, 1))', width: 18, textAlign: 'center', flexShrink: 0 }}>🌿</span>
                  <div>
                    <div style={{ fontSize: 'max(10.5px, calc(9.5px * var(--fs, 1)))', color: isDark ? '#475569' : '#94a3b8', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Vafot etgan</div>
                    <div style={{ fontSize: 'calc(11.5px * var(--fs, 1))', color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}>
                      {data.death_date ? fmtDate(data.death_date) : 'Sana noma\'lum'}
                    </div>
                  </div>
                </div>
              )}
              {!dead && ageNow != null && data.birth_date && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 'calc(13px * var(--fs, 1))', width: 18, textAlign: 'center', flexShrink: 0 }}>🎂</span>
                  <div>
                    <div style={{ fontSize: 'max(10.5px, calc(9.5px * var(--fs, 1)))', color: isDark ? '#475569' : '#94a3b8', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Yoshi</div>
                    <div style={{ fontSize: 'calc(11.5px * var(--fs, 1))', color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}>{ageNow} yosh</div>
                  </div>
                </div>
              )}
              {data.birth_place && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 'calc(13px * var(--fs, 1))', width: 18, textAlign: 'center', flexShrink: 0 }}>📍</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 'max(10.5px, calc(9.5px * var(--fs, 1)))', color: isDark ? '#475569' : '#94a3b8', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Tug'ilgan joy</div>
                    <div style={{ fontSize: 'calc(11.5px * var(--fs, 1))', color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{data.birth_place}</div>
                  </div>
                </div>
              )}
              {data.notes && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span style={{ fontSize: 'calc(13px * var(--fs, 1))', width: 18, textAlign: 'center', flexShrink: 0 }}>📝</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 'max(10.5px, calc(9.5px * var(--fs, 1)))', color: isDark ? '#475569' : '#94a3b8', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Eslatma</div>
                    <div style={{ fontSize: 'calc(11px * var(--fs, 1))', color: isDark ? '#94a3b8' : '#64748b', lineHeight: 1.4,
                      overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                    }}>{data.notes}</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer CTA */}
          <div style={{
            padding: '9px 14px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            background: dead
              ? (isDark ? 'rgba(71,85,105,0.15)' : 'rgba(241,245,249,0.9)')
              : (isDark ? `${accent}12` : `${accent}0e`),
          }}>
            <span style={{ fontSize: 'calc(11px * var(--fs, 1))', fontWeight: 700, color: dead ? '#94a3b8' : accent2, letterSpacing: '0.03em' }}>
              👆 Batafsil ko'rish uchun bosing
            </span>
          </div>
        </div>,
        document.body
      )}

      {/* ── Focus button (hover paytida kard ustida) ── */}
      {hoverPos && data.onFocusClick && (
        <button
          onClick={e => { e.stopPropagation(); data.onFocusClick(data.id) }}
          style={{
            position: 'absolute', bottom: -10, right: 8, zIndex: 40,
            display: 'flex', alignItems: 'center', gap: 4,
            padding: '3px 10px', borderRadius: 20, border: 'none', cursor: 'pointer',
            fontSize: 'calc(10.5px * var(--fs, 1))', fontWeight: 800,
            background: data.isFocused
              ? 'linear-gradient(135deg,#f59e0b,#d97706)'
              : 'linear-gradient(135deg,#1e293b,#334155)',
            color: data.isFocused ? 'white' : '#cbd5e1',
            boxShadow: data.isFocused
              ? '0 2px 10px rgba(245,158,11,0.5)'
              : '0 2px 8px rgba(0,0,0,0.35)',
            transition: 'all 0.15s',
          }}>
          🎯 {data.isFocused ? "O'chirish" : 'Focus'}
        </button>
      )}

      {/* ── Child-order badge ──────────────────────── */}
      {data.child_number != null && (
        <div style={{
          position: 'absolute', top: -10, left: -10, zIndex: 30,
          width: 22, height: 22, borderRadius: '50%',
          background: 'linear-gradient(135deg,#f97316,#ea580c)',
          color: 'white', fontSize: 'max(10.5px, calc(9.5px * var(--fs, 1)))', fontWeight: 900,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: '2px solid white', boxShadow: '0 2px 8px rgba(249,115,22,0.55)',
        }}>{data.child_number}</div>
      )}

      {/* ── Main card ─────────────────────────────── */}
      <div className="node-enter" data-qor-chap={data.child_number != null ? 14 : undefined} style={{
        width: PW, height: PH,
        display: 'flex', alignItems: 'center',
        background: `linear-gradient(118deg,${gFrom} 0%,${gTo} 100%)`,
        borderRadius: 14,
        border: isFocused
          ? `2.5px solid #f59e0b`
          : `1.5px solid ${showGray ? (isDark ? '#334155' : '#e2e8f0') : accent + '60'}`,
        boxShadow: isFocused
          ? `0 0 0 4px rgba(245,158,11,0.3), 0 6px 24px rgba(245,158,11,0.4)`
          : showGray
            ? `0 2px 8px rgba(0,0,0,0.08)`
            : `0 4px 20px ${accent}28, inset 0 1px 0 rgba(255,255,255,0.12)`,
        opacity: dimmed ? 0.3 : 1,
        filter: dimmed ? 'grayscale(80%) brightness(0.7)' : 'none',
        position: 'relative', overflow: 'hidden',
        transition: 'opacity 0.3s, filter 0.3s, transform 0.18s, box-shadow 0.18s',
      }}
        onMouseEnter={e => {
          e.currentTarget.style.transform = 'translateY(-3px) scale(1.01)'
          e.currentTarget.style.boxShadow = showGray
            ? '0 8px 24px rgba(0,0,0,0.14)'
            : `0 10px 32px ${accent}45, inset 0 1px 0 rgba(255,255,255,0.15)`
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = ''
          e.currentTarget.style.boxShadow = showGray
            ? '0 2px 8px rgba(0,0,0,0.08)'
            : `0 4px 20px ${accent}28, inset 0 1px 0 rgba(255,255,255,0.12)`
        }}
      >
        {/* left accent stripe */}
        <div style={{
          position: 'absolute', left: 0, top: 0, bottom: 0, width: 4,
          background: showGray
            ? (isDark ? '#475569' : '#cbd5e1')
            : `linear-gradient(180deg,${accent},${accent2})`,
          borderRadius: '14px 0 0 14px',
        }} />

        {/* subtle glow orb */}
        {!showGray && (
          <div style={{
            position: 'absolute', top: -18, left: -8, width: 70, height: 70,
            borderRadius: '50%', pointerEvents: 'none',
            background: `radial-gradient(circle,${accent}18,transparent 68%)`,
          }} />
        )}

        {/* Photo */}
        <div style={{ paddingLeft: 12, paddingRight: 10, flexShrink: 0, position: 'relative', zIndex: 1 }}>
          <div style={{
            width: PHOTO, height: PHOTO, borderRadius: 12, overflow: 'hidden',
            border: `2px solid ${showGray ? (isDark ? '#475569' : '#cbd5e1') : accent}`,
            background: showGray
              ? (isDark ? '#1e293b' : '#f1f5f9')
              : `linear-gradient(135deg,${accent}22,${gFrom})`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 'calc(20px * var(--fs, 1))', flexShrink: 0,
            boxShadow: showGray ? 'none' : `0 0 0 3px ${accent}22`,
          }}>
            <PhotoOrIcon person={data} />
          </div>
          {dead && (
            <div style={{
              position: 'absolute', bottom: -2, right: 6,
              background: 'linear-gradient(135deg,#64748b,#475569)',
              color: 'white', fontSize: 'calc(7px * var(--fs, 1))', fontWeight: 900,
              padding: '1px 4px', borderRadius: 5,
              border: '1.5px solid white', letterSpacing: '0.02em',
            }}>🌿</div>
          )}
        </div>

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0, paddingRight: 10, position: 'relative', zIndex: 1 }}>
          {/* Last name */}
          <div style={{
            fontSize: 'max(10.5px, calc(10px * var(--fs, 1)))', fontWeight: 700, letterSpacing: '0.03em', textTransform: 'uppercase',
            color: showGray ? (isDark ? '#64748b' : '#94a3b8') : accent2,
            lineHeight: 1.1, marginBottom: 2,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{lastName}</div>
          {/* First name */}
          {firstName && (
            <div title={data.full_name} style={{
              fontSize: 'calc(11.5px * var(--fs, 1))', fontWeight: 700,
              color: isDark ? '#e2e8f0' : '#1e293b',
              lineHeight: 1.18, marginBottom: 4,
              // Ism va otasining ismi to'liq ko'rinsin: kerak bo'lsa ikki qator
              display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
              overflow: 'hidden', wordBreak: 'break-word',
            }}>{firstName}</div>
          )}
          {/* Age / death info */}
          {dead ? (
            <div style={{
              fontSize: 'max(10.5px, calc(10px * var(--fs, 1)))', color: isDark ? '#64748b' : '#94a3b8', fontWeight: 500,
              display: 'flex', alignItems: 'center', gap: 3,
            }}>
              {ageAtDeath != null ? `${ageAtDeath} yil yashagan` : '🌿 Vafot etgan'}
            </div>
          ) : (
            ageNow != null && (
              <div style={{
                display: 'inline-flex', alignItems: 'center',
                background: `${accent}18`, borderRadius: 6,
                padding: '1.5px 7px', fontSize: 'calc(11px * var(--fs, 1))', fontWeight: 800, color: accent2,
              }}>{ageNow} yosh</div>
            )
          )}
          {/* Date row */}
          {data.birth_date && (
            <div style={{
              fontSize: 'max(10.5px, calc(9px * var(--fs, 1)))', color: isDark ? '#475569' : '#94a3b8', marginTop: 3,
              letterSpacing: '0.01em',
            }}>
              {fmtDate(data.birth_date)}
              {dead && data.death_date ? ` — ${fmtDate(data.death_date)}` : ''}
            </div>
          )}
        </div>

        <Handle type="target" position={Position.Top}    style={{ opacity:0, top:-3 }} />
        <Handle type="source" position={Position.Bottom} style={{ opacity:0, bottom:-3 }} />
        <Handle type="source" position={Position.Right}  id="right"
          style={{ opacity:0, right:-3, top: PH - 16 }} />
        <Handle type="target" position={Position.Left}   id="left"
          style={{ opacity:0, left:-3,  top: PH - 16 }} />
      </div>
    </div>
  )
}

// ── CoupleNode ─────────────────────────────────────────────────
function CoupleNode({ id, data }) {
  const isCollapsed = data.collapsed
  const cnt         = data.childCount || 0
  const hasChildren = cnt > 0

  if (!hasChildren) {
    // Farzand yo'q — faqat er-xotin belgisi, bosilmaydi
    return (
      <div style={{
        width: CW, height: CW, borderRadius: '50%',
        background: 'linear-gradient(135deg,#f43f5e,#e11d48)',
        color: 'white', fontSize: 'calc(14px * var(--fs, 1))',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 3px 12px rgba(244,63,94,0.55)',
        border: '2.5px solid white', userSelect: 'none',
      }}>
        💍
        <Handle type="target" position={Position.Top}    style={{ opacity:0, top:-4 }} />
        <Handle type="source" position={Position.Bottom} style={{ opacity:0, bottom:-4 }} />
      </div>
    )
  }

  return (
    <div
      className="node-enter-fast"
      onClick={e => { e.stopPropagation(); data.onToggle && data.onToggle(id) }}
      title={isCollapsed ? "Farzandlarni ko'rsatish" : "Farzandlarni yig'ish"}
      style={{
        width: CW, height: CW, borderRadius: '50%',
        background: isCollapsed
          ? 'linear-gradient(135deg,#10b981,#059669)'
          : 'linear-gradient(135deg,#f97316,#dc6803)',
        color: 'white',
        fontSize: isCollapsed ? 10 : 18,
        fontWeight: 900,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer',
        boxShadow: isCollapsed
          ? '0 3px 12px rgba(16,185,129,0.65)'
          : '0 3px 12px rgba(249,115,22,0.65)',
        border: '2.5px solid white', userSelect: 'none',
        transition: 'all 0.22s cubic-bezier(0.34,1.56,0.64,1)',
        minWidth: isCollapsed && cnt > 9 ? 40 : CW,
        paddingInline: isCollapsed ? 5 : 0,
        whiteSpace: 'nowrap', letterSpacing: '-0.3px',
      }}>
      {isCollapsed ? `+${cnt}` : '−'}
      <Handle type="target" position={Position.Top}    style={{ opacity:0, top:-4 }} />
      <Handle type="source" position={Position.Bottom} style={{ opacity:0, bottom:-4 }} />
    </div>
  )
}

// ── Generation label ───────────────────────────────────────────
function GenLabelNode({ data }) {
  return (
    <div style={{
      background: 'linear-gradient(135deg,#6366f1,#7c3aed)',
      color: 'white', padding: '5px 14px',
      borderRadius: 20, fontSize: 'calc(10.5px * var(--fs, 1))', fontWeight: 700,
      whiteSpace: 'nowrap', boxShadow: '0 4px 14px rgba(99,102,241,0.38)',
      letterSpacing: '0.05em', border: '1.5px solid rgba(255,255,255,0.3)',
      pointerEvents: 'none',
    }}>
      {data.label}
    </div>
  )
}

// ── CoupleEdge ─────────────────────────────────────────────────
function CoupleEdge({ sourceX, sourceY, targetX, targetY, data }) {
  const midX      = (sourceX + targetX) / 2
  const ccTopY    = data?.ccTopY
  const childless = data?.childless
  const stemEndY  = childless ? sourceY : (ccTopY ?? sourceY + 10)
  const dist      = Math.abs(targetX - sourceX)
  // Egri chiziq — er-xotin aloqasi uchun yoy shakli
  const cy        = sourceY - Math.min(18, dist * 0.08)
  const curve     = `M ${sourceX} ${sourceY} Q ${midX} ${cy} ${targetX} ${targetY}`
  return (
    <>
      {/* Glow */}
      <path d={curve} stroke="#f43f5e" strokeWidth={10} fill="none" opacity={0.06} />
      {/* Asosiy chiziq — qizg'ish yoy */}
      <path d={curve} stroke="#fda4af" strokeWidth={2} fill="none"
        strokeDasharray="6 3" strokeLinecap="round" />
      {/* Farzandga tushuvchi vertikal chiziq */}
      {!childless && (
        <path d={`M ${midX} ${sourceY} L ${midX} ${stemEndY}`}
          stroke="#fb923c" strokeWidth={2.4} fill="none" opacity={0.85}
          strokeLinecap="round" />
      )}
      {/* Nikoh belgisi — doira + ⚭ */}
      <circle cx={midX} cy={sourceY} r={13}
        fill="#fff1f2" stroke="#f43f5e" strokeWidth={1.8}
        style={{ filter:'drop-shadow(0 2px 6px rgba(244,63,94,0.22))' }} />
      <circle cx={midX} cy={sourceY} r={11} fill="none"
        stroke="#fda4af" strokeWidth={0.8} />
      <text x={midX} y={sourceY + 5} textAnchor="middle"
        fontSize={13} fill="#f43f5e" fontWeight={800}
        style={{ userSelect:'none', pointerEvents:'none' }}>⚭</text>
    </>
  )
}

// ── StemEdge ───────────────────────────────────────────────────
function StemEdge({ sourceX, sourceY, targetX, targetY, data }) {
  const clr = data?.color || '#818cf8'
  return (
    <>
      <path d={`M ${sourceX} ${sourceY} L ${targetX} ${targetY}`}
        stroke={clr} strokeWidth={7} fill="none" opacity={0.06} />
      <path d={`M ${sourceX} ${sourceY} L ${targetX} ${targetY}`}
        stroke={clr} strokeWidth={2.2} fill="none" strokeLinecap="round" />
    </>
  )
}

// ── ChildEdge ──────────────────────────────────────────────────
function ChildEdge({ sourceX, sourceY, targetX, targetY, data }) {
  const clr  = data?.color || '#6366f1'
  const midY = (sourceY + targetY) / 2
  const curve = `M ${sourceX} ${sourceY} C ${sourceX} ${midY}, ${targetX} ${midY}, ${targetX} ${targetY}`

  const t = 0.85, mt = 1 - t
  const px = mt**3*sourceX + 3*mt**2*t*sourceX + 3*mt*t**2*targetX + t**3*targetX
  const py = mt**3*sourceY + 3*mt**2*t*midY    + 3*mt*t**2*midY    + t**3*targetY
  const adx = targetX - px, ady = targetY - py
  const alen = Math.sqrt(adx*adx + ady*ady) || 1
  const ux = adx / alen, uy = ady / alen
  const nx = -uy, ny = ux

  const AL = 9, AW = 4.5
  const bx = targetX - AL*ux, by = targetY - AL*uy
  const pts = `${targetX},${targetY} ${bx + AW*nx},${by + AW*ny} ${bx - AW*nx},${by - AW*ny}`

  return (
    <>
      <path d={curve} stroke={clr} strokeWidth={8} fill="none" opacity={0.05} />
      <path d={curve} stroke={clr} strokeWidth={1.8} fill="none"
        strokeLinecap="round" opacity={0.9} />
      <polygon points={pts} fill={clr} opacity={0.9} />
    </>
  )
}

export const nodeTypes = {
  personNode: PersonNode,
  coupleNode: CoupleNode,
  genLabel:   GenLabelNode,
}
export const edgeTypes = {
  coupleEdge: CoupleEdge,
  stemEdge:   StemEdge,
  childEdge:  ChildEdge,
}
