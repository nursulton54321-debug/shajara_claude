/**
 * Butun sayt uchun yagona qobiq: yon panel + mobil navigatsiya + kontent.
 * Foydalanuvchi va admin sahifalari aynan shu komponentdan foydalanadi,
 * shuning uchun ko'rinish hamma joyda bir xil.
 */
import { BOT_URL } from '../utils/bot'
import { useEffect, useMemo, useState } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import useAuthStore from '../store/authStore'
import useThemeStore from '../store/themeStore'
import { QorBelgi } from './QorSozlama'
import useQorStore from '../store/qorStore'
import { useBreakpoints } from '../hooks/useMediaQuery'
import GlobalSearch, { useGlobalSearchTrigger } from './GlobalSearch'
import AuthModal from './AuthModal'
import { clearPinSession } from './PinGate'
import { portretlarniTozala } from '../utils/pinPortretlar'
import { FAMILY_TITLE } from '../utils/family'

const EXPANDED = 236
const COLLAPSED = 68

const SHELL_CSS = `
@keyframes shellLabelIn { from { opacity:0; transform:translateX(-8px) } to { opacity:1; transform:translateX(0) } }
@keyframes shellTipIn   { from { opacity:0; transform:translateX(-6px) } to { opacity:1; transform:translateX(0) } }

.shell-link {
  display:flex; align-items:center; text-decoration:none; border-radius:11px;
  transition: background .15s, color .15s, transform .18s; position:relative;
  outline:none;
}
.shell-link:not(.active):hover { transform: translateX(3px); background: var(--shell-hover); }
.shell-link:focus-visible { box-shadow: 0 0 0 2px var(--accent, #6366f1); }
.shell-link.active {
  background: linear-gradient(135deg,#3b82f6,#6366f1) !important;
  color:#fff !important; box-shadow: 0 4px 14px rgba(59,130,246,.38);
}
.shell-btn {
  display:flex; align-items:center; width:100%; border:none; cursor:pointer;
  background:transparent; border-radius:10px; transition: background .15s;
  font-family:inherit;
}
.shell-btn:hover { background: var(--shell-hover); }
.shell-nav::-webkit-scrollbar { width:6px }
.shell-nav::-webkit-scrollbar-thumb { background: var(--shell-scroll); border-radius:3px }

.shell-mobile-nav { display:none }
.shell-menyu  { display:none }
@media (max-width: 767px) {
  .shell-aside { display:none !important }
  .shell-mobile-nav { display:flex !important }
  .shell-menyu  { display:block !important }
  .shell-main { padding-bottom: 82px !important }
}
`

function Tip({ show, label, left }) {
  if (!show) return null
  return (
    <div style={{
      position: 'absolute', left, top: '50%', transform: 'translateY(-50%)',
      background: '#0f172a', color: '#fff', fontSize: 'calc(13px * var(--fs,1))', fontWeight: 700,
      padding: '7px 13px', borderRadius: 11, whiteSpace: 'nowrap', zIndex: 9999,
      pointerEvents: 'none', boxShadow: '0 8px 28px rgba(0,0,0,.35)',
      border: '1px solid rgba(255,255,255,.12)', animation: 'shellTipIn .15s ease both',
    }}>{label}</div>
  )
}

export default function AppShell({ navGroups, mobileItems, badge }) {
  const { user, chiqish, isAdmin } = useAuthStore()
  const { isDark, toggle, init } = useThemeStore()
  const qorniSozla = useQorStore(s => s.panelniOch)
  const { isMobile, isTablet } = useBreakpoints()
  const navigate = useNavigate()
  const location = useLocation()
  const openSearch = useGlobalSearchTrigger()

  const [userCollapsed, setUserCollapsed] = useState(
    () => localStorage.getItem('sidebar_collapsed') === 'true'
  )
  const [tip, setTip] = useState(null)
  const [showAuth, setShowAuth] = useState(false)
  const [fabOpen, setFabOpen] = useState(false)

  // Tez amallar menyusi — oyna emas, shuning uchun role="dialog" bermaymiz;
  // lekin Escape bilan yopilishi kerak (ochiq fon sahifani to'sib turadi)
  useEffect(() => {
    if (!fabOpen) return
    const tugma = (e) => { if (e.key === 'Escape') setFabOpen(false) }
    document.addEventListener('keydown', tugma)
    return () => document.removeEventListener('keydown', tugma)
  }, [fabOpen])

  useEffect(() => { init() }, [init])
  useEffect(() => { setFabOpen(false) }, [location.pathname])

  // Tor ekranda yon panel avtomatik yig'iladi (foydalanuvchi tanlovi saqlanadi)
  const collapsed = isTablet ? true : userCollapsed
  const W = collapsed ? COLLAPSED : EXPANDED

  function toggleSidebar() {
    const next = !userCollapsed
    setUserCollapsed(next)
    localStorage.setItem('sidebar_collapsed', String(next))
  }

  const c = useMemo(() => ({
    side: isDark ? '#1e293b' : '#ffffff',
    brd: isDark ? '#334155' : '#e8edf4',
    txt1: isDark ? '#f1f5f9' : '#1e293b',
    txt2: isDark ? '#94a3b8' : '#64748b',
    txtM: isDark ? '#64748b' : '#94a3b8',
    hover: isDark ? '#334155' : '#f1f5f9',
    sunken: isDark ? '#0f172a' : '#f8fafc',
    scroll: isDark ? '#334155' : '#e2e8f0',
  }), [isDark])

  const allItems = navGroups.flatMap(g => g.items)
  const mobile = (mobileItems || allItems).slice(0, 4)
  // Menyu ichidagi bo'limlarning belgisi tugmaning o'zida ham ko'rinsin
  const menyuBelgisi = allItems.some(i => !mobile.some(m => m.to === i.to) && badge?.[i.to] > 0)

  const vars = { '--shell-hover': c.hover, '--shell-scroll': c.scroll }
  const fz = n => `calc(${n}px * var(--fs,1))`

  /* ── Yon paneldagi havola ── */
  function NavItem({ to, label, icon, end, needsAuth }) {
    return (
      <div style={{ position: 'relative' }}
        onMouseEnter={() => collapsed && setTip(to)}
        onMouseLeave={() => setTip(null)}>
        <NavLink
          to={to} end={end}
          title={collapsed ? label : undefined}
          className={({ isActive }) => `shell-link${isActive ? ' active' : ''}`}
          onClick={e => { if (needsAuth && !user) { e.preventDefault(); setShowAuth(true) } }}
          style={({ isActive }) => ({
            gap: collapsed ? 0 : 11,
            padding: collapsed ? '9px 0' : '7px 12px', lineHeight: 1.3,
            justifyContent: collapsed ? 'center' : 'flex-start',
            color: isActive ? '#fff' : c.txt2,
            fontSize: fz(14), fontWeight: isActive ? 700 : 500,
          })}>
          <span style={{ fontSize: fz(18), width: 22, textAlign: 'center', flexShrink: 0 }}>{icon}</span>
          {!collapsed && <span style={{ animation: 'shellLabelIn .2s ease both', whiteSpace: 'nowrap' }}>{label}</span>}
          {!collapsed && badge?.[to] > 0 && (
            <span style={{
              marginLeft: 'auto', minWidth: 20, padding: '1px 6px', borderRadius: 10,
              background: '#ef4444', color: '#fff', fontSize: fz(11), fontWeight: 900, textAlign: 'center',
            }}>{badge[to] > 99 ? '99+' : badge[to]}</span>
          )}
        </NavLink>
        <Tip show={collapsed && tip === to} label={`${icon} ${label}`} left={W + 10} />
      </div>
    )
  }

  /* ── Quyi qismdagi tugma ── */
  function FootBtn({ id, icon, label, color, onClick, href, belgi }) {
    const inner = (
      <>
        <span style={{ fontSize: fz(17), width: 22, textAlign: 'center', flexShrink: 0 }}>{belgi || icon}</span>
        {!collapsed && <span style={{ animation: 'shellLabelIn .2s ease both', whiteSpace: 'nowrap' }}>{label}</span>}
      </>
    )
    const style = {
      gap: collapsed ? 0 : 9,
      justifyContent: collapsed ? 'center' : 'flex-start',
      padding: collapsed ? '8px 0' : '6px 11px', lineHeight: 1.3,
      color: color || c.txt2, fontSize: fz(13), fontWeight: 600,
      textDecoration: 'none',
    }
    return (
      <div style={{ position: 'relative' }}
        onMouseEnter={() => collapsed && setTip(id)}
        onMouseLeave={() => setTip(null)}>
        {href
          ? <a className="shell-btn" href={href} target="_blank" rel="noreferrer" style={style} title={label}>{inner}</a>
          : <button className="shell-btn" onClick={onClick} style={style} title={label}>{inner}</button>}
        <Tip show={collapsed && tip === id} label={`${icon} ${label}`} left={W + 10} />
      </div>
    )
  }

  return (
    <>
      <style>{SHELL_CSS}</style>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}

      <div style={{ ...vars, display: 'flex', height: '100dvh', overflow: 'hidden', background: 'var(--bg-app)' }}>

        {/* ══════════ YON PANEL ══════════ */}
        <aside className="shell-aside" style={{
          width: W, minWidth: W, flexShrink: 0, display: 'flex', flexDirection: 'column',
          background: c.side, borderRight: `1px solid ${c.brd}`,
          boxShadow: isDark ? '2px 0 12px rgba(0,0,0,.3)' : '2px 0 10px rgba(0,0,0,.05)',
          transition: 'width .26s cubic-bezier(.4,0,.2,1), min-width .26s cubic-bezier(.4,0,.2,1)',
          position: 'relative', zIndex: 20,
        }}>
          {/* yig'ish tugmasi panel chetida turadi */}
          {!isTablet && (
            <button onClick={toggleSidebar} title={collapsed ? 'Panelni ochish' : 'Panelni yopish'}
              aria-label={collapsed ? 'Panelni ochish' : 'Panelni yopish'}
              style={{
                position: 'absolute', top: 18, right: -13, width: 26, height: 26, borderRadius: '50%',
                border: `1.5px solid ${c.brd}`, background: c.side, color: c.txt2,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: fz(13), fontWeight: 900, cursor: 'pointer', zIndex: 50,
                boxShadow: isDark ? '0 2px 10px rgba(0,0,0,.5)' : '0 2px 10px rgba(0,0,0,.15)',
                transition: 'transform .3s', transform: collapsed ? 'rotate(180deg)' : 'none',
              }}>‹</button>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', minWidth: 0 }}>

            {/* Logo */}
            <div style={{
              padding: '12px 14px', borderBottom: `1px solid ${c.brd}`, minHeight: 62,
              display: 'flex', alignItems: 'center', gap: 10,
              justifyContent: collapsed ? 'center' : 'flex-start',
            }}>
              <NavLink to="/" style={{ textDecoration: 'none', flexShrink: 0 }} aria-label="Bosh sahifa">
                <div style={{
                  width: 38, height: 38, borderRadius: 12, display: 'flex',
                  alignItems: 'center', justifyContent: 'center', fontSize: fz(20),
                  background: 'linear-gradient(135deg,#3b82f6,#6366f1)',
                  boxShadow: '0 4px 12px rgba(99,102,241,.4)',
                }}>🌳</div>
              </NavLink>
              {!collapsed && (
                <div style={{ minWidth: 0, animation: 'shellLabelIn .2s ease both' }}>
                  <div style={{ fontSize: fz(14), fontWeight: 800, color: c.txt1, lineHeight: 1.2 }}>Shajara</div>
                  <div style={{
                    fontSize: fz(11.5), color: c.txtM, overflow: 'hidden',
                    textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>{FAMILY_TITLE}</div>
                </div>
              )}
            </div>

            {/* Qidiruv */}
            <div style={{ padding: collapsed ? '9px 0' : '9px 11px', display: 'flex', justifyContent: 'center', position: 'relative' }}
              onMouseEnter={() => collapsed && setTip('search')}
              onMouseLeave={() => setTip(null)}>
              <button onClick={openSearch} title="Qidirish" aria-label="Qidirish" style={{
                width: collapsed ? 40 : '100%', height: collapsed ? 40 : 'auto',
                display: 'flex', alignItems: 'center', gap: 8, justifyContent: collapsed ? 'center' : 'flex-start',
                padding: collapsed ? 0 : '9px 12px', borderRadius: 11,
                background: c.sunken, border: `1px solid ${c.brd}`, cursor: 'pointer',
                color: c.txtM, fontSize: fz(13.5), fontFamily: 'inherit',
              }}>
                <span style={{ fontSize: fz(15) }}>🔍</span>
                {!collapsed && <>
                  <span style={{ flex: 1, textAlign: 'left' }}>Qidirish...</span>
                  <kbd style={{
                    fontSize: fz(10.5), padding: '1px 5px', borderRadius: 4, background: c.hover,
                    border: `1px solid ${c.brd}`, fontFamily: 'monospace',
                  }}>⌃K</kbd>
                </>}
              </button>
              <Tip show={collapsed && tip === 'search'} label="🔍 Qidirish" left={W + 10} />
            </div>

            {/* Navigatsiya — guruhlar bilan */}
            <nav className="shell-nav" style={{
              flex: 1, overflowY: 'auto', overflowX: 'hidden',
              padding: collapsed ? '4px 0 10px' : '4px 11px 10px',
              display: 'flex', flexDirection: 'column', gap: 2,
            }}>
              {navGroups.map((group, gi) => (
                <div key={group.title || gi} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {gi > 0 && (collapsed
                    ? <div style={{ height: 1, background: c.brd, margin: '5px 14px' }} />
                    : <div style={{
                      fontSize: fz(10.5), fontWeight: 800, color: c.txtM, letterSpacing: '.08em',
                      textTransform: 'uppercase', padding: '8px 12px 2px',
                      animation: 'shellLabelIn .2s ease both',
                    }}>{group.title}</div>)}
                  {group.items.map(it => <NavItem key={it.to} {...it} />)}
                </div>
              ))}
            </nav>

            {/* Quyi qism */}
            <div style={{
              padding: collapsed ? '9px 0' : '9px 11px', borderTop: `1px solid ${c.brd}`,
              display: 'flex', flexDirection: 'column', gap: 2,
            }}>
              {!user ? (
                <button onClick={() => setShowAuth(true)} style={{
                  display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 8,
                  justifyContent: 'center', width: '100%', padding: collapsed ? '11px 0' : '10px',
                  borderRadius: 11, border: 'none', cursor: 'pointer', marginBottom: 4,
                  background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: '#fff',
                  fontSize: fz(13), fontWeight: 700, fontFamily: 'inherit',
                  boxShadow: '0 4px 14px rgba(99,102,241,.35)',
                }}>🔑{!collapsed && <span>Kirish / Ro'yxat</span>}</button>
              ) : (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 9, marginBottom: 5,
                  padding: collapsed ? 0 : '9px 10px', borderRadius: 11,
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  background: collapsed ? 'transparent' : c.sunken,
                  border: collapsed ? 'none' : `1px solid ${c.brd}`,
                }}>
                  <div style={{
                    width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                    background: 'linear-gradient(135deg,#3b82f6,#6366f1)', color: '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: fz(13), fontWeight: 800, overflow: 'hidden',
                  }}>{user.avatar_url
                      ? <img src={user.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : (user.first_name || user.username || 'U')[0].toUpperCase()}</div>
                  {!collapsed && (
                    <div style={{ minWidth: 0, animation: 'shellLabelIn .2s ease both' }}>
                      <div style={{
                        fontSize: fz(13), fontWeight: 700, color: c.txt1,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>{[user.first_name, user.last_name].filter(Boolean).join(' ') || user.username}</div>
                      <div style={{ fontSize: fz(11), color: '#6366f1', fontWeight: 700 }}>
                        {user.role_label || (isAdmin() ? 'Admin' : 'Foydalanuvchi')}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <FootBtn id="theme" icon={isDark ? '☀️' : '🌙'}
                label={isDark ? "Yorug' rejim" : 'Tungi rejim'} onClick={toggle} />

              <div data-qor-tugma="">
                {/* Funksiya sifatida chaqiriladi: <FootBtn> har renderda qayta yaratilib, aylanish uzilardi */}
                {FootBtn({ id: 'qor', icon: '❄️', label: "Qor yog'ishi", belgi: <QorBelgi />, onClick: e => qorniSozla(e.currentTarget) })}
              </div>

              {user && (
                <FootBtn id="logout" icon="🚪" label="Akkauntdan chiqish"
                  onClick={async () => { await chiqish(); portretlarniTozala(); navigate('/') }} />
              )}

              <FootBtn id="bot" icon="✈️" label="Telegram bot" color="#229ED9" href={BOT_URL} />

              <FootBtn id="lock" icon="🔒" label="Saytni qulflash" color="#ef4444"
                onClick={clearPinSession} />
            </div>
          </div>
        </aside>

        {/* ══════════ KONTENT ══════════ */}
        <main className="shell-main" style={{
          flex: 1, minWidth: 0, overflowY: 'auto', overflowX: 'hidden', background: 'var(--bg-app)',
        }}>
          <Outlet />
        </main>

        <GlobalSearch />

        {/* ══════════ MOBIL: pastki navigatsiya ══════════ */}
        <nav className="shell-mobile-nav" style={{
          // Menyu ochiqligida qator parda ustida turadi — tugma uni yopa olsin
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: fabOpen ? 9600 : 1000,
          background: isDark ? 'rgba(15,23,42,.97)' : 'rgba(255,255,255,.97)',
          backdropFilter: 'blur(20px)',
          borderTop: `1px solid ${c.brd}`,
          paddingBottom: 'env(safe-area-inset-bottom)',
          justifyContent: 'space-around',
        }}>
          {mobile.map(({ to, label, icon, end, needsAuth }) => {
            const active = end ? location.pathname === to : location.pathname.startsWith(to)
            return (
              <NavLink key={to} to={to} end={end} style={{ textDecoration: 'none', flex: 1, minWidth: 0 }}
                onClick={e => { if (needsAuth && !user) { e.preventDefault(); setShowAuth(true) } }}>
                <div style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                  padding: '8px 2px', borderRadius: 12, margin: '4px 3px',
                  color: active ? '#fff' : c.txtM,
                  background: active ? 'linear-gradient(135deg,#3b82f6,#6366f1)' : 'transparent',
                  position: 'relative',
                }}>
                  <span style={{ fontSize: fz(19), lineHeight: 1 }}>{icon}</span>
                  <span style={{
                    fontSize: fz(11), fontWeight: 700, whiteSpace: 'nowrap',
                    overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%',
                  }}>{label.split(' ')[0]}</span>
                  {badge?.[to] > 0 && (
                    <span style={{
                      position: 'absolute', top: 2, right: '22%', minWidth: 16, height: 16,
                      borderRadius: 8, background: '#ef4444', color: '#fff', fontSize: fz(9.5),
                      fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>{badge[to] > 9 ? '9+' : badge[to]}</span>
                  )}
                </div>
              </NavLink>
            )
          })}
          <button onClick={() => setFabOpen(v => !v)} aria-label="Menyu" aria-expanded={fabOpen} style={{
            flex: 1, minWidth: 0, border: 'none', background: 'transparent', padding: 0,
            cursor: 'pointer', fontFamily: 'inherit',
          }}>
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
              padding: '8px 2px', borderRadius: 12, margin: '4px 3px', position: 'relative',
              color: fabOpen ? '#fff' : c.txt2,
              background: fabOpen ? 'linear-gradient(135deg,#ef4444,#dc2626)' : c.hover,
            }}>
              <span style={{ fontSize: fz(19), lineHeight: 1, fontWeight: 800 }}>{fabOpen ? '✕' : '☰'}</span>
              <span style={{ fontSize: fz(11), fontWeight: 700 }}>{fabOpen ? 'Yopish' : 'Menyu'}</span>
              {menyuBelgisi && !fabOpen && (
                <span style={{
                  position: 'absolute', top: 5, right: '24%', width: 9, height: 9,
                  borderRadius: '50%', background: '#ef4444',
                }} />
              )}
            </div>
          </button>
        </nav>

        {/* ══════════ MOBIL: qo'shimcha amallar ══════════ */}
        <div className="shell-menyu">
          {fabOpen && (
            <div onClick={() => setFabOpen(false)} style={{
              position: 'fixed', inset: 0, zIndex: 9400, background: 'rgba(0,0,0,.4)', backdropFilter: 'blur(2px)',
            }} />
          )}
          {fabOpen && (
            <div style={{
              position: 'fixed', bottom: 'calc(78px + env(safe-area-inset-bottom))', left: 10, right: 10, zIndex: 9500,
              background: c.side, border: `1px solid ${c.brd}`, borderRadius: 18, padding: 10,
              boxShadow: '0 20px 50px rgba(0,0,0,.35)', maxHeight: '75dvh', overflowY: 'auto',
            }}>
              <div style={{
                fontSize: fz(11), fontWeight: 800, color: c.txtM, textTransform: 'uppercase',
                letterSpacing: '.08em', padding: '4px 8px 8px',
              }}>Barcha bo'limlar</div>
              <button onClick={() => { setFabOpen(false); openSearch() }} style={{
                display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '11px 12px', marginBottom: 6,
                borderRadius: 12, border: `1px solid ${c.brd}`, background: c.sunken, color: c.txt2,
                fontSize: fz(13), fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
              }}><span style={{ fontSize: fz(16) }}>🔍</span> Qidirish...</button>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 6 }}>
                {allItems.filter(i => !mobile.some(m => m.to === i.to)).map(it => (
                  <button key={it.to} onClick={() => {
                    setFabOpen(false)
                    if (it.needsAuth && !user) setShowAuth(true); else navigate(it.to)
                  }} style={{
                    display: 'flex', alignItems: 'center', gap: 7, padding: '12px 8px', borderRadius: 12,
                    border: `1px solid ${c.brd}`, background: c.sunken, color: c.txt1, minWidth: 0,
                    fontSize: fz(12.5), fontWeight: 700, cursor: 'pointer', textAlign: 'left',
                    fontFamily: 'inherit',
                  }}>
                    <span style={{ fontSize: fz(17) }}>{it.icon}</span>
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.2 }}>{it.label}</span>
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button onClick={() => { setFabOpen(false); toggle() }} style={{
                  flex: '1 1 120px', padding: '11px', borderRadius: 12, border: `1px solid ${c.brd}`,
                  background: c.sunken, color: c.txt1, fontSize: fz(13), fontWeight: 700, cursor: 'pointer',
                  fontFamily: 'inherit',
                }}>{isDark ? "☀️ Yorug'" : '🌙 Tungi'}</button>
                <button data-qor-tugma="" onClick={e => { qorniSozla(e.currentTarget); setFabOpen(false) }} style={{
                  flex: '1 1 120px', padding: '11px', borderRadius: 12, border: `1px solid ${c.brd}`,
                  background: c.sunken, color: c.txt1, fontSize: fz(13), fontWeight: 700, cursor: 'pointer',
                  fontFamily: 'inherit',
                }}><QorBelgi /> Qor</button>
                {user
                  ? <button onClick={async () => { setFabOpen(false); await chiqish(); portretlarniTozala(); navigate('/') }} style={{
                    flex: '1 1 120px', padding: '11px', borderRadius: 12, border: 'none',
                    background: '#64748b', color: '#fff', fontSize: fz(13), fontWeight: 700,
                    cursor: 'pointer', fontFamily: 'inherit',
                  }}>🚪 Chiqish</button>
                  : <button onClick={() => { setFabOpen(false); setShowAuth(true) }} style={{
                    flex: '1 1 120px', padding: '11px', borderRadius: 12, border: 'none',
                    background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: '#fff',
                    fontSize: fz(13), fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                  }}>🔑 Kirish</button>}
                <button onClick={() => { setFabOpen(false); clearPinSession() }} style={{
                  flex: '1 1 120px', padding: '11px', borderRadius: 12, border: 'none',
                  background: '#ef4444', color: '#fff', fontSize: fz(13), fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                }}>🔒 Qulflash</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
