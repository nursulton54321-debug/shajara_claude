import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import useAuthStore from '../store/authStore'
import useThemeStore from '../store/themeStore'
import { useModalA11y } from '../hooks/useModalA11y'
import RoyxatForm from './RoyxatForm'

export default function AuthModal({ onClose }) {
  const { login } = useAuthStore()
  const { isDark } = useThemeStore()
  const navigate = useNavigate()
  const [royxat, setRoyxat] = useState(false)

  const [form, setForm] = useState({ username: '', password: '' })
  const [showPass, setShowPass] = useState(false)

  const [errors, setErrors] = useState({})  // { field: message }
  const [loading, setLoading] = useState(false)

  const bg    = isDark ? '#0f172a' : '#ffffff'
  const bg2   = isDark ? '#1e293b' : '#f8fafc'
  const brd   = isDark ? '#334155' : '#e2e8f0'
  const txt   = isDark ? '#f1f5f9' : '#0f172a'
  const muted = isDark ? '#94a3b8' : '#64748b'

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    setErrors(e => ({ ...e, [k]: '', general: '' }))
  }

  // ── Validatsiya (client-side) ──────────────────────────────────
  function validate() {
    const e = {}
    if (!form.username.trim()) e.username = "Foydalanuvchi nomini kiriting."
    if (!form.password)        e.password = "Parolni kiriting."
    return e
  }

  // ── Login ──────────────────────────────────────────────────────
  async function handleLogin(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      await login(form.username, form.password)
      onClose()
    } catch (err) {
      const d = err?.response?.data
      const msg = typeof d === 'string' ? d
        : d?.detail || d?.non_field_errors?.[0] || "Login yoki parol xato."
      setErrors({ general: msg })
    } finally { setLoading(false) }
  }

  // Escape bilan yopiladi, Tab oyna ichida qoladi (hooks/useModalA11y.js)
  const oynaAtr = useModalA11y(true, onClose, royxat ? "Ro'yxatdan o'tish" : 'Tizimga kirish')

  return (
    <div
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{
        position: 'fixed', inset: 0, zIndex: 99999,
        background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16, animation: 'confirmFadeIn 0.2s ease',
      }}
    >
      <div {...oynaAtr} style={{
        width: '100%', maxWidth: 420,
        background: bg, borderRadius: 22,
        border: `1.5px solid ${brd}`,
        boxShadow: isDark
          ? '0 32px 80px rgba(0,0,0,0.65), 0 0 0 1px rgba(99,102,241,0.15)'
          : '0 32px 80px rgba(0,0,0,0.14), 0 0 0 1px rgba(99,102,241,0.12)',
        overflow: 'hidden',
        animation: 'confirmSlideUp 0.25s cubic-bezier(0.34,1.4,0.64,1)',
        maxHeight: '95vh', overflowY: 'auto',
      }}>

        {/* Header */}
        <div style={{ padding: '22px 24px 0', textAlign: 'center' }}>
          <div style={{
            width: 52, height: 52, borderRadius: 15, margin: '0 auto 12px',
            background: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 'calc(26px * var(--fs, 1))', boxShadow: '0 8px 24px rgba(99,102,241,0.4)',
          }}>🌳</div>
          <div style={{ fontSize: 'calc(19px * var(--fs, 1))', fontWeight: 900, color: txt, marginBottom: 3 }}>
            {royxat ? "Ro'yxatdan o'tish" : 'Shajara tizimiga kirish'}
          </div>
          <div style={{ fontSize: 'calc(12.5px * var(--fs, 1))', color: muted }}>
            {royxat ? "O'zingizga hisob oching" : "Daraxtni to'liq boshqarish uchun kiring"}
          </div>
        </div>

        {/* Kirish / Ro'yxatdan o'tish */}
        <div role="tablist" style={{ display: 'flex', gap: 4, margin: '14px 24px 0', padding: 4, borderRadius: 12, background: bg2, border: `1px solid ${brd}` }}>
          {[[false, 'Kirish'], [true, "Ro'yxatdan o'tish"]].map(([qiymat, nomi]) => (
            <button key={nomi} type="button" role="tab" aria-selected={royxat === qiymat}
              onClick={() => setRoyxat(qiymat)}
              style={{
                flex: 1, padding: '8px 6px', borderRadius: 9, border: 'none', cursor: 'pointer',
                fontSize: 'calc(13px * var(--fs, 1))', fontWeight: 800,
                background: royxat === qiymat ? 'linear-gradient(135deg,#6366f1,#8b5cf6)' : 'transparent',
                color: royxat === qiymat ? 'white' : muted,
              }}>{nomi}</button>
          ))}
        </div>

        {royxat && (
          <RoyxatForm onTayyor={(azo) => {
            toast.success(`Xush kelibsiz, ${azo.first_name || azo.username}! Profilingizni to'ldiring.`)
            onClose()
            navigate('/my-profile')
          }} />
        )}

        {/* Form */}
        {!royxat && <form
          onSubmit={handleLogin}
          style={{ padding: '16px 24px 0' }}
        >
          {/* Username */}
          <div style={{ marginBottom: 8 }}>
            <input
              placeholder="Foydalanuvchi nomi"
              value={form.username}
              onChange={e => set('username', e.target.value)}
              required
              autoComplete="username"
              style={iStyle(isDark, errors.username ? '#ef4444' : brd, bg2, txt)}
            />
            {errors.username && <ErrMsg msg={errors.username} isDark={isDark} />}
          </div>

          {/* Parol */}
          <div style={{ marginBottom: 8 }}>
            <div style={{ position: 'relative' }}>
              <input
                type={showPass ? 'text' : 'password'}
                placeholder="Parol"
                value={form.password}
                onChange={e => set('password', e.target.value)}
                required
                autoComplete="current-password"
                style={{ ...iStyle(isDark, errors.password ? '#ef4444' : brd, bg2, txt), paddingRight: 40 }}
              />
              <button
                type="button"
                onClick={() => setShowPass(v => !v)}
                tabIndex={-1}
                style={{
                  position: 'absolute', right: 10, top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: muted, fontSize: 'calc(16px * var(--fs, 1))', padding: 2, lineHeight: 1,
                }}
              >{showPass ? '🙈' : '👁️'}</button>
            </div>
            {errors.password && <ErrMsg msg={errors.password} isDark={isDark} />}
          </div>

          {/* Umumiy xato */}
          {errors.general && (
            <div style={{
              marginBottom: 10, padding: '9px 12px', borderRadius: 10,
              background: isDark ? '#450a0a' : '#fef2f2',
              border: `1px solid ${isDark ? '#7f1d1d' : '#fecaca'}`,
              color: isDark ? '#f87171' : '#dc2626',
              fontSize: 'calc(12.5px * var(--fs, 1))', fontWeight: 600,
            }}>{errors.general}</div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%', marginTop: 6, padding: '12px',
              borderRadius: 12, border: 'none', cursor: loading ? 'wait' : 'pointer',
              background: loading
                ? (isDark ? '#334155' : '#e2e8f0')
                : 'linear-gradient(135deg,#6366f1,#8b5cf6)',
              color: loading ? muted : 'white',
              fontSize: 'calc(14px * var(--fs, 1))', fontWeight: 800,
              boxShadow: loading ? 'none' : '0 6px 20px rgba(99,102,241,0.4)',
              transition: 'all 0.18s',
            }}>
            {loading ? 'Yuklanmoqda...' : '→ Kirish'}
          </button>
        </form>}

        {/* Footer */}
        <div style={{ padding: '14px 24px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, height: 1, background: brd }} />
          <span style={{ fontSize: 'calc(11.5px * var(--fs, 1))', color: muted }}>yoki</span>
          <div style={{ flex: 1, height: 1, background: brd }} />
        </div>
        <div style={{ padding: '10px 24px 22px' }}>
          <button
            onClick={onClose}
            style={{
              width: '100%', padding: '10px',
              borderRadius: 12, cursor: 'pointer', fontWeight: 700, fontSize: 'calc(13px * var(--fs, 1))',
              border: `1.5px solid ${brd}`,
              background: 'transparent', color: muted, transition: 'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = isDark ? '#1e293b' : '#f8fafc'; e.currentTarget.style.color = txt }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = muted }}
          >
            🌳 Asosiy sahifaga o'tish (mehmon sifatida)
          </button>
        </div>
      </div>
    </div>
  )
}

function ErrMsg({ msg, isDark }) {
  return (
    <div style={{
      marginTop: 4, fontSize: 'calc(11.5px * var(--fs, 1))', fontWeight: 600,
      color: isDark ? '#f87171' : '#dc2626',
      paddingLeft: 2,
    }}>{msg}</div>
  )
}

function iStyle(isDark, brd, bg2, txt) {
  return {
    width: '100%', padding: '10px 13px',
    borderRadius: 11, border: `1.5px solid ${brd}`,
    background: bg2, color: txt,
    fontSize: 'calc(13px * var(--fs, 1))', fontWeight: 500,
    outline: 'none', boxSizing: 'border-box',
    transition: 'border-color 0.15s',
  }
}
