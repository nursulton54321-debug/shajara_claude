/**
 * Saytning yagona layouti — foydalanuvchi va admin sahifalari uchun bir xil.
 * Yon paneldagi bo'limlar foydalanuvchi roliga qarab qo'shiladi.
 */
import { useEffect, useState } from 'react'
import useAuthStore from '../store/authStore'
import AppShell from '../components/AppShell'
import { getReminderStats } from '../api/reminders'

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

  // Saqlangan eski user obyektida yangi maydonlar (rol) bo'lmasligi mumkin
  useEffect(() => { refreshUser() }, [refreshUser])

  useEffect(() => {
    if (!user) { setBirthdays(0); return }
    getReminderStats().then(r => setBirthdays(r.data?.next_30_days || 0)).catch(() => {})
  }, [user?.id])

  const groups = [{ title: 'Shajara', items: MAIN }]
  if (user) groups.push({ title: 'Shaxsiy', items: PERSONAL })
  if (isEditor()) groups.push({ title: 'Boshqaruv', items: MANAGE })
  if (isAdmin()) groups.push({ title: 'Administrator', items: ADMIN })

  return (
    <AppShell
      navGroups={groups}
      mobileItems={MOBILE}
      badge={{ '/notifications': birthdays }}
    />
  )
}
