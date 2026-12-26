import { useCallback, useEffect, useState } from 'react'
import { hisobSavoli, royxatdanOt } from '../api/users'
import useAuthStore from '../store/authStore'
import useThemeStore from '../store/themeStore'
import ParolKuchi from './PasswordStrength'

const BOSH = { first_name: '', last_name: '', username: '', password: '', password2: '', javob: '' }

/** Mustaqil ro'yxatdan o'tish formasi. onTayyor — hisob ochilgach. */
export default function RoyxatForm({ onTayyor }) {
  const { isDark } = useThemeStore()
  const loginWithTokens = useAuthStore(s => s.loginWithTokens)
  const [form, setForm] = useState(BOSH)
  const [xato, setXato] = useState({})
  const [misol, setMisol] = useState(null)      // { savol, kalit }
  const [korsat, setKorsat] = useState(false)
  const [band, setBand] = useState(false)

  const c = isDark
    ? { bg: '#1e293b', brd: '#334155', txt: '#f1f5f9', muted: '#94a3b8', xato: '#f87171' }
    : { bg: '#f8fafc', brd: '#e2e8f0', txt: '#0f172a', muted: '#64748b', xato: '#dc2626' }

  const yangiMisol = useCallback(async () => {
    setMisol(null)
    setForm(f => ({ ...f, javob: '' }))
    try {
      setMisol((await hisobSavoli()).data)
    } catch (e) {
      const st = e?.response?.status
      setXato(x => ({ ...x, umumiy: st === 401 || st === 403
        ? 'Avval sayt PIN kodini kiriting: saytni qulflab, qayta oching.'
        : "Misol yuklanmadi. Internetni tekshirib, ↻ tugmasini bosing." }))
    }
  }, [])
  useEffect(() => { yangiMisol() }, [yangiMisol])

  const yoz = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    setXato(x => ({ ...x, [k]: '', umumiy: '' }))
  }

  function tekshir() {
    const x = {}
    if (!form.first_name.trim()) x.first_name = 'Ismingizni yozing.'
    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(form.username.trim()))
      x.username = 'Login 3-30 belgi: lotin harflari, raqam, nuqta, chiziqcha.'
    if (form.password.length < 8) x.password = 'Parol kamida 8 ta belgi.'
    if (form.password !== form.password2) x.password2 = 'Parollar mos emas.'
    if (!form.javob.trim()) x.javob = 'Misol javobini yozing.'
    return x
  }

  async function yubor(e) {
    e.preventDefault()
    if (band) return
    const x = tekshir()
    if (Object.keys(x).length) { setXato(x); return }
    setBand(true)
    try {
      const { password2: _, ...tana } = form
      const res = await royxatdanOt({ ...tana, username: form.username.trim(), kalit: misol?.kalit })
      loginWithTokens(res.data)
      onTayyor(res.data.user)
    } catch (err) {
      const d = err?.response?.data
      const st = err?.response?.status
      if (st === 400 && d && typeof d === 'object') {
        const x2 = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)]))
        if (!Object.keys(x2).some(k => k in BOSH)) x2.umumiy = Object.values(x2)[0]
        setXato(x2)
        // Har misolga bitta urinish beriladi
        if (x2.javob) yangiMisol()
      } else setXato({ umumiy: st === 429 ? "Juda ko'p urinish. Bir daqiqa kutib, qayta bosing."
        : d?.detail || "Ro'yxatdan o'tib bo'lmadi. Qayta urinib ko'ring." })
    } finally { setBand(false) }
  }

  const uslub = (k) => ({
    width: '100%', padding: '10px 13px', borderRadius: 11, boxSizing: 'border-box',
    border: `1.5px solid ${xato[k] ? '#ef4444' : c.brd}`, background: c.bg, color: c.txt,
    fontSize: 'calc(13px * var(--fs, 1))', fontWeight: 500, outline: 'none',
  })
  // Komponent emas, oddiy funksiya: aks holda har harfda maydon qayta yaratilib, kursor yo'qoladi
  const maydon = (k, nomi, atr = {}) => (
    <div style={{ marginBottom: 8, minWidth: 0 }}>
      <input
        aria-label={nomi} placeholder={nomi} value={form[k]} aria-invalid={!!xato[k]}
        onChange={e => yoz(k, e.target.value)} style={uslub(k)} {...atr}
      />
      {k === 'password' && <ParolKuchi parol={form.password} shaxsiy={[form.username, form.first_name, form.last_name]} />}
      {xato[k] && <Xato rang={c.xato}>{xato[k]}</Xato>}
    </div>
  )
  const parolTuri = korsat ? 'text' : 'password'

  return (
    <form onSubmit={yubor} noValidate style={{ padding: '16px 24px 0' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', columnGap: 8 }}>
        {maydon('first_name', 'Ism', { autoComplete: 'given-name', maxLength: 150 })}
        {maydon('last_name', 'Familiya', { autoComplete: 'family-name', maxLength: 150 })}
      </div>
      {maydon('username', 'Login', { autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, maxLength: 30 })}
      {maydon('password', 'Parol (kamida 8 belgi)', { type: parolTuri, autoComplete: 'new-password' })}
      {maydon('password2', 'Parolni takrorlang', { type: parolTuri, autoComplete: 'new-password' })}
      <label style={{ display: 'flex', alignItems: 'center', gap: 7, margin: '0 0 10px', cursor: 'pointer',
        fontSize: 'calc(12px * var(--fs, 1))', color: c.muted }}>
        <input type="checkbox" checked={korsat} onChange={e => setKorsat(e.target.checked)} />
        Parolni ko'rsatish
      </label>

      <div style={{ marginBottom: 10, padding: '10px 12px', borderRadius: 11, background: c.bg, border: `1.5px solid ${xato.javob ? '#ef4444' : c.brd}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span data-testid="misol" style={{ fontWeight: 800, color: c.txt, whiteSpace: 'nowrap', fontSize: 'calc(15px * var(--fs, 1))' }}>
            🧮 {misol ? `${misol.savol} =` : '…'}
          </span>
          <input
            aria-label="Misol javobi" placeholder="Javob" inputMode="numeric" autoComplete="off" maxLength={4}
            value={form.javob} onChange={e => yoz('javob', e.target.value.replace(/\D/g, ''))}
            style={{ ...uslub('javob'), flex: 1, minWidth: 0, background: isDark ? '#0f172a' : '#fff' }}
          />
          <button type="button" onClick={yangiMisol} aria-label="Boshqa misol" title="Boshqa misol" style={{
            width: 38, height: 38, flexShrink: 0, borderRadius: 10, border: `1.5px solid ${c.brd}`,
            background: 'transparent', color: c.muted, cursor: 'pointer', fontSize: 'calc(16px * var(--fs, 1))',
          }}>↻</button>
        </div>
        {xato.javob && <Xato rang={c.xato}>{xato.javob}</Xato>}
      </div>

      {xato.umumiy && (
        <div role="alert" style={{
          marginBottom: 10, padding: '9px 12px', borderRadius: 10, color: c.xato, fontWeight: 600,
          background: isDark ? '#450a0a' : '#fef2f2', border: `1px solid ${isDark ? '#7f1d1d' : '#fecaca'}`,
          fontSize: 'calc(12.5px * var(--fs, 1))',
        }}>{xato.umumiy}</div>
      )}

      <button type="submit" disabled={band || !misol} style={{
        width: '100%', padding: 12, borderRadius: 12, border: 'none', fontWeight: 800,
        fontSize: 'calc(14px * var(--fs, 1))', cursor: band ? 'wait' : 'pointer',
        background: band || !misol ? (isDark ? '#334155' : '#e2e8f0') : 'linear-gradient(135deg,#6366f1,#8b5cf6)',
        color: band || !misol ? c.muted : '#fff',
      }}>{band ? 'Yuborilmoqda…' : "✓ Ro'yxatdan o'tish"}</button>
    </form>
  )
}

function Xato({ rang, children }) {
  return (
    <div role="alert" style={{ marginTop: 4, paddingLeft: 2, fontWeight: 600, color: rang,
      fontSize: 'calc(11.5px * var(--fs, 1))' }}>{children}</div>
  )
}
