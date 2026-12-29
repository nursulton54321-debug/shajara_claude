/** Qor sozlamalari: ochiladigan kichik oyna va uni ochuvchi suzuvchi tugma. */
import { useEffect, useRef } from 'react'
import useQorStore, { TEZLIK } from '../store/qorStore'
import { EFFEKTLAR, useBayram } from '../bayram/bayram'
import { Archa } from '../bayram/YangiYil'

const fz = n => `calc(${n}px * var(--fs,1))`
const ENI = 304

function Kalit({ yoqilgan, onChange, children, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={yoqilgan} disabled={disabled}
      onClick={() => onChange(!yoqilgan)} style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%',
        padding: '10px 0', border: 'none', background: 'transparent', color: '#e2e8f0', textAlign: 'left',
        fontSize: fz(13), fontWeight: 600, fontFamily: 'inherit',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1,
      }}>
      <span>{children}</span>
      <span aria-hidden="true" style={{
        width: 40, height: 22, borderRadius: 11, padding: 2, flexShrink: 0, boxSizing: 'border-box',
        background: yoqilgan ? '#3b82f6' : '#475569', transition: 'background .2s',
      }}>
        <span style={{
          display: 'block', width: 18, height: 18, borderRadius: '50%', background: '#fff',
          transform: yoqilgan ? 'translateX(18px)' : 'none', transition: 'transform .2s',
        }} />
      </span>
    </button>
  )
}

export default function QorSozlama() {
  const { panel, yoqilgan, tezlik, sichqoncha, yoq, setTezlik, setSichqoncha, tozala, panelniYop } = useQorStore()
  const bayram = useBayram()
  const ref = useRef(null)

  useEffect(() => {
    if (!panel) return
    const avvalgi = document.activeElement
    ref.current?.querySelector('[role=switch]')?.focus()
    const tugma = e => { if (e.key === 'Escape') { panelniYop(); avvalgi?.focus?.() } }
    // Ochuvchi tugma o'zi yopadi: bu yerda ham yopilsa, oyna qayta ochilib ketardi
    const tashqari = e => { if (!ref.current?.contains(e.target) && !e.target.closest?.('[data-qor-tugma]')) panelniYop() }
    document.addEventListener('keydown', tugma)
    document.addEventListener('pointerdown', tashqari)
    return () => {
      document.removeEventListener('keydown', tugma)
      document.removeEventListener('pointerdown', tashqari)
    }
  }, [panel, panelniYop])

  if (!panel) return null
  const tepada = panel.top > window.innerHeight / 2
  const joy = (tepada ? panel.top : window.innerHeight - panel.bottom) - 22
  // Past ekranda tugmaning ustiga sig'maydi: yoniga, butun balandlikka ochiladi
  const yonida = joy < 520 && panel.right + ENI + 22 < window.innerWidth
  const chap = yonida ? panel.right + 10 : Math.max(12, Math.min(panel.left, window.innerWidth - ENI - 12))
  const nomi = tezlik < 0.8 ? 'Sekin' : tezlik <= 1.3 ? "O'rtacha" : 'Tez'

  return (
    <div ref={ref} role="dialog" aria-label="Qor sozlamalari" data-qorsiz="" style={{
      position: 'fixed', left: chap, width: ENI, boxSizing: 'border-box', zIndex: 1000001,
      ...(yonida ? { bottom: 12 } : tepada ? { bottom: window.innerHeight - panel.top + 10 } : { top: panel.bottom + 10 }),
      background: '#172033', border: '1px solid rgba(148,163,184,.28)', borderRadius: 16,
      maxHeight: yonida ? window.innerHeight - 24 : joy, overflowY: 'auto',
      padding: '12px 16px', boxShadow: '0 18px 50px rgba(0,0,0,.45)', color: '#e2e8f0',
    }}>
      <Kalit yoqilgan={yoqilgan} onChange={yoq}>❄️ Qor yog'ishi</Kalit>
      <label style={{ display: 'block', padding: '8px 0', fontSize: fz(13), fontWeight: 600, opacity: yoqilgan ? 1 : 0.45 }}>
        <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span>Tezligi</span><span style={{ color: '#93c5fd' }}>{nomi}</span>
        </span>
        <input type="range" min={TEZLIK.min} max={TEZLIK.max} step={TEZLIK.qadam} value={tezlik}
          aria-valuetext={nomi} disabled={!yoqilgan} onChange={e => setTezlik(e.target.value)}
          style={{ width: '100%', accentColor: '#3b82f6', cursor: 'pointer', height: 24 }} />
      </label>
      <Kalit yoqilgan={sichqoncha} onChange={setSichqoncha} disabled={!yoqilgan}>
        Sichqoncha harakatiga moslash
        <span style={{ display: 'block', marginTop: 3, fontSize: fz(11.5), fontWeight: 500, color: '#94a3b8' }}>
          To'plangan qorni itarib tushirasiz
        </span>
      </Kalit>
      <button type="button" onClick={tozala} disabled={!yoqilgan} style={{
        width: '100%', margin: '6px 0 4px', padding: '10px', borderRadius: 11, fontFamily: 'inherit',
        border: '1px solid rgba(148,163,184,.3)', background: 'rgba(148,163,184,.12)', color: '#e2e8f0',
        fontSize: fz(13), fontWeight: 700, cursor: yoqilgan ? 'pointer' : 'default', opacity: yoqilgan ? 1 : 0.45,
      }}>🧹 Qorni tozalash</button>
      <div style={{ borderTop: '1px solid rgba(148,163,184,.2)', marginTop: 10 }}>
        <Kalit yoqilgan={bayram.yoqilgan} onChange={bayram.yoq}>🎄 Yangi yil bezagi</Kalit>
        {bayram.yoqilgan && (
          <div role="group" aria-label="Archa va gulchiroq yonishi" style={{ display: 'flex', gap: 10, alignItems: 'center', paddingBottom: 4 }}>
            <Archa width={50} style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              {EFFEKTLAR.map(([kalit, nom]) => {
                const tanlangan = bayram.effekt === kalit
                return (
                  <button key={kalit} type="button" aria-pressed={tanlangan} onClick={() => bayram.setEffekt(kalit)} style={{
                    padding: '7px 8px', borderRadius: 8, minWidth: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                    border: `1px solid ${tanlangan ? '#ffd54a' : 'transparent'}`,
                    background: tanlangan ? 'rgba(255,213,74,.16)' : 'rgba(148,163,184,.1)',
                    color: tanlangan ? '#ffe08a' : '#e2e8f0', fontSize: fz(12), fontWeight: 600,
                  }}>{nom}</button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Qor parchasi. Emoji emas: uning markazi qutining markazida turmaydi, aylanganda chayqaladi. */
export function QorBelgi({ olcham = '1.15em' }) {
  return (
    <svg className="qor-aylan" width={olcham} height={olcham} viewBox="-12 -12 24 24" aria-hidden="true"
      fill="none" stroke="#38bdf8" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {[0, 60, 120, 180, 240, 300].map(b => (
        <path key={b} transform={`rotate(${b})`} d="M0 0V-10.4M-2.9 -9.2L0 -6.5L2.9 -9.2M-2.3 -5.6L0 -3.5L2.3 -5.6" />
      ))}
    </svg>
  )
}

/** Yon panel yo'q sahifalar (PIN, kirish, ochiq havolalar) uchun tugma. */
export function QorTugma() {
  const panelniOch = useQorStore(s => s.panelniOch)
  // zIndex: /login sahifasi butun ekranli oyna (99999), tugma uning ustida turadi
  return (
    <button type="button" data-qor-tugma="" aria-label="Qor sozlamalari" title="Qor sozlamalari"
      onClick={e => panelniOch(e.currentTarget)} style={{
        position: 'fixed', left: 20, bottom: 20, zIndex: 100000, width: 44, height: 44, borderRadius: '50%',
        border: '1px solid rgba(148,163,184,.35)', background: 'rgba(23,32,51,.82)', color: '#fff',
        display: 'grid', placeItems: 'center', padding: 0, cursor: 'pointer', boxShadow: '0 6px 18px rgba(0,0,0,.3)',
      }}><QorBelgi olcham={24} /></button>
  )
}
