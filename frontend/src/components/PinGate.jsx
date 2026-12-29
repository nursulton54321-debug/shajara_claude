import { brauzerKeshiniTozala } from '../api/personsCache'
import { useState, useRef, useEffect, useCallback, memo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AncestryCanvas from './AncestryCanvas'
import { BayramPin } from '../bayram/YangiYil'
import { QorTugma } from './QorSozlama'
import useThemeStore from '../store/themeStore'
import api from '../api/axios'
import { FAMILY_TITLE } from '../utils/family'
import { yangiVersiyagaOt } from '../utils/yangilanish'
import { portretlarniYangila } from '../utils/pinPortretlar'

const KEY_EXP  = 'pin_expires_at'
const PIN_TTL  = 5 * 60 * 1000

export function touchPinSession() {
  if (sessionStorage.getItem(KEY_EXP)) {
    sessionStorage.setItem(KEY_EXP, String(Date.now() + PIN_TTL))
  }
}

function isValid() {
  const exp = parseInt(sessionStorage.getItem(KEY_EXP) || '0')
  return exp > 0 && Date.now() < exp
}

// Ulashish havolalari: o'zining maxfiy tokeni bor, PIN so'ralmaydi
export const isPublicPath = (path) => /^\/(s|p)\/[^/]+/.test(path)

export function clearPinSession() {
  sessionStorage.removeItem(KEY_EXP)
  brauzerKeshiniTozala()
  window.dispatchEvent(new Event('pin-relock'))
}

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart']

/* ─── Tree nodes (erkak/ayol belgilangan) ────────────────── */
const NODES = [
  { x:500, y:80,  r:22, delay:'0s',    gender:'m' },
  { x:300, y:190, r:17, delay:'0.2s',  gender:'f' },
  { x:700, y:190, r:17, delay:'0.3s',  gender:'m' },
  { x:160, y:310, r:14, delay:'0.55s', gender:'m' },
  { x:380, y:310, r:14, delay:'0.65s', gender:'f' },
  { x:620, y:310, r:14, delay:'0.7s',  gender:'f' },
  { x:840, y:310, r:14, delay:'0.8s',  gender:'m' },
  { x: 90, y:415, r:11, delay:'1.0s',  gender:'f' },
  { x:220, y:415, r:11, delay:'1.05s', gender:'m' },
  { x:310, y:415, r:11, delay:'1.1s',  gender:'f' },
  { x:440, y:415, r:11, delay:'1.15s', gender:'m' },
  { x:560, y:415, r:11, delay:'1.2s',  gender:'f' },
  { x:700, y:415, r:11, delay:'1.25s', gender:'m' },
  { x:820, y:415, r:11, delay:'1.3s',  gender:'f' },
  { x:930, y:415, r:11, delay:'1.35s', gender:'m' },
]
const EDGES = [
  [500,80, 300,190], [500,80, 700,190],
  [300,190, 160,310],[300,190, 380,310],
  [700,190, 620,310],[700,190, 840,310],
  [160,310,  90,415],[160,310, 220,415],
  [380,310, 310,415],[380,310, 440,415],
  [620,310, 560,415],[620,310, 700,415],
  [840,310, 820,415],[840,310, 930,415],
]

/* ─── Floating particles ─────────────────────────────────── */
const PARTICLES = Array.from({ length: 26 }, (_, i) => ({
  id: i,
  left:  `${5 + Math.random() * 90}%`,
  size:  Math.random() * 3 + 1.2,
  delay: `${Math.random() * 10}s`,
  dur:   `${7 + Math.random() * 9}s`,
  opacity: Math.random() * 0.45 + 0.12,
}))

export default function PinGate({ children }) {
  const { init } = useThemeStore()
  const navigate  = useNavigate()
  const publicPage = isPublicPath(useLocation().pathname)
  const [unlocked, setUnlocked] = useState(isValid)
  const [pin, setPin]     = useState(['', '', '', ''])
  // bosh → tekshir → togri | xato | uzildi (server javob bermadi, PIN haqida gap yo'q)
  const [holat, setHolat] = useState('bosh')
  const [xabar, setXabar] = useState('')
  const [fokus, setFokus] = useState(-1)
  const [shake, setShake]     = useState(false)
  const [success, setSuccess] = useState(false)
  const inputs   = useRef([])
  const timerRef = useRef(null)

  useEffect(() => { init() }, [])

  // PIN oynasini to'liq tiklash
  const resetToLocked = useCallback(() => {
    sessionStorage.removeItem(KEY_EXP)
    setUnlocked(false)
    setPin(['', '', '', ''])
    setHolat('bosh')
    setXabar('')
    setSuccess(false)   // ← BUG FIX: success state ni ham tozalash
    setShake(false)
  }, [])

  useEffect(() => {
    const onRelock = resetToLocked
    function onAuthExpired() {
      import('../store/authStore').then(m => m.default.getState().logout())
      import('react-hot-toast').then(({ default: toast }) => {
        toast.error(
          '🔐 Sessiya tugadi. Qayta login qilishingiz kerak.',
          { duration: 4000 }
        )
        setTimeout(() => {
          toast(
            (t) => (
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                <span style={{ fontWeight:700, fontSize:'calc(13px * var(--fs, 1))' }}>Login sahifasiga o'tish</span>
                <button
                  onClick={() => { toast.dismiss(t.id); window.location.href = '/login' }}
                  style={{ background:'#4f46e5', color:'white', border:'none',
                    padding:'8px 14px', borderRadius:8, fontWeight:700,
                    cursor:'pointer', fontSize:'calc(13px * var(--fs, 1))' }}>
                  🔑 Login
                </button>
              </div>
            ),
            { duration: 10000, icon: null }
          )
        }, 500)
      })
    }
    window.addEventListener('pin-relock', onRelock)
    window.addEventListener('auth-expired', onAuthExpired)
    return () => {
      window.removeEventListener('pin-relock', onRelock)
      window.removeEventListener('auth-expired', onAuthExpired)
    }
  }, [resetToLocked])

  /* Inactivity relock + activity listeners.
     unlocked=true da qo'shiladi, false da yoki unmount'da tozalanadi.
     useRef/global o'zgaruvchi kerak emas — useEffect cleanup o'z zimmasiga oladi. */
  useEffect(() => {
    if (!unlocked) return
    ACTIVITY_EVENTS.forEach(ev =>
      window.addEventListener(ev, touchPinSession, { passive: true })
    )
    timerRef.current = setInterval(() => {
      if (!isValid()) {
        clearInterval(timerRef.current)
        resetToLocked()
      }
    }, 10_000)
    return () => {
      ACTIVITY_EVENTS.forEach(ev =>
        window.removeEventListener(ev, touchPinSession)
      )
      clearInterval(timerRef.current)
    }
  }, [unlocked, resetToLocked])

  // Fon portretlari: sahifa yuklanib bo'lgach, bo'sh vaqtda tayyorlanadi
  useEffect(() => {
    if (!unlocked || publicPage) return
    const id = setTimeout(() => { portretlarniYangila().catch(() => {}) }, 12_000)
    return () => clearTimeout(id)
  }, [unlocked, publicPage])

  // Yangi versiya faqat PIN hali yozilmagan paytda qo'yiladi
  const bosh = pin.every(v => !v) && holat !== 'tekshir' && holat !== 'togri'
  useEffect(() => {
    if (unlocked || publicPage || !bosh) return
    return yangiVersiyagaOt()
  }, [unlocked, publicPage, bosh])

  if (unlocked || publicPage) return children

  const band = holat === 'tekshir' || holat === 'togri'

  function yoz(next) {
    setPin(next)
    setHolat('bosh')
    setXabar('')
    // To'rtinchi raqam yozilishi bilan o'zi tekshiriladi
    if (next.every(Boolean)) submit(next.join(''))
  }
  function handleChange(i, val) {
    if (band) return
    const v = val.replace(/\D/g, '').slice(-1)
    const next = [...pin]; next[i] = v
    if (v && i < 3) inputs.current[i + 1]?.focus()
    yoz(next)
  }
  function handleKeyDown(i, e) {
    if (e.key === 'Backspace' && !pin[i] && i > 0) inputs.current[i - 1]?.focus()
    if (e.key === 'Enter' && !band && pin.every(Boolean)) submit(pin.join(''))
  }
  function handlePaste(e) {
    e.preventDefault()
    const t = e.clipboardData.getData('text').replace(/\D/g,'').slice(0,4)
    if (band || t.length !== 4) return
    inputs.current[3]?.focus()
    yoz(t.split(''))
  }

  async function submit(code) {
    setHolat('tekshir'); setXabar('Tekshirilmoqda…')
    // Bepul server uxlab qolgan bo'lsa birinchi javob bir daqiqagacha cho'ziladi
    const kutish = setTimeout(() => setXabar("Server uyg'onyapti, biroz kuting…"), 6000)
    try {
      const res = await api.post('/auth/verify-pin/', { pin: code },
        { headers: { Authorization: undefined } })
      sessionStorage.setItem(KEY_EXP, String(Date.now() + PIN_TTL))
      // PIN to'g'ri bo'lsa server "mehmon" tokenini beradi. API endi
      // loginsiz javob bermaydi, shuning uchun mehmon shu token bilan
      // shajarani ko'radi. Haqiqiy login bo'lsa uning tokeni ustun —
      // mehmon tokenini ustiga yozmaymiz.
      if (res?.data?.access && !api.defaults.headers.Authorization) {
        api.defaults.headers.Authorization = `Bearer ${res.data.access}`
        if (res.data.refresh && !localStorage.getItem('refresh')) {
          sessionStorage.setItem('refresh', res.data.refresh)
        }
      }
      setHolat('togri'); setXabar("PIN to'g'ri")
      setTimeout(() => setSuccess(true), 750)
      setTimeout(() => { setUnlocked(true); navigate('/tree') }, 1700)
    } catch (e) {
      const kod = e.response?.status
      if (kod === 400) {
        setHolat('xato'); setXabar("PIN noto'g'ri. Qayta kiriting.")
        setShake(true)
        setTimeout(() => {
          setShake(false); setPin(['', '', '', '']); inputs.current[0]?.focus()
        }, 650)
      } else {
        // Tarmoq yoki server xatosi: PIN xato deb aytib bo'lmaydi
        setHolat('uzildi')
        setXabar(kod === 429 ? "Juda ko'p urinish. Biroz kutib, qayta bosing."
          : "Server javob bermadi. Internetni tekshirib, qayta bosing.")
      }
    } finally { clearTimeout(kutish) }
  }

  return (
    <div style={{ position:'fixed', inset:0, zIndex:999999, overflow:'hidden' }}>
      <style>{CSS}</style>

      {/* Gradient background */}
      <div className="pg-bg" />
      <div className="pg-orb pg-orb1" />
      <div className="pg-orb pg-orb2" />
      <div className="pg-orb pg-orb3" />
      <div className="pg-orb pg-orb4" />

      {/* Shimoliy shafaq qatlami */}
      <div className="pg-aurora" />
      <div className="pg-aurora pg-aurora2" />

      {/* O'sib boruvchi shajara */}
      <AncestryCanvas holat={success || holat === 'togri' ? 'ochildi' : shake ? 'xato' : 'kutish'} />

      {/* Floating particles */}
      {PARTICLES.map(p => (
        <div key={p.id} className="pg-particle" style={{
          left: p.left, width: p.size, height: p.size,
          opacity: p.opacity, animationDuration: p.dur, animationDelay: p.delay,
        }} />
      ))}

      <BayramPin />
      <QorTugma />

      {/* Card */}
      <div style={{
        position:'absolute', inset:0, zIndex:2,
        display:'flex', alignItems:'center', justifyContent:'center',
        padding:20,
      }}>
        <div className={`pg-card${shake ? ' pg-shake' : ''}${success ? ' pg-success-card' : ''}`}>

          {success ? (
            <div style={{ textAlign:'center', padding:'30px 20px' }}>
              <div className="pg-success-icon">✓</div>
              <div style={{
                fontSize:'calc(22px * var(--fs, 1))', fontWeight:900, color:'white', marginTop:18,
                textShadow:'0 0 20px rgba(16,185,129,0.8)',
              }}>Xush kelibsiz!</div>
            </div>
          ) : (
            <>
              <div style={{ textAlign:'center', marginBottom:20 }}>
                <div className="pg-logo">🌳</div>
                <div className="pg-family-name">{FAMILY_TITLE}</div>
                <div className="pg-shajarasi">
                  <span className="pg-star">✦</span>
                  <span className="pg-shajarasi-text"> SHAJARASI </span>
                  <span className="pg-star">✦</span>
                </div>
                <div className="pg-divider" />
                <div style={{ fontSize:'calc(13px * var(--fs, 1))', color:'rgba(196,181,253,0.75)', lineHeight:1.55, marginTop:16 }}>
                  Sahifaga kirish uchun{' '}
                  <strong style={{ color:'#c4b5fd' }}>PIN-kodni</strong> kiriting
                </div>
              </div>

              <div className={`pg-qator pg-${holat}`} role="group" aria-label="PIN-kod">
                {pin.map((v, i) => (
                  <label key={i} style={{ '--i': i }}
                    className={`pg-doira${v ? ' pg-tola' : ''}${fokus === i && !band ? ' pg-fokus' : ''}`}>
                    <input ref={el => inputs.current[i] = el}
                      type="password" inputMode="numeric" autoComplete="off" value={v}
                      aria-label={`${i + 1}-raqam`} autoFocus={i === 0}
                      // disabled emas: telefonda klaviatura yopilib qolmasin
                      readOnly={band}
                      onFocus={() => setFokus(i)}
                      onBlur={() => setFokus(f => f === i ? -1 : f)}
                      onChange={e => handleChange(i, e.target.value)}
                      onKeyDown={e => handleKeyDown(i, e)}
                      onPaste={handlePaste}
                    />
                    <span className="pg-orbita" aria-hidden="true" />
                    <span className="pg-kursor" aria-hidden="true" />
                    <span className="pg-nuqta" aria-hidden="true" />
                  </label>
                ))}
              </div>

              <div className={`pg-xabar pg-xabar-${holat}`} role="status" aria-live="polite">
                {holat === 'tekshir' && <span className="pg-aylana" aria-hidden="true" />}
                {holat === 'togri' && <span aria-hidden="true">✓</span>}
                {(holat === 'xato' || holat === 'uzildi') && <span aria-hidden="true">{holat === 'xato' ? '✕' : '⚠'}</span>}
                <span>{xabar || "4 ta raqam yozilgach o'zi ochiladi"}</span>
              </div>
              {holat === 'uzildi' && (
                <button type="button" className="pg-qayta" onClick={() => submit(pin.join(''))}>
                  Qayta tekshirish
                </button>
              )}

              <div style={{ marginTop:16, textAlign:'center', fontSize:'calc(11px * var(--fs, 1))', color:'rgba(100,116,139,0.8)' }}>
                5 daqiqa faoliyatsizlikdan keyin qayta so'raladi
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/* ══════════════════════════════════════════════════════════
   CSS
══════════════════════════════════════════════════════════ */
const CSS = `
.pg-aurora {
  position: absolute; left: -25%; top: -35%;
  width: 150%; height: 120%; z-index: 0; pointer-events: none;
  background:
    conic-gradient(from 0deg at 50% 50%,
      rgba(99,102,241,0)    0deg,
      rgba(99,102,241,0.17) 55deg,
      rgba(168,85,247,0.13) 130deg,
      rgba(56,189,248,0.10) 215deg,
      rgba(99,102,241,0)    320deg);
  filter: blur(70px);
  animation: pgAurora 46s linear infinite;
  mix-blend-mode: screen;
}
.pg-aurora2 {
  left: -35%; top: -10%; height: 130%;
  animation-duration: 72s; animation-direction: reverse;
  filter: blur(96px); opacity: 0.72;
}
@keyframes pgAurora {
  from { transform: rotate(0deg)   scale(1) }
  50%  { transform: rotate(180deg) scale(1.12) }
  to   { transform: rotate(360deg) scale(1) }
}
@media (prefers-reduced-motion: reduce) {
  .pg-aurora { animation: none }
}

.pg-bg {
  position: absolute; inset: 0;
  background: radial-gradient(ellipse at 20% 30%, #1a0a3d 0%, #0a051a 40%, #070412 100%);
  animation: pgBgPulse 8s ease-in-out infinite alternate;
}
@keyframes pgBgPulse {
  from { background: radial-gradient(ellipse at 20% 30%, #1a0a3d 0%, #0a051a 40%, #070412 100%) }
  to   { background: radial-gradient(ellipse at 75% 65%, #0d1a3d 0%, #0a0c1a 40%, #060410 100%) }
}

.pg-orb { position: absolute; border-radius: 50%; filter: blur(60px); pointer-events: none; }
.pg-orb1 {
  width:480px; height:480px; top:-120px; left:-100px;
  background: radial-gradient(circle, rgba(79,46,220,0.28) 0%, transparent 70%);
  animation: orbDrift1 12s ease-in-out infinite alternate;
}
.pg-orb2 {
  width:380px; height:380px; bottom:-80px; right:-80px;
  background: radial-gradient(circle, rgba(139,92,246,0.22) 0%, transparent 70%);
  animation: orbDrift2 10s ease-in-out infinite alternate;
}
.pg-orb3 {
  width:260px; height:260px; top:30%; right:12%;
  background: radial-gradient(circle, rgba(59,130,246,0.15) 0%, transparent 70%);
  animation: orbDrift3 14s ease-in-out infinite alternate;
}
.pg-orb4 {
  width:200px; height:200px; bottom:20%; left:8%;
  background: radial-gradient(circle, rgba(99,102,241,0.18) 0%, transparent 70%);
  animation: orbDrift1 9s 2s ease-in-out infinite alternate;
}
@keyframes orbDrift1 { from{transform:translate(0,0) scale(1)} to{transform:translate(60px,40px) scale(1.15)} }
@keyframes orbDrift2 { from{transform:translate(0,0) scale(1)} to{transform:translate(-50px,-30px) scale(1.1)} }
@keyframes orbDrift3 { from{transform:translate(0,0) scale(1)} to{transform:translate(-40px,50px) scale(1.2)} }

.pg-particle {
  position: absolute; bottom: -10px; border-radius: 50%;
  background: rgba(167,139,250,0.6);
  animation: pgFloat linear infinite;
  box-shadow: 0 0 6px 1px rgba(167,139,250,0.4);
}
@keyframes pgFloat {
  0%   { transform: translateY(0) scale(1);        opacity: 0 }
  10%  { opacity: 1 }
  90%  { opacity: 0.3 }
  100% { transform: translateY(-100vh) scale(0.3); opacity: 0 }
}


/* Node group fade-in */
.pg-node-g {
  animation: nodeFadeIn 0.6s cubic-bezier(0.34,1.5,0.64,1) both;
}
@keyframes nodeFadeIn {
  from { opacity:0; transform: scale(0.4) }
  to   { opacity:1; transform: scale(1)   }
}

/* Node circle pulse (erkak = indigo, ayol = pink) */
.pg-node {
  animation: nodeGlow 2.8s ease-in-out infinite alternate;
}
@keyframes nodeGlow {
  from { opacity:0.75 }
  to   { opacity:1; filter:url(#glow2) }
}

/* Icon text fade-in with node */
.pg-icon-text {
  animation: iconAppear 0.7s ease both;
}
@keyframes iconAppear {
  from { opacity:0 }
  to   { opacity:0.92 }
}

.pg-node-ring { animation: ringPulse 2.2s ease-in-out infinite; }
@keyframes ringPulse {
  0%,100%{ opacity:0.3; r:32px }
  50%    { opacity:0.85; r:43px }
}
/* Kichik nodes uchun aylanuvchi ring */
.pg-node-ring-small { animation: ringSmall 3s ease-in-out infinite alternate; }
@keyframes ringSmall {
  from { opacity:0.25; transform:scale(0.95) }
  to   { opacity:0.7;  transform:scale(1.08) }
}

/* ── Card ── */
.pg-card {
  position: relative; z-index: 2;
  width: 100%; max-width: 420px;
  background: linear-gradient(150deg, rgba(67,56,202,0.42), rgba(9,7,26,0.80) 52%, rgba(109,40,217,0.40));
  border-radius: 28px; padding: 32px 30px 28px;
  border: 1px solid rgba(196,181,253,0.26);
  box-shadow: 0 0 0 1px rgba(99,102,241,0.18), 0 44px 100px rgba(0,0,0,0.72),
              0 0 70px rgba(79,70,229,0.18),
              inset 0 1px 0 rgba(255,255,255,0.18),
              inset 0 -1px 0 rgba(255,255,255,0.05);
  backdrop-filter: blur(34px) saturate(180%);
  -webkit-backdrop-filter: blur(34px) saturate(180%);
  overflow: hidden;
  animation: cardIn 0.4s cubic-bezier(0.34,1.4,0.64,1);
  transition: box-shadow 0.3s;
}
.pg-card:hover {
  box-shadow: 0 0 0 1px rgba(139,92,246,0.3), 0 40px 90px rgba(0,0,0,0.75),
              inset 0 1px 0 rgba(255,255,255,0.06), 0 0 40px rgba(99,102,241,0.12);
}
@keyframes cardIn {
  from { opacity:0; transform: translateY(30px) scale(0.93) }
  to   { opacity:1; transform: translateY(0) scale(1) }
}
.pg-shake { animation: pgShake 0.45s ease !important }
@keyframes pgShake {
  0%,100%{transform:translateX(0)} 18%{transform:translateX(-12px)}
  38%{transform:translateX(12px)}  58%{transform:translateX(-8px)}
  78%{transform:translateX(8px)}
}
.pg-success-card {
  animation: successScale 0.85s cubic-bezier(0.34,1.4,0.64,1) forwards !important;
  background: rgba(5,40,25,0.9) !important;
  border-color: rgba(16,185,129,0.4) !important;
}
@keyframes successScale {
  0%  { transform:scale(1);    opacity:1 }
  50% { transform:scale(1.07); opacity:1 }
  100%{ transform:scale(0.88); opacity:0 }
}

/* ── Logo ── */
.pg-logo {
  width:72px; height:72px; border-radius:22px; margin:0 auto 16px;
  background:linear-gradient(135deg,#4f46e5,#7c3aed,#6366f1);
  display:flex; align-items:center; justify-content:center; font-size:calc(36px * var(--fs, 1));
  box-shadow:0 8px 32px rgba(99,102,241,0.55),0 0 0 1px rgba(167,139,250,0.2);
  animation:logoFloat 3s ease-in-out infinite;
}
@keyframes logoFloat {
  0%,100%{transform:translateY(0) rotate(-1deg)}
  50%    {transform:translateY(-6px) rotate(1deg)}
}

.pg-family-name {
  font-size:calc(22px * var(--fs, 1)); font-weight:900; letter-spacing:-0.3px; line-height:1.2;
  background:linear-gradient(135deg,#c4b5fd 0%,#a78bfa 30%,#818cf8 60%,#c4b5fd 100%);
  background-size:200% 100%;
  -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text;
  animation:nameShimmer 3.5s linear infinite; margin-bottom:6px;
}
@keyframes nameShimmer {
  0%  {background-position:200% center}
  100%{background-position:-200% center}
}

.pg-shajarasi { display:flex; align-items:center; justify-content:center; gap:6px; margin-bottom:4px; }
.pg-shajarasi-text {
  font-size:calc(11px * var(--fs, 1)); font-weight:800; letter-spacing:4px;
  color:rgba(167,139,250,0.7); text-transform:uppercase;
}
.pg-star {
  color:#a78bfa; font-size:max(10.5px, calc(10px * var(--fs, 1))); animation:starSpin 4s linear infinite; display:inline-block;
}
.pg-star:last-child { animation-direction:reverse }
@keyframes starSpin {
  from{transform:rotate(0deg) scale(1)} 50%{transform:rotate(180deg) scale(1.3)}
  to{transform:rotate(360deg) scale(1)}
}

.pg-divider {
  height:1px; margin:14px auto 0; width:70%;
  background:linear-gradient(90deg,transparent,rgba(139,92,246,0.5),transparent);
  animation:divGlow 2.5s ease-in-out infinite alternate;
}
@keyframes divGlow { from{opacity:0.4;width:50%} to{opacity:1;width:80%} }

/* ── PIN doiralari ── */
.pg-qator { --rang: 139,92,246; display:flex; gap:16px; justify-content:center; margin:4px 0 20px; }
.pg-togri { --rang: 16,185,129; }
.pg-xato  { --rang: 239,68,68; }
.pg-uzildi { --rang: 245,158,11; }
.pg-doira {
  position:relative; width:62px; height:62px; border-radius:50%; cursor:pointer; flex-shrink:0;
  display:grid; place-items:center;
  background:radial-gradient(circle at 34% 26%, rgba(255,255,255,0.16), rgba(20,13,52,0.72) 58%);
  border:1.5px solid rgba(196,181,253,0.24);
  box-shadow:inset 0 3px 10px rgba(0,0,0,0.45), inset 0 -1px 0 rgba(255,255,255,0.1);
  transition:transform .28s cubic-bezier(.34,1.6,.64,1), border-color .25s, box-shadow .25s;
}
.pg-doira:hover { border-color:rgba(196,181,253,0.5); }
.pg-doira input {
  position:absolute; inset:0; width:100%; height:100%; border:0; border-radius:50%; padding:0;
  background:transparent; color:transparent; caret-color:transparent; outline:none; opacity:0;
  cursor:pointer; font-size:16px;   /* 16px dan kichik bo'lsa iOS sahifani kattalashtiradi */
}
.pg-fokus {
  transform:translateY(-3px) scale(1.07);
  border-color:rgba(var(--rang),0.35);
  box-shadow:0 0 26px rgba(var(--rang),0.5), inset 0 3px 10px rgba(0,0,0,0.4);
}
.pg-tola, .pg-togri .pg-doira, .pg-xato .pg-doira {
  border-color:rgba(var(--rang),0.85);
  box-shadow:0 0 20px rgba(var(--rang),0.42), inset 0 0 14px rgba(var(--rang),0.28);
}

/* Kursor: miltillovchi chiziq o'rniga nafas oluvchi nur va uni aylanuvchi iz */
.pg-kursor, .pg-nuqta, .pg-orbita { position:absolute; pointer-events:none; border-radius:50%; }
.pg-kursor { width:9px; height:9px; opacity:0; background:#e0e7ff; }
.pg-fokus:not(.pg-tola) .pg-kursor { animation:pgKursor 1.25s ease-in-out infinite; }
@keyframes pgKursor {
  0%,100% { opacity:.3; transform:scale(.6); box-shadow:0 0 0 0 rgba(165,180,252,.55) }
  50%     { opacity:1;  transform:scale(1);  box-shadow:0 0 14px 5px rgba(165,180,252,.5) }
}
.pg-orbita {
  inset:-5px; opacity:0; transition:opacity .25s;
  background:conic-gradient(from 0deg, transparent 0 52%, rgba(129,140,248,.9) 82%, #f0abfc 100%);
  -webkit-mask:radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
          mask:radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
}
.pg-fokus .pg-orbita { opacity:1; animation:pgAylan 1.7s linear infinite; }
.pg-tekshir .pg-orbita { opacity:1; animation:pgAylan .8s linear infinite; animation-delay:calc(var(--i) * -.12s); }
@keyframes pgAylan { to { transform:rotate(360deg) } }

.pg-nuqta {
  width:20px; height:20px; transform:scale(0); transition:transform .3s cubic-bezier(.34,1.9,.64,1);
  background:radial-gradient(circle at 35% 30%, #fff, rgba(var(--rang),1) 62%);
  box-shadow:0 0 18px rgba(var(--rang),0.9);
}
.pg-tola .pg-nuqta { transform:scale(1); }
.pg-tekshir .pg-nuqta { animation:pgTolqin .9s ease-in-out infinite; animation-delay:calc(var(--i) * .11s); }
@keyframes pgTolqin { 0%,100% { transform:scale(.75) } 45% { transform:scale(1.2) } }
.pg-togri .pg-doira { animation:pgSakra .5s cubic-bezier(.34,1.6,.64,1) both; animation-delay:calc(var(--i) * .08s); }
@keyframes pgSakra { 40% { transform:translateY(-9px) scale(1.1) } }

.pg-xabar {
  min-height:42px; display:flex; align-items:center; justify-content:center; gap:9px; text-align:center;
  padding:9px 14px; border-radius:21px; border:1px solid transparent;
  font-size:calc(13px * var(--fs, 1)); font-weight:700; color:rgba(196,181,253,0.8);
  transition:background .25s, border-color .25s, color .25s;
}
.pg-xabar-togri  { color:#6ee7b7; background:rgba(16,185,129,.14); border-color:rgba(16,185,129,.4); }
.pg-xabar-xato   { color:#fca5a5; background:rgba(239,68,68,.13);  border-color:rgba(239,68,68,.4); }
.pg-xabar-uzildi { color:#fcd34d; background:rgba(245,158,11,.12); border-color:rgba(245,158,11,.38); }
.pg-aylana {
  width:15px; height:15px; border-radius:50%; flex-shrink:0;
  border:2px solid rgba(196,181,253,.25); border-top-color:#c4b5fd; animation:pgAylan .7s linear infinite;
}
.pg-qayta {
  width:100%; margin-top:10px; padding:12px; border:0; border-radius:22px; cursor:pointer; color:#fff;
  background:linear-gradient(135deg,#4f46e5,#7c3aed); font-weight:800; font-size:calc(14px * var(--fs, 1));
}
@media (max-width: 380px) { .pg-doira { width:54px; height:54px } .pg-qator { gap:12px } }
@media (prefers-reduced-motion: reduce) {
  .pg-doira, .pg-doira * { animation:none !important; transition:none !important }
  .pg-fokus:not(.pg-tola) .pg-kursor { opacity:1 }
}

.pg-success-icon {
  width:80px; height:80px; border-radius:50%; margin:0 auto;
  background:linear-gradient(135deg,#10b981,#059669);
  display:flex; align-items:center; justify-content:center;
  font-size:calc(40px * var(--fs, 1)); color:white; font-weight:900;
  box-shadow:0 0 0 20px rgba(16,185,129,0.15),0 8px 32px rgba(16,185,129,0.5);
  animation:successPop 0.5s cubic-bezier(0.34,1.6,0.64,1);
}
@keyframes successPop {
  from{transform:scale(0);opacity:0}
  to{transform:scale(1);opacity:1}
}
`
