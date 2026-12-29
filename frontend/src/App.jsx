import { Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import axios from 'axios'
import api from './api/axios'
import useAuthStore from './store/authStore'
import PinGate, { isPublicPath } from './components/PinGate'

import { lazy, Suspense } from 'react'

import AppLayout from './pages/AppLayout'
import InstallPrompt from './components/InstallPrompt'
import ThemeToggleFloat from './components/ThemeToggleFloat'
import AiChatWidget from './components/AiChatWidget'
import YangiYil from './bayram/YangiYil'
import Qor from './components/Qor'
import QorSozlama, { QorTugma } from './components/QorSozlama'
import Onboarding from './components/Onboarding'
import RouteFallback from './components/RouteFallback'

/* Sahifalar talab bo'lganda yuklanadi — birinchi ochilish tezlashadi */
const LoginPage         = lazy(() => import('./pages/LoginPage'))
const TreePage          = lazy(() => import('./pages/user/TreePage'))
const DashboardPage     = lazy(() => import('./pages/user/DashboardPage'))
const PersonsListPage   = lazy(() => import('./pages/user/PersonsListPage'))
const PersonFormPage    = lazy(() => import('./pages/user/PersonFormPage'))
const PersonProfilePage = lazy(() => import('./pages/user/PersonProfilePage'))
const RelationshipPage  = lazy(() => import('./pages/user/RelationshipPage'))
const StatisticsPage    = lazy(() => import('./pages/user/StatisticsPage'))
const MyProfilePage     = lazy(() => import('./pages/user/MyProfilePage'))
const NotificationsPage = lazy(() => import('./pages/user/NotificationsPage'))
const PublicPersonPage  = lazy(() => import('./pages/PublicPersonPage'))
const PublicTreePage    = lazy(() => import('./pages/PublicTreePage'))

const AdminKabinet   = lazy(() => import('./pages/admin/AdminKabinet'))
const AdminUsers     = lazy(() => import('./pages/admin/AdminUsers'))
const AdminSettings  = lazy(() => import('./pages/admin/AdminSettings'))
const AdminReminders = lazy(() => import('./pages/admin/AdminReminders'))
const AdminLink      = lazy(() => import('./pages/admin/AdminLink'))
const AdminAuditLog  = lazy(() => import('./pages/admin/AdminAuditLog'))

/** /admin/persons/:id(/edit) → /persons/:id(/edit) */
function RedirectPerson({ edit = false }) {
  const { id } = useParams()
  return <Navigate to={`/persons/${id}${edit ? '/edit' : ''}`} replace />
}

function PrivateRoute({ children, adminOnly = false, editorOnly = false }) {
  const { user, isAdmin, isEditor } = useAuthStore()
  if (!user) return <Navigate to="/login" replace />
  if (adminOnly && !isAdmin()) return <Navigate to="/dashboard" replace />
  if (editorOnly && !isEditor()) return <Navigate to="/dashboard" replace />
  return children
}

function GuestWelcomeModal() {
  const [visible, setVisible] = useState(true)
  const [countdown, setCountdown] = useState(5)
  useEffect(() => {
    if (!visible) return
    const t = setInterval(() => setCountdown(c => { if (c <= 1) { clearInterval(t); setVisible(false); return 0 } return c - 1 }), 1000)
    return () => clearInterval(t)
  }, [visible])
  if (!visible) return null
  return (
    <div onClick={() => setVisible(false)} style={{
      position:'fixed', inset:0, zIndex:99999,
      display:'flex', alignItems:'center', justifyContent:'center',
      background:'rgba(0,0,0,0.55)', backdropFilter:'blur(4px)',
      padding:'16px',
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background:'rgba(255,255,255,0.08)',
        backdropFilter:'blur(20px)', WebkitBackdropFilter:'blur(20px)',
        border:'1px solid rgba(255,255,255,0.15)',
        borderRadius:20, padding:'32px 28px', maxWidth:420, width:'100%',
        boxShadow:'0 25px 60px rgba(0,0,0,0.3)',
        textAlign:'center', color:'white', position:'relative',
      }}>
        <div style={{ fontSize:'calc(48px * var(--fs, 1))', marginBottom:12 }}>🌳</div>
        <h2 style={{ fontSize:'calc(20px * var(--fs, 1))', fontWeight:900, marginBottom:8, lineHeight:1.3,
          background:'linear-gradient(135deg,#a5b4fc,#c4b5fd)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>
          Shajara daraxtiga xush kelibsiz!
        </h2>
        <p style={{ fontSize:'calc(14px * var(--fs, 1))', color:'#c7d2fe', lineHeight:1.6, marginBottom:20 }}>
          Saytdan <strong style={{ color:'#a5b4fc' }}>to'liq foydalanish</strong> uchun
          login/parol orqali kiring.
          <br /><br />
          <span style={{ color:'#94a3b8' }}>
            Mehmon rejimida saytdagi ayrim ma'lumotlar bilan tanishishingiz mumkin.
          </span>
        </p>
        <div style={{ display:'flex', gap:10, justifyContent:'center', flexWrap:'wrap' }}>
          <a href="/login" style={{
            display:'inline-block', padding:'11px 24px', borderRadius:12,
            background:'linear-gradient(135deg,#6366f1,#4f46e5)',
            color:'white', fontWeight:800, fontSize:'calc(14px * var(--fs, 1))', textDecoration:'none',
            boxShadow:'0 4px 16px rgba(99,102,241,0.5)',
          }}>🔑 Kirish</a>
          <button onClick={() => setVisible(false)} style={{
            padding:'11px 20px', borderRadius:12, border:'1.5px solid rgba(148,163,184,0.3)',
            background:'rgba(255,255,255,0.07)', color:'#94a3b8',
            fontWeight:700, fontSize:'calc(13px * var(--fs, 1))', cursor:'pointer',
          }}>Mehmon sifatida ko'rish</button>
        </div>
        <div style={{ marginTop:16, fontSize:'calc(12px * var(--fs, 1))', color:'#64748b' }}>
          Bu oyna <strong style={{ color:'#818cf8' }}>{countdown}</strong> soniyadan keyin yopiladi
        </div>
        <div style={{ position:'absolute', bottom:0, left:0, height:3, borderRadius:'0 0 20px 20px',
          background:'linear-gradient(90deg,#6366f1,#a78bfa)',
          width:`${(countdown/5)*100}%`, transition:'width 1s linear' }} />
      </div>
    </div>
  )
}

export default function App() {
  const { user, logout } = useAuthStore()
  const { pathname } = useLocation()
  const publicPage = isPublicPath(pathname)
  const [showOnboarding, setShowOnboarding] = useState(
    () => user && !localStorage.getItem('onboarding_done')
  )
  const [showGuestModal, setShowGuestModal] = useState(() => !user)

  // Sahifa yangilanganda: user bor lekin token yo'q → refresh qilib tokenni tiklash
  useEffect(() => {
    const refresh = sessionStorage.getItem('refresh')
    if (user && refresh && !api.defaults.headers.Authorization) {
      api.post('/auth/refresh/', { refresh })
        .then(res => {
          api.defaults.headers.Authorization = `Bearer ${res.data.access}`
        })
        .catch(() => {
          logout()
          sessionStorage.removeItem('refresh')
        })
    }
  }, [])

  return (
    <>
    <YangiYil />
    <Qor />
    <QorSozlama />
    <PinGate>
    {!publicPage && <>
      {showOnboarding && <Onboarding onDone={() => setShowOnboarding(false)} />}
      {showGuestModal && <GuestWelcomeModal />}
      <InstallPrompt />
      <AiChatWidget />
    </>}
    <ThemeToggleFloat />
    {(publicPage || pathname === '/login') && <QorTugma />}
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/login"    element={<LoginPage />} />

      {/* Eski root redirect */}
      <Route path="/home" element={<Navigate to="/" replace />} />

      {/* 4.3 — Public shaxs profili (auth talab qilinmaydi) */}
      <Route path="/p/:slug" element={<PublicPersonPage />} />
      {/* 12 — Public shajara (token orqali, login talab qilinmaydi) */}
      <Route path="/s/:token" element={<PublicTreePage />} />

      {/* Barcha sahifalar yagona layout ichida — ko'rinish hamma joyda bir xil */}
      <Route path="/" element={<AppLayout />}>
        <Route index element={<TreePage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="tree" element={<TreePage />} />
        <Route path="persons" element={<PrivateRoute><PersonsListPage /></PrivateRoute>} />
        <Route path="persons/add" element={<PrivateRoute editorOnly><PersonFormPage /></PrivateRoute>} />
        <Route path="persons/:id" element={<PrivateRoute><PersonProfilePage /></PrivateRoute>} />
        <Route path="persons/:id/edit" element={<PrivateRoute editorOnly><PersonFormPage /></PrivateRoute>} />
        <Route path="statistics" element={<PrivateRoute><StatisticsPage /></PrivateRoute>} />
        <Route path="relationship" element={<RelationshipPage />} />
        <Route path="my-profile" element={<PrivateRoute><MyProfilePage /></PrivateRoute>} />
        <Route path="notifications" element={<PrivateRoute><NotificationsPage /></PrivateRoute>} />
      </Route>

      <Route path="/admin" element={<PrivateRoute><AppLayout /></PrivateRoute>}>
        {/* Ilgari alohida admin dashboard bor edi — endi yagona bosh sahifa */}
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="stats" element={<Navigate to="/statistics" replace />} />
        {/* Shaxslar sahifasi yagona — eski /admin/persons havolalari o'shanga olib boradi */}
        <Route path="persons" element={<Navigate to="/persons" replace />} />
        <Route path="persons/add" element={<Navigate to="/persons/add" replace />} />
        <Route path="persons/:id" element={<RedirectPerson />} />
        <Route path="persons/:id/edit" element={<RedirectPerson edit />} />
        <Route path="link"      element={<PrivateRoute editorOnly><AdminLink /></PrivateRoute>} />
        <Route path="reminders" element={<PrivateRoute editorOnly><AdminReminders /></PrivateRoute>} />
        <Route path="users"     element={<PrivateRoute adminOnly><AdminUsers /></PrivateRoute>} />
        <Route path="users/:id" element={<PrivateRoute adminOnly><AdminKabinet /></PrivateRoute>} />
        <Route path="settings"  element={<PrivateRoute adminOnly><AdminSettings /></PrivateRoute>} />
        <Route path="audit"     element={<PrivateRoute adminOnly><AdminAuditLog /></PrivateRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    </Suspense>
    </PinGate>
    </>
  )
}
