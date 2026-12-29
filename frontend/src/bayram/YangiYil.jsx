/** Yangi yil bezagi: gulchiroq, mushakbozlik, Qorbobo chanasi, archa va sanoq. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { EFFEKTLAR, YIL, useBayram, useQolgan } from './bayram'
import { salyutYarat } from './salyut'

const fz = n => `calc(${n}px * var(--fs,1))`
const CHIROQ = ['#ff4d5e', '#ffc93c', '#3ddc84', '#4aa8ff', '#d76bff']
const kamHarakat = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

const CSS = `
@keyframes byMilt { 0%, 100% { opacity: 1 } 45%, 60% { opacity: .12 } }
@keyframes byChana {
  0%   { transform: translate(108vw, 24vh) rotate(4deg) }
  50%  { transform: translate(40vw, 15vh) rotate(0deg) }
  100% { transform: translate(-420px, 19vh) rotate(-4deg) }
}
@keyframes byTabrik { 0% { opacity: 0; transform: scale(.6) } 8%, 88% { opacity: 1; transform: none } 100% { opacity: 0; transform: scale(1.04) } }
.by-chiroq { position: absolute; inset: 0; animation: byMilt 2.6s ease-in-out infinite }
.by-chana  { animation: byChana 15s linear both }
@media (prefers-reduced-motion: reduce) { .by-chiroq { animation: none } }
@media print { .by-parda { display: none } }
@media (max-height: 660px) { .by-pin-sanoq { display: none !important } }
@media (max-width: 1023px) { .by-archa-pin { display: none } }

/* Archa o'yinchoqlari. Manfiy kechikish: birinchi kadrdan hammasi harakatda */
@keyframes byNafas { 0%, 100% { opacity: 1 } 50% { opacity: .2 } }
@keyframes byUchqun { 0%, 34%, 58%, 100% { opacity: .05; transform: scale(.8) } 40%, 52% { opacity: 1; transform: scale(1.25) } 46% { opacity: .4 } }
@keyframes byTolqin { 0%, 45%, 100% { opacity: .08 } 18% { opacity: 1; transform: scale(1.15) } }
@keyframes byYugur { 0%, 12% { opacity: 1; transform: scale(1.3) } 40%, 99% { opacity: .05; transform: none } }
@keyframes byKamalak { 0%, 100% { fill: #ff4d5e } 20% { fill: #ffc93c } 40% { fill: #3ddc84 } 60% { fill: #4aa8ff } 80% { fill: #d76bff } }
@keyframes byRaqs { 0%, 42% { opacity: 1; transform: translateY(-2.5px) scale(1.2) } 50%, 92% { opacity: .1; transform: none } 100% { opacity: 1; transform: translateY(-2.5px) scale(1.2) } }
.by-nur { transform-box: fill-box; transform-origin: center }
.by-e-sokin .by-nur      { animation: byNafas 3.6s ease-in-out calc(var(--t) * -3.6s) infinite }
.by-e-miltillash .by-nur { animation: byUchqun calc(1.3s + var(--t) * 1.4s) linear calc(var(--t) * -9s) infinite }
.by-e-tolqin .by-nur     { animation: byTolqin 2.4s ease-in-out calc(var(--y) * 1.5s - 4.8s) infinite }
.by-e-yugurish .by-nur   { animation: byYugur 1.8s linear calc(var(--i) * .18s - 3.6s) infinite }
.by-e-kamalak .by-nur    { animation: byKamalak 5s linear calc(var(--i) * -.5s) infinite }
.by-e-raqs .by-nur       { animation: byRaqs 1s ease-in-out calc(var(--j) * -.5s) infinite }
.by-yulduz { transform-box: fill-box; transform-origin: center; animation: byNafasYulduz 2.8s ease-in-out infinite }
@keyframes byNafasYulduz { 50% { transform: scale(1.12) rotate(6deg) } }
@media (prefers-reduced-motion: reduce) { .by-nur, .by-yulduz { animation: none !important } }
`

/* ── Ekran tepasidagi gulchiroq ── */
function Gulchiroq({ katta }) {
  const [W, setW] = useState(window.innerWidth)
  useEffect(() => {
    const f = () => setW(window.innerWidth)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  const { sim, chiroqlar } = useMemo(() => {
    const osma = katta ? 26 : 9, soni = Math.max(2, Math.round(W / (katta ? 210 : 170))), eni = W / soni
    let d = 'M0 0'
    const ch = []
    for (let i = 0; i < soni; i++) {
      d += ` Q${(i + 0.5) * eni} ${osma * 2} ${(i + 1) * eni} 0`
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.5) / 5
        ch.push({ x: (i + t) * eni, y: 4 * osma * t * (1 - t), b: (t - 0.5) * -26, r: ch.length % CHIROQ.length })
      }
    }
    return { sim: d, chiroqlar: ch }
  }, [W, katta])
  const k = katta ? 1 : 0.62, H = katta ? 70 : 34
  const svg = { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: { display: 'block', overflow: 'visible' } }
  const shakl = 'M0 4 C5 6 5.5 13 0 18 C-5.5 13 -5 6 0 4Z'
  const joyi = c => `translate(${c.x} ${c.y}) rotate(${c.b}) scale(${k})`
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, height: H }}>
      <svg {...svg}>
        <path d={sim} fill="none" stroke="#1f5c3a" strokeWidth={katta ? 2 : 1.4} />
        {chiroqlar.map((c, i) => (
          <g key={i} transform={joyi(c)}>
            <rect x="-2.6" y="-1" width="5.2" height="6" rx="1.4" fill="#2c6b47" />
            <path d={shakl} fill={CHIROQ[c.r]} opacity=".35" />
          </g>
        ))}
      </svg>
      {/* Har rang alohida qatlam: faqat opacity o'zgaradi, sahifa qayta chizilmaydi */}
      {CHIROQ.map((rang, r) => (
        <div key={rang} className="by-chiroq" style={{ animationDelay: `${-r * 0.52}s` }}>
          <svg {...svg}>
            {chiroqlar.filter(c => c.r === r).map((c, i) => (
              <g key={i} transform={joyi(c)}>
                <circle cy="11" r="15" fill={rang} opacity=".16" />
                <circle cy="11" r="9" fill={rang} opacity=".25" />
                <path d={shakl} fill={rang} />
                <ellipse cx="-1.6" cy="9.5" rx="1.1" ry="2.6" fill="#fff" opacity=".7" />
              </g>
            ))}
          </svg>
        </div>
      ))}
    </div>
  )
}

/* [x, y, rang] — tepadan pastga ilon izi tartibida, "Yugurish" shu yo'ldan yuradi */
const OYINCHOQ = [[60, 62, 0], [47, 84, 1], [74, 90, 3], [86, 124, 0], [61, 112, 2], [36, 118, 4], [28, 152, 3], [54, 148, 1], [78, 156, 4], [98, 150, 2]]
const NAVBAT = EFFEKTLAR.map(e => e[0]).filter(e => e !== 'aralash' && e !== 'barqaror')

/** Archa. O'yinchoqlar yonishi sozlamadagi effektga bog'liq. */
export function Archa({ width = 150, className = '', style }) {
  const tanlangan = useBayram(s => s.effekt)
  const [n, setN] = useState(0)
  useEffect(() => {
    if (tanlangan !== 'aralash') return
    const t = setInterval(() => setN(k => k + 1), 6000)
    return () => clearInterval(t)
  }, [tanlangan])
  const effekt = tanlangan === 'aralash' ? NAVBAT[n % NAVBAT.length] : tanlangan
  return (
    <svg className={`by-e-${effekt} ${className}`} data-effekt={effekt} width={width} viewBox="0 0 122 190" aria-hidden="true" style={style}>
      <rect x="53" y="164" width="16" height="26" rx="3" fill="#6b4226" />
      <path d="M61 88 L112 168 Q61 182 10 168Z" fill="#14532d" />
      <path d="M61 54 L100 126 Q61 139 22 126Z" fill="#166534" />
      <path d="M61 18 L88 82 Q61 94 34 82Z" fill="#15803d" />
      <path d="M36 80 Q61 96 87 79 M25 122 Q61 143 98 121 M14 163 Q61 185 109 162" fill="none" stroke="#f8fafc" strokeWidth="3.4" strokeLinecap="round" opacity=".85" />
      {OYINCHOQ.map(([x, y, r], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="4.8" fill={CHIROQ[r]} opacity=".32" />
          {/* --i navbat, --y balandlik (0–1), --t tasodifiy siljish, --j juft/toq */}
          <g className="by-nur" fill={CHIROQ[r]} style={{ '--i': i, '--y': (y - 62) / 94, '--t': (i * 0.37) % 1, '--j': i % 2 }}>
            <circle cx={x} cy={y} r="11" opacity=".22" />
            <circle cx={x} cy={y} r="7.6" opacity=".35" />
            <circle cx={x} cy={y} r="4.8" />
          </g>
          <circle cx={x - 1.4} cy={y - 1.5} r="1.2" fill="#fff" opacity=".8" />
        </g>
      ))}
      <path className="by-yulduz" d="M61 3 l4.4 9.6 10.4 1.2 -7.7 7.1 2 10.3 -9.1 -5.1 -9.1 5.1 2 -10.3 -7.7 -7.1 10.4 -1.2z" fill="#ffd54a" stroke="#fff3c4" strokeWidth=".8" />
    </svg>
  )
}

/** "Yangi yilgacha ..." sanog'i, bayram kelgach — tabrik. */
export function Sanoq({ style }) {
  const yoqilgan = useBayram(s => s.yoqilgan)
  const q = useQolgan()
  if (!yoqilgan) return null
  const ikki = n => String(n).padStart(2, '0')
  return (
    <div data-testid="yangi-yil" style={{
      display: 'inline-flex', alignItems: 'center', gap: 9, padding: '8px 15px', borderRadius: 14,
      background: 'rgba(8,20,40,.55)', border: '1px solid rgba(255,213,74,.45)', color: '#fff',
      fontSize: fz(14), fontWeight: 700, lineHeight: 1.3, ...style,
    }}>
      <Archa width={34} style={{ flexShrink: 0, margin: '-14px 0 -4px' }} />
      {q.keldi
        ? <span>Yangi {YIL}-yil muborak bo'lsin!</span>
        : <span>Yangi yilgacha{' '}
          <span style={{ color: '#ffd54a', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {q.kun > 0 && `${q.kun} kun `}{ikki(q.soat)}:{ikki(q.daqiqa)}:{ikki(q.soniya)}
          </span>
        </span>}
    </div>
  )
}

/** PIN sahifasi uchun: sanoq tepada, archa o'ng pastda. */
export function BayramPin() {
  const yoqilgan = useBayram(s => s.yoqilgan)
  useEffect(() => {
    useBayram.setState({ pin: true })
    return () => useBayram.setState({ pin: false })
  }, [])
  if (!yoqilgan) return null
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none' }}>
      <div className="by-pin-sanoq" style={{ position: 'absolute', top: 72, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}><Sanoq /></div>
      <Archa className="by-archa-pin" style={{ position: 'absolute', right: 26, bottom: 0, filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.45))' }} />
    </div>
  )
}

export default function YangiYil() {
  const { yoqilgan, pin } = useBayram()
  return yoqilgan ? <Bezak pin={pin} /> : null
}

function Bezak({ pin }) {
  const ref = useRef(null), salyut = useRef(null)
  const [chana, setChana] = useState(0)
  const [tabrik, setTabrik] = useState(false)
  const { keldi } = useQolgan()
  const avval = useRef(keldi)

  useEffect(() => {
    salyut.current = salyutYarat(ref.current)
    return () => salyut.current.toxta()
  }, [])

  // PIN sahifasida tez-tez, ish paytida faqat ochilganda va ahyon-ahyonda
  useEffect(() => {
    if (kamHarakat()) return
    const soat = []
    // PIN oynasi o'rtada turadi: keng ekranda salyut uning ikki yonida otiladi
    const ot = () => pin && window.innerWidth > 900
      ? salyut.current.ot((Math.random() < 0.5 ? 0.08 : 0.72) + Math.random() * 0.2)
      : salyut.current.ot(undefined, pin ? 0.06 + Math.random() * 0.1 : undefined)
    for (const ms of [500, 1300, 2300]) soat.push(setTimeout(ot, ms))
    let keyingi
    const navbat = () => {
      keyingi = setTimeout(() => { ot(); if (pin && Math.random() < 0.4) ot(); navbat() },
        pin ? 2500 + Math.random() * 3000 : 45000 + Math.random() * 30000)
    }
    navbat()
    return () => { soat.forEach(clearTimeout); clearTimeout(keyingi) }
  }, [pin])

  useEffect(() => {
    if (kamHarakat()) return
    const bosh = setTimeout(() => setChana(n => n + 1), 6000)
    const t = setInterval(() => { if (!document.hidden) setChana(n => n + 1) }, 80000)
    return () => { clearTimeout(bosh); clearInterval(t) }
  }, [])

  // Sayt ochiq turganda yarim tun bo'lsa
  useEffect(() => {
    if (!keldi || avval.current) return
    avval.current = true
    setTabrik(true)
    const soat = [setTimeout(() => setTabrik(false), 12000)]
    if (!kamHarakat()) for (let i = 0; i < 26; i++) soat.push(setTimeout(() => salyut.current.ot(), i * 420))
    return () => soat.forEach(clearTimeout)
  }, [keldi])

  return (
    <div className="by-parda" aria-hidden={!tabrik} style={{ position: 'fixed', inset: 0, overflow: 'hidden', zIndex: 1000000, pointerEvents: 'none' }}>
      <style>{CSS}</style>
      <canvas ref={ref} data-testid="salyut" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      <Gulchiroq katta={pin} />
      {chana > 0 && (
        <div key={chana} className="by-chana" style={{
          position: 'absolute', top: 0, left: 0, whiteSpace: 'nowrap', fontSize: 'clamp(20px, 2.6vw, 34px)',
          filter: 'drop-shadow(0 4px 8px rgba(0,0,0,.35))',
        }}>🦌🦌🦌🛷<span style={{ marginLeft: '-1.05em', position: 'relative', top: '-.42em' }}>🎅</span>
          <span style={{ opacity: .7, fontSize: '.6em' }}> ✨ ✨</span></div>
      )}
      {tabrik && (
        <div role="status" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, textAlign: 'center', animation: 'byTabrik 12s ease both' }}>
          <div style={{ padding: '26px 38px', borderRadius: 26, background: 'rgba(8,16,36,.86)', border: '1.5px solid rgba(255,213,74,.6)', color: '#fff', boxShadow: '0 24px 70px rgba(0,0,0,.5)' }}>
            <div style={{ fontSize: fz(44) }}>🎄✨🎉</div>
            <div style={{ fontSize: fz(30), fontWeight: 900, color: '#ffd54a', margin: '6px 0' }}>Yangi {YIL}-yil muborak!</div>
            <div style={{ fontSize: fz(16), fontWeight: 600, opacity: .9 }}>Oilangizga sog'lik, tinchlik va baraka tilaymiz</div>
          </div>
        </div>
      )}
    </div>
  )
}
