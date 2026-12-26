/** Bosh admin boshqa odamning kabinetini ochadi va to'ldiradi */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { kabinetAmallari } from '../../api/users'
import useAuthStore from '../../store/authStore'
import { Profil } from '../user/MyProfilePage'

export default function AdminKabinet() {
  const { id } = useParams()
  const me = useAuthStore(s => s.user)
  const amal = useMemo(() => kabinetAmallari(id), [id])
  const [user, setUser] = useState(null)
  const [xato, setXato] = useState('')

  const refreshUser = useCallback(async () => {
    try { setUser((await amal.yukla()).data) } catch { /* eski ma'lumot qoladi */ }
  }, [amal])

  useEffect(() => {
    setUser(null); setXato('')
    amal.yukla().then(r => setUser(r.data)).catch(e => setXato(
      e?.response?.status === 403 ? 'Kabinetni faqat bosh admin ochadi.'
        : e?.response?.status === 404 ? 'Hisob topilmadi.' : "Yuklab bo'lmadi. Sahifani yangilang."))
  }, [amal])

  if (String(me?.id) === id) return <Navigate to="/my-profile" replace />
  return (
    <>
      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '16px 24px 0', boxSizing: 'border-box' }}>
        <Link to="/admin/users" style={{ color: '#6366f1', fontWeight: 700, textDecoration: 'none', fontSize: 'calc(13px * var(--fs, 1))' }}>
          ← Foydalanuvchilar
        </Link>
        {!user && (
          <p role={xato ? 'alert' : 'status'} style={{ color: 'var(--text-secondary)', fontSize: 'calc(14px * var(--fs, 1))' }}>
            {xato || 'Yuklanmoqda…'}
          </p>
        )}
      </div>
      {user && <Profil key={user.id} user={user} setUser={setUser} refreshUser={refreshUser} amal={amal} admin />}
    </>
  )
}
