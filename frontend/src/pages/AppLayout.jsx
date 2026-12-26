/**
 * Saytning yagona layouti — foydalanuvchi va admin sahifalari uchun bir xil.
 * Yon paneldagi bo'limlar foydalanuvchi roliga qarab qo'shiladi.
 */
import { useEffect, useState } from 'react'
import useAuthStore from '../store/authStore'
import AppShell from '../components/AppShell'
import { getReminderStats } from '../api/reminders'
import { yangiAzolar } from '../api/users'
import toast from 'react-hot-toast'

// Tartib mantiqiy: umumiy ko'rinish → shajara → ro'yxat → tahlil
const MAIN = [
  { to: '/dashboard',    label: 'Bosh sahifa', icon: '🏠' },
  { to: '/',             label: 'Shajara daraxti', icon: '🌳', end: true },
  { to: '/persons',      label: 'Shaxslar',    icon: '👥', needsAuth: true, end: true },
  { to: '/relationship', label: 'Munosabat',   icon: '🔗' },
  { to: '/statistics',   label: 'Statistika',  icon: '📊', needsAuth: true },
]

const PERSONAL = [
  { to: '/my-profile',    label: 'Mening profilim',  icon: '👤', needsAuth: true },
  { to: '/notifications', label: 'Bildirishnomalar', icon: '🔔', needsAuth: true },
]

// Qo'shish → bog'lash → kuzatish
const MANAGE = [
  { to: '/persons/add',     label: "Yangi shaxs",      icon: '➕' },
  { to: '/admin/link',      label: "Ota-ona bog'lash", icon: '🧬' },
  { to: '/admin/reminders', label: 'Eslatmalar',       icon: '⏰' },
]

// Avval kim kirishi, keyin sayt sozlamalari, oxirida nima bo'lgani
const ADMIN = [
  { to: '/admin/users',    label: 'Foydalanuvchilar', icon: '🧑‍💼' },
  { to: '/admin/settings', label: 'Sozlamalar',       icon: '⚙️' },
  { to: '/admin/audit',    label: 'Audit jurnali',    icon: '🕵️' },
]

// Telefonning pastki qatori — beshinchi o'rin "Menyu" tugmasiniki
const MOBILE = MAIN.filter(i => i.to !== '/relationship')

export default function AppLayout() {
  const { user, isAdmin, isEditor, refreshUser } = useAuthStore()
  const [birthdays, setBirthdays] = useState(0)
  const [azolar, setAzolar] = useState(0)
  const admin = isAdmin()

  // Saqlangan eski user obyektida yangi maydonlar (rol) bo'lmasligi mumkin
  useEffect(() => { refreshUser() }, [refreshUser])

  useEffect(() => {
    if (!user) { setBirthdays(0); return }
    getReminderStats().then(r => setBirthdays(r.data?.next_30_days || 0)).catch(() => {})
  }, [user?.id])

  // Yangi ro'yxatdan o'tganlar soni — admin menyusidagi belgi
  useEffect(() => {
    if (!admin) { setAzolar(0); return }
    const yukla = () => yangiAzolar().then(r => setAzolar(r.data?.soni || 0)).catch(() => {})
    yukla()
    window.addEventListener('azolar-yangilandi', yukla)
    return () => window.removeEventListener('azolar-yangilandi', yukla)
  }, [admin, user?.id])

  // Push kelganda sayt ochiq bo'lsa, xabar sahifaning o'zida ham chiqadi
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    const qabul = (e) => {
      if (e.data?.type !== 'push') return
      toast(`${e.data.title}\n${e.data.body}`, { duration: 8000 })
      if (e.data.url === '/admin/users') window.dispatchEvent(new Event('azolar-yangilandi'))
    }
    sw.addEventListener('message', qabul)
    return () => sw.removeEventListener('message', qabul)
  }, [])

  const groups = [{ title: 'Shajara', items: MAIN }]
  if (user) groups.push({ title: 'Shaxsiy', items: PERSONAL })
  if (isEditor()) groups.push({ title: 'Boshqaruv', items: MANAGE })
  if (admin) groups.push({ title: 'Administrator', items: ADMIN })

  return (
    <AppShell
      navGroups={groups}
      mobileItems={MOBILE}
      badge={{ '/notifications': birthdays, '/admin/users': azolar }}
    />
  )
}
