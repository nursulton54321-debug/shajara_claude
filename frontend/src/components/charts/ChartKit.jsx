// Statistika va Dashboard uchun umumiy diagramma bloklari.
// Ranglar validator bilan tekshirilgan: erkak/ayol juftligi CVD ΔE 14.7 (yorug' va tungi rejim).
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import useThemeStore from '../../store/themeStore'
import useDesignStore, { FONT_SIZES, telefon, ekranga } from '../../store/designStore'
import AnimCount from '../AnimCount'

export const fs = (n) => `calc(${n}px * var(--fs, 1))`

export const C = {
  male: '#6366f1',
  female: '#ec4899',
  alive: '#10b981',
  dead: '#94a3b8',
  accent: '#6366f1',
  amber: '#f59e0b',
  sky: '#0ea5e9',
}

/** Joriy rejim ranglari + recharts uchun raqamli shrift o'lchami */
export function useChartTheme() {
  const { isDark } = useThemeStore()
  const fontSizeId = useDesignStore(s => s.fontSizeId)
  const scale = FONT_SIZES.find(s => s.id === fontSizeId)?.scale || 1.15
  return {
    isDark,
    scale,
    // Tor ekranda o'q yozuvlari bir-biriga tegib ketmasin
    telefon: !!telefon?.matches,
    tick: telefon?.matches ? Math.round(11 * ekranga(scale)) : Math.round(13 * scale),
    text: isDark ? '#f1f5f9' : '#0f172a',
    muted: isDark ? '#94a3b8' : '#64748b',
    faint: isDark ? '#64748b' : '#94a3b8',
    surface: isDark ? '#1e293b' : '#ffffff',
    sunken: isDark ? '#0f172a' : '#f8fafc',
    border: isDark ? '#334155' : '#e2e8f0',
    grid: isDark ? '#273449' : '#eef2f7',
    page: isDark ? '#0f172a' : '#f1f5f9',
  }
}

/** Sarlavhali karta */
export function Panel({ title, subtitle, icon, right, children, style, bodyStyle }) {
  const t = useChartTheme()
  return (
    <section className="panel" style={{
      background: t.surface, borderRadius: 20, border: `1px solid ${t.border}`,
      boxShadow: t.isDark ? '0 2px 16px rgba(0,0,0,0.25)' : '0 2px 16px rgba(15,23,42,0.05)',
      display: 'flex', flexDirection: 'column', minWidth: 0, ...style,
    }}>
      {(title || right) && (
        <header className="panel-bosh" style={{ padding: '18px 20px 6px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          {icon && (
            <div className="panel-ikon" style={{
              width: 40, height: 40, borderRadius: 12, flexShrink: 0, display: 'flex',
              alignItems: 'center', justifyContent: 'center', fontSize: fs(20),
              background: t.isDark ? '#0f172a' : '#f1f5f9',
            }}>{icon}</div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ fontSize: fs(17), fontWeight: 800, color: t.text, lineHeight: 1.3 }}>{title}</h3>
            {subtitle && <div style={{ fontSize: fs(13.5), color: t.muted, marginTop: 2, lineHeight: 1.4 }}>{subtitle}</div>}
          </div>
          {right}
        </header>
      )}
      <div className="panel-ich" style={{ padding: '12px 20px 20px', flex: 1, minWidth: 0, ...bodyStyle }}>{children}</div>
    </section>
  )
}

/**
 * KPI plitka — raqam, nomi va izoh.
 *
 * Joylashuv: ikonka va nomi chapda, katta raqam o'ngda, izoh esa
 * pastda butun kenglikni oladi. Ilgari uchalasi ustma-ust turardi
 * va plitka behuda baland chiqardi — izohi ikki qatorga sig'adigan
 * plitka qatordagi boshqalarni ham cho'zib yuborardi.
 */
export function KpiTile({ icon, label, value, suffix, hint, color = C.accent, onClick }) {
  const t = useChartTheme()
  const isNum = typeof value === 'number'
  return (
    <div onClick={onClick} className="kpi" style={{
      background: t.surface, borderRadius: 16, padding: '12px 14px 12px 16px',
      border: `1px solid ${t.border}`, position: 'relative', overflow: 'hidden',
      cursor: onClick ? 'pointer' : 'default', minWidth: 0,
      display: 'flex', flexDirection: 'column', gap: 6,
      boxShadow: t.isDark ? '0 2px 12px rgba(0,0,0,0.2)' : '0 2px 12px rgba(15,23,42,0.04)',
    }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: color }} />

      {/*
        Yuqori qator: ikonka + nomi … katta raqam.
        flexWrap: plitka torayganda raqam nomning ustiga chiqmasin —
        o'z qatoriga tushsin (katta shrift tanlanganda ham).
      */}
      <div className="kpi-ust" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 9px' }}>
        <span style={{
          width: 30, height: 30, borderRadius: 9, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: fs(16), background: color + (t.isDark ? '2e' : '1a'),
        }}>{icon}</span>
        <span style={{
          flex: '1 1 92px', minWidth: 0, fontSize: fs(13), fontWeight: 700,
          color: t.muted, lineHeight: 1.25, overflowWrap: 'anywhere',
        }}>{label}</span>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexShrink: 0 }}>
          <span style={{ fontSize: fs(26), fontWeight: 900, color: t.text, lineHeight: 1, letterSpacing: '-0.5px' }}>
            {value == null ? '—' : isNum ? <AnimCount to={value} /> : value}
          </span>
          {suffix && value != null && <span style={{ fontSize: fs(12.5), fontWeight: 700, color: t.muted }}>{suffix}</span>}
        </span>
      </div>

      {/* Izoh — qisqartirilmaydi, kerak bo'lsa ikki qatorga o'tadi */}
      {hint && (
        <div className="kpi-izoh" style={{
          fontSize: fs(12.5), color: t.muted, lineHeight: 1.35,
          paddingTop: 6, borderTop: `1px solid ${t.border}`,
        }}>{hint}</div>
      )}
    </div>
  )
}

/** Barcha diagrammalar uchun bir xil tooltip */
export function ChartTip({ active, payload, label, labelFormatter, unit = 'ta' }) {
  const t = useChartTheme()
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: t.surface, border: `1px solid ${t.border}`, borderRadius: 12,
      padding: '10px 14px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', minWidth: 140,
    }}>
      {label != null && label !== '' && (
        <div style={{ fontSize: fs(13.5), fontWeight: 800, color: t.text, marginBottom: 6 }}>
          {labelFormatter ? labelFormatter(label, payload) : label}
        </div>
      )}
      {payload.filter(p => p.value != null).map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: fs(13), color: t.text, marginTop: 2 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: p.color || p.payload?.fill, flexShrink: 0 }} />
          <span style={{ color: t.muted, flex: 1 }}>{p.name}</span>
          <b>{Math.abs(p.value)} {p.unit ?? unit}</b>
        </div>
      ))}
    </div>
  )
}

/** Legend — rang bilan birga matnli nom (identifikatsiya faqat rangga bog'liq emas) */
export function LegendRow({ items, center = true }) {
  const t = useChartTheme()
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', justifyContent: center ? 'center' : 'flex-start', marginTop: 10 }}>
      {items.map(it => (
        <div key={it.label} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: fs(13.5), color: t.text, fontWeight: 600 }}>
          <span style={{ width: 12, height: 12, borderRadius: 4, background: it.color, flexShrink: 0 }} />
          {it.label}
          {it.value != null && <span style={{ color: t.muted, fontWeight: 700 }}>{it.value}</span>}
        </div>
      ))}
    </div>
  )
}

/** Donut — markazda jami, yonida legend + foizlar */
export function Donut({ data, centerLabel = 'jami', height: balandlik = 210 }) {
  const t = useChartTheme()
  // Telefonda halqa kichrayib, izohi yonida turadi
  const height = t.telefon ? 124 : balandlik
  const total = data.reduce((s, d) => s + d.value, 0)
  return (
    <div className="donut" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: height, height, flexShrink: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={total ? data : [{ name: '—', value: 1, color: t.border }]} dataKey="value" nameKey="name"
              innerRadius="64%" outerRadius="96%" paddingAngle={total ? 2 : 0} stroke={t.surface} strokeWidth={2}
              startAngle={90} endAngle={-270} isAnimationActive>
              {(total ? data : [{ color: t.border }]).map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            {total > 0 && <Tooltip content={<ChartTip />} />}
          </PieChart>
        </ResponsiveContainer>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ fontSize: fs(t.telefon ? 24 : 30), fontWeight: 900, color: t.text, lineHeight: 1 }}><AnimCount to={total} /></div>
          <div style={{ fontSize: fs(12.5), color: t.muted, marginTop: 4 }}>{centerLabel}</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: t.telefon ? 0 : 150, flex: t.telefon ? '1 1 0' : '1 1 150px' }}>
        {data.map(d => {
          const pct = total ? Math.round(d.value / total * 100) : 0
          return (
            <div key={d.name}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: fs(14), color: t.text, fontWeight: 700 }}>
                <span style={{ width: 12, height: 12, borderRadius: 4, background: d.color, flexShrink: 0 }} />
                <span style={{ flex: 1 }}>{d.name}</span>
                <span>{d.value}</span>
                <span style={{ color: t.muted, fontWeight: 600, minWidth: t.telefon ? 32 : 40, textAlign: 'right' }}>{pct}%</span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: t.isDark ? '#273449' : '#eef2f7', marginTop: 5, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: d.color, borderRadius: 3, transition: 'width .6s' }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Ustun ichidagi raqam — to'plamli (stacked) diagrammalar uchun.
 *
 * Faqat umumiy yig'indini ko'rsatish yetarli emas: foydalanuvchi har bir
 * bo'lakda nechta ekanini ham bilishi kerak. Bo'lak juda kichik bo'lsa
 * raqam chizilmaydi (o'qib bo'lmaydi va ustma-ust tushadi).
 */
export function SegLabel(props) {
  const { x, y, width, height, value } = props
  // Yosh piramidasida erkaklar manfiy qiymat bilan chiziladi — belgisiz ko'rsatamiz
  const shown = Math.abs(value || 0)
  if (!shown) return null
  // Manfiy ustunda (piramidaning erkaklar tomoni) width ham manfiy keladi —
  // markaz ishorasi bilan hisoblanadi, aks holda raqam ustundan tashqarida qoladi
  const w = Math.abs(width || 0)
  const h = Math.abs(height || 0)
  const size = Math.min(13, Math.max(10, Math.min(w, h) * 0.55))
  if (w < 16 || h < 14) return null
  return (
    <text x={x + (width || 0) / 2} y={y + (height || 0) / 2} fill="#ffffff" fontSize={size} fontWeight={800}
      textAnchor="middle" dominantBaseline="central"
      style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.35)', strokeWidth: 2.5 }}>
      {shown}
    </text>
  )
}

/** Bo'sh holat */
export function EmptyState({ icon = '📭', title, text, action }) {
  const t = useChartTheme()
  return (
    <div style={{ textAlign: 'center', padding: '32px 16px' }}>
      <div style={{ fontSize: fs(44), marginBottom: 10 }}>{icon}</div>
      <div style={{ fontSize: fs(16), fontWeight: 800, color: t.text }}>{title}</div>
      {text && <div style={{ fontSize: fs(13.5), color: t.muted, maxWidth: 380, margin: '6px auto 0', lineHeight: 1.5 }}>{text}</div>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  )
}
