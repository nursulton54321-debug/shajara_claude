// ── Statistika paneli ────────────────────────────────────────────
//
// Daraxt ustidagi "tiriklar / vafot etganlar" kabi qisqa panel.

// ── StatPanel — tirik/vafot etgan statistika paneli ───────────
export function StatPanel({ accent, title, count, pct, sub1label, sub1val, sub2label, sub2val, extra, isDark, compact }) {
  const bg = isDark ? 'rgba(15,23,42,0.95)' : 'rgba(255,255,255,0.97)'
  const border = `2px solid ${accent}`
  const divider = isDark ? '#1e293b' : '#f1f5f9'

  if (compact) return (
    <div style={{
      background: bg, border, borderRadius: 14, padding: '8px 10px',
      boxShadow: `0 4px 16px ${accent}33`, backdropFilter: 'blur(18px)', flex: 1,
    }}>
      {/* Row 1: title + count + pct */}
      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:5 }}>
        <span style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', fontWeight:700, textTransform:'uppercase',
          letterSpacing:'0.05em', color: isDark?'#94a3b8':'#64748b', whiteSpace:'nowrap' }}>
          {title}
        </span>
        <span style={{
          fontSize:'calc(22px * var(--fs, 1))', fontWeight:900, lineHeight:1,
          background:`linear-gradient(135deg,${accent},${accent}aa)`,
          WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent',
          letterSpacing:'-0.5px',
        }}>{count}</span>
        <span style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', color: isDark?'#64748b':'#94a3b8' }}>nafar</span>
        <span style={{ marginLeft:'auto', fontSize:'calc(18px * var(--fs, 1))', fontWeight:900, color:accent }}>{pct}%</span>
      </div>
      {/* Row 2: erkak / ayol / extra */}
      <div style={{ display:'flex', alignItems:'center', gap:8,
        borderTop:`1px solid ${divider}`, paddingTop:5 }}>
        <span style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', color: isDark?'#64748b':'#94a3b8' }}>{sub1label}</span>
        <span style={{ fontSize:'calc(14px * var(--fs, 1))', fontWeight:900, color:accent }}>{sub1val}</span>
        <span style={{ fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', color: isDark?'#64748b':'#94a3b8', marginLeft:4 }}>{sub2label}</span>
        <span style={{ fontSize:'calc(14px * var(--fs, 1))', fontWeight:900, color:accent }}>{sub2val}</span>
        {extra && (
          <span style={{ marginLeft:'auto', fontSize:'max(10.5px, calc(9px * var(--fs, 1)))', color:accent, fontWeight:700,
            background:`${accent}18`, borderRadius:5, padding:'2px 5px', whiteSpace:'nowrap' }}>
            {extra}
          </span>
        )}
      </div>
    </div>
  )

  return (
    <div style={{
      background: bg, border, borderRadius: 20, padding: '18px 22px',
      minWidth: 158, boxShadow: `0 8px 32px ${accent}44`,
      backdropFilter: 'blur(18px)', textAlign: 'center',
    }}>
      <div style={{ fontSize: 'calc(11px * var(--fs, 1))', fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: isDark ? '#94a3b8' : '#64748b', marginBottom: 8 }}>
        {title}
      </div>
      <div style={{
        fontSize: 'calc(52px * var(--fs, 1))', fontWeight: 900, lineHeight: 1,
        background: `linear-gradient(135deg,${accent},${accent}aa)`,
        WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
        letterSpacing: '-2px',
      }}>
        {count}
      </div>
      <div style={{ fontSize: 'calc(11px * var(--fs, 1))', color: isDark ? '#64748b' : '#94a3b8', marginTop: 4, fontWeight: 600 }}>nafar</div>
      <div style={{ margin: '10px 0 8px', padding: '8px 0', borderTop: `1px solid ${divider}`,
        fontSize: 'calc(26px * var(--fs, 1))', fontWeight: 900, color: accent }}>
        {pct}%
      </div>
      <div style={{ fontSize: 'max(10.5px, calc(10px * var(--fs, 1)))', color: isDark ? '#64748b' : '#94a3b8', fontWeight: 600, marginBottom: 10 }}>
        jami oiladan
      </div>
      <div style={{ borderTop: `1px solid ${divider}`, paddingTop: 10, display: 'flex', justifyContent: 'space-around' }}>
        <div>
          <div style={{ fontSize: 'max(10.5px, calc(10px * var(--fs, 1)))', color: isDark ? '#64748b' : '#94a3b8', marginBottom: 3 }}>{sub1label}</div>
          <div style={{ fontSize: 'calc(20px * var(--fs, 1))', fontWeight: 900, color: accent }}>{sub1val}</div>
        </div>
        <div style={{ width: 1, background: divider }} />
        <div>
          <div style={{ fontSize: 'max(10.5px, calc(10px * var(--fs, 1)))', color: isDark ? '#64748b' : '#94a3b8', marginBottom: 3 }}>{sub2label}</div>
          <div style={{ fontSize: 'calc(20px * var(--fs, 1))', fontWeight: 900, color: accent }}>{sub2val}</div>
        </div>
      </div>
      {extra && (
        <div style={{ marginTop: 10, fontSize: 'calc(11px * var(--fs, 1))', color: accent, fontWeight: 700,
          background: `${accent}18`, borderRadius: 8, padding: '4px 8px' }}>
          {extra}
        </div>
      )}
    </div>
  )
}
