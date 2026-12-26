import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../api/axios'
import toast from 'react-hot-toast'
import { fmtDate } from '../../utils/date'
import useThemeStore from '../../store/themeStore'
import useAuthStore from '../../store/authStore'
import { getRoles, listUsers, updateUserRole, deleteUser, updateUser, azolarKorildi, shaxsSorovi } from '../../api/users'
import { useBreakpoints } from '../../hooks/useMediaQuery'
import { useModalA11y } from '../../hooks/useModalA11y'

/* Rol ko'rinishi — butun sahifada bir xil */
const ROLE_STYLE = {
  admin:     { icon: '🛡️', grad: 'linear-gradient(135deg,#f59e0b,#d97706)', hue: '#f59e0b' },
  moderator: { icon: '✍️', grad: 'linear-gradient(135deg,#0ea5e9,#0284c7)', hue: '#0ea5e9' },
  user:      { icon: '👤', grad: 'linear-gradient(135deg,#6366f1,#8b5cf6)', hue: '#6366f1' },
}
const roleStyle = r => ROLE_STYLE[r] || ROLE_STYLE.user

/** Serverdan kelgan xato matnini o'qiladigan holga keltiradi. */
function errText(err, fallback = 'Xatolik yuz berdi') {
  const d = err?.response?.data
  if (!d) return fallback
  if (typeof d === 'string') return d
  if (d.detail) return d.detail
  if (d.role) return Array.isArray(d.role) ? d.role[0] : String(d.role)
  const first = Object.values(d)[0]
  return Array.isArray(first) ? first[0] : (first ? String(first) : fallback)
}

/* ── Yangi foydalanuvchi qo'shish modal ── */
function AddUserModal({ onClose, onAdded, isDark, roles }) {
  const [form, setForm] = useState({
    first_name: '', last_name: '', username: '', password: '', role: 'user'
  })
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const bg   = isDark ? '#0f172a' : '#ffffff'
  const bg2  = isDark ? '#1e293b' : '#f8fafc'
  const brd  = isDark ? '#334155' : '#e2e8f0'
  const txt  = isDark ? '#f1f5f9' : '#1e293b'
  const muted= isDark ? '#94a3b8' : '#64748b'

  async function submit(e) {
    e.preventDefault()
    if (!form.username || !form.password) { setError("Username va parol majburiy"); return }
    setLoading(true); setError('')
    try {
      const res = await api.post('/auth/register/', form)
      // Register rolni o'rnatmaydi — alohida patch qilamiz
      if (form.role !== 'user' && res.data?.user?.id) {
        await updateUserRole(res.data.user.id, form.role)
      }
      toast.success(`✅ ${form.username} qo'shildi`)
      onAdded()
      onClose()
    } catch (err) {
      setError(errText(err))
    } finally { setLoading(false) }
  }

  const inp = {
    width:'100%', padding:'10px 13px', borderRadius:11,
    border:`1.5px solid ${brd}`, background:bg2, color:txt,
    fontSize:'calc(13px * var(--fs, 1))', fontWeight:500, outline:'none', boxSizing:'border-box',
  }

  // Escape bilan yopiladi, Tab oyna ichida qoladi (hooks/useModalA11y.js)
  const oynaAtr = useModalA11y(true, onClose, 'Yangi foydalanuvchi')

  return (
    <div onClick={e => e.target===e.currentTarget && onClose()} style={{
      position:'fixed', inset:0, zIndex:99999,
      background:'rgba(0,0,0,0.55)', backdropFilter:'blur(8px)',
      display:'flex', alignItems:'center', justifyContent:'center', padding:16,
      overflowY:'auto',
    }}>
      <div {...oynaAtr} style={{
        width:'100%', maxWidth:440, background:bg, borderRadius:22,
        border:`1.5px solid ${brd}`, padding:'28px 28px 24px',
        boxShadow: isDark
          ? '0 32px 80px rgba(0,0,0,0.65)'
          : '0 32px 80px rgba(0,0,0,0.14)',
        animation:'confirmSlideUp 0.25s cubic-bezier(0.34,1.4,0.64,1)',
      }}>
        {/* Header */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{
              width:40, height:40, borderRadius:12,
              background:'linear-gradient(135deg,#6366f1,#8b5cf6)',
              display:'flex', alignItems:'center', justifyContent:'center', fontSize:'calc(20px * var(--fs, 1))',
              boxShadow:'0 4px 16px rgba(99,102,241,0.4)',
            }}>👤</div>
            <div>
              <div style={{ fontSize:'calc(17px * var(--fs, 1))', fontWeight:900, color:txt }}>Yangi foydalanuvchi</div>
              <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', color:muted }}>Admin tomonidan qo'shiladi</div>
            </div>
          </div>
          <button aria-label="Oynani yopish" onClick={onClose} style={{
            width:30, height:30, borderRadius:8, border:'none', cursor:'pointer',
            background: isDark?'#334155':'#f1f5f9', color:muted, fontSize:'calc(16px * var(--fs, 1))',
          }}>×</button>
        </div>

        <form onSubmit={submit} style={{ display:'flex', flexDirection:'column', gap:11 }}>
          <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
            <input placeholder="Ism" value={form.first_name}
              onChange={e => set('first_name', e.target.value)} style={{ ...inp, flex:'1 1 120px' }} />
            <input placeholder="Familiya" value={form.last_name}
              onChange={e => set('last_name', e.target.value)} style={{ ...inp, flex:'1 1 120px' }} />
          </div>
          <input placeholder="Username *" value={form.username} required
            onChange={e => set('username', e.target.value)} style={inp} />
          <input placeholder="Parol *" type="password" value={form.password} required
            onChange={e => set('password', e.target.value)}
            autoComplete="new-password" style={inp} />

          {/* Rol tanlash */}
          <div style={{ display:'flex', flexDirection:'column', gap:7 }}>
            {roles.map(r => {
              const st = roleStyle(r.value)
              const on = form.role === r.value
              return (
                <button key={r.value} type="button" onClick={() => set('role', r.value)}
                  style={{
                    textAlign:'left', padding:'10px 13px', borderRadius:12, cursor:'pointer',
                    border:`1.5px solid ${on ? st.hue : brd}`,
                    background: on ? `${st.hue}1f` : bg2,
                    color: txt, transition:'all 0.16s',
                  }}>
                  <div style={{ fontSize:'calc(13px * var(--fs, 1))', fontWeight:800 }}>
                    {st.icon} {r.label}
                  </div>
                  {r.description && (
                    <div style={{ fontSize:'calc(11px * var(--fs, 1))', color:muted, marginTop:2 }}>
                      {r.description}
                    </div>
                  )}
                </button>
              )
            })}
          </div>

          {error && (
            <div style={{
              padding:'9px 13px', borderRadius:10, fontSize:'calc(12.5px * var(--fs, 1))', fontWeight:600,
              background: isDark?'#450a0a':'#fef2f2',
              border:`1px solid ${isDark?'#7f1d1d':'#fecaca'}`,
              color: isDark?'#f87171':'#dc2626',
            }}>{error}</div>
          )}

          <div style={{ display:'flex', gap:8, marginTop:4 }}>
            <button type="button" onClick={onClose} style={{
              flex:1, padding:'11px', borderRadius:12, cursor:'pointer',
              border:`1.5px solid ${brd}`, background:'transparent', color:muted,
              fontSize:'calc(13px * var(--fs, 1))', fontWeight:700,
            }}>Bekor qilish</button>
            <button type="submit" disabled={loading} style={{
              flex:2, padding:'11px', borderRadius:12, border:'none',
              cursor: loading?'wait':'pointer',
              background: loading
                ? (isDark?'#334155':'#e2e8f0')
                : 'linear-gradient(135deg,#6366f1,#8b5cf6)',
              color: loading ? muted : 'white',
              fontSize:'calc(13px * var(--fs, 1))', fontWeight:800,
              boxShadow: loading ? 'none' : '0 4px 16px rgba(99,102,241,0.4)',
              transition:'all 0.18s',
            }}>
              {loading ? '⏳ Saqlanmoqda...' : "✓ Qo'shish"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* ── Hisobni tahrirlash: login, parol, ism ── */
function EditUserModal({ user, onClose, onSaved, isDark }) {
  const [form, setForm] = useState({
    first_name: user.first_name || '', last_name: user.last_name || '',
    username: user.username || '', password: '',
  })
  const [showPw, setShowPw]   = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const bg   = isDark ? '#0f172a' : '#ffffff'
  const bg2  = isDark ? '#1e293b' : '#f8fafc'
  const brd  = isDark ? '#334155' : '#e2e8f0'
  const txt  = isDark ? '#f1f5f9' : '#1e293b'
  const muted= isDark ? '#94a3b8' : '#64748b'

  async function submit(e) {
    e.preventDefault()
    if (!form.username.trim()) { setError("Login bo'sh bo'lishi mumkin emas"); return }
    if (form.password && form.password.length < 8) {
      setError("Parol kamida 8 ta belgidan iborat bo'lsin"); return
    }
    setLoading(true); setError('')
    try {
      // Faqat o'zgargan maydonlarni yuboramiz
      const payload = {}
      if (form.username.trim() !== user.username) payload.username = form.username.trim()
      if (form.first_name !== (user.first_name || '')) payload.first_name = form.first_name
      if (form.last_name !== (user.last_name || '')) payload.last_name = form.last_name
      if (form.password) payload.password = form.password

      if (!Object.keys(payload).length) { onClose(); return }
      await updateUser(user.id, payload)
      toast.success(form.password
        ? `✅ ${form.username} — ma'lumotlar va parol yangilandi`
        : `✅ ${form.username} yangilandi`)
      onSaved()
      onClose()
    } catch (err) {
      setError(errText(err, "Saqlab bo'lmadi"))
    } finally { setLoading(false) }
  }

  const inp = {
    width:'100%', padding:'10px 13px', borderRadius:11,
    border:`1.5px solid ${brd}`, background:bg2, color:txt,
    fontSize:'calc(13px * var(--fs, 1))', fontWeight:500, outline:'none', boxSizing:'border-box',
  }
  const lab = { fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700, color:muted, marginBottom:5 }

  // Escape bilan yopiladi, Tab oyna ichida qoladi (hooks/useModalA11y.js)
  const oynaAtr = useModalA11y(true, onClose, 'Foydalanuvchini tahrirlash')

  return (
    <div onClick={e => e.target===e.currentTarget && onClose()} style={{
      position:'fixed', inset:0, zIndex:99999,
      background:'rgba(0,0,0,0.55)', backdropFilter:'blur(8px)',
      display:'flex', alignItems:'center', justifyContent:'center', padding:16, overflowY:'auto',
    }}>
      <div {...oynaAtr} style={{
        width:'100%', maxWidth:440, background:bg, borderRadius:22,
        border:`1.5px solid ${brd}`, padding:'28px 28px 24px',
      }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <div style={{
              width:42, height:42, borderRadius:13, display:'flex', alignItems:'center',
              justifyContent:'center', fontSize:'calc(20px * var(--fs, 1))',
              background:'linear-gradient(135deg,#6366f1,#8b5cf6)',
              boxShadow:'0 4px 16px rgba(99,102,241,0.4)',
            }}>🔑</div>
            <div>
              <div style={{ fontSize:'calc(17px * var(--fs, 1))', fontWeight:900, color:txt }}>
                Hisobni tahrirlash
              </div>
              <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', color:muted }}>
                Login: {user.username}
              </div>
            </div>
          </div>
          <button aria-label="Oynani yopish" onClick={onClose} style={{
            width:30, height:30, borderRadius:8, border:'none', cursor:'pointer',
            background: isDark?'#334155':'#f1f5f9', color:muted, fontSize:'calc(16px * var(--fs, 1))',
          }}>×</button>
        </div>

        <form onSubmit={submit} style={{ display:'flex', flexDirection:'column', gap:13 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:11 }}>
            <div>
              <div style={lab}>ISM</div>
              <input style={inp} value={form.first_name} placeholder="Ism"
                onChange={e => set('first_name', e.target.value)} />
            </div>
            <div>
              <div style={lab}>FAMILIYA</div>
              <input style={inp} value={form.last_name} placeholder="Familiya"
                onChange={e => set('last_name', e.target.value)} />
            </div>
          </div>

          <div>
            <div style={lab}>LOGIN *</div>
            <input style={inp} value={form.username} autoComplete="off"
              onChange={e => set('username', e.target.value)} />
          </div>

          <div>
            <div style={lab}>YANGI PAROL</div>
            <div style={{ position:'relative' }}>
              <input style={{ ...inp, paddingRight:42 }} value={form.password}
                type={showPw ? 'text' : 'password'} autoComplete="new-password"
                placeholder="O'zgartirmaslik uchun bo'sh qoldiring"
                onChange={e => set('password', e.target.value)} />
              <button type="button" onClick={() => setShowPw(v => !v)} style={{
                position:'absolute', right:8, top:'50%', transform:'translateY(-50%)',
                background:'none', border:'none', cursor:'pointer',
                fontSize:'calc(15px * var(--fs, 1))',
              }}>{showPw ? '🙈' : '👁️'}</button>
            </div>
            <div style={{ fontSize:'calc(10.5px * var(--fs, 1))', color:muted, marginTop:5 }}>
              Kamida 8 ta belgi. Eski parol so'ralmaydi — admin to'g'ridan-to'g'ri yangilaydi.
            </div>
          </div>

          {error && (
            <div style={{
              padding:'9px 12px', borderRadius:10, fontSize:'calc(12px * var(--fs, 1))',
              background: isDark?'rgba(239,68,68,0.12)':'#fef2f2', color:'#ef4444', fontWeight:600,
            }}>{error}</div>
          )}

          <div style={{ display:'flex', gap:9, marginTop:4 }}>
            <button type="button" onClick={onClose} style={{
              flex:1, padding:'11px', borderRadius:12, border:`1.5px solid ${brd}`,
              background:'transparent', color:muted, fontWeight:700, cursor:'pointer',
              fontSize:'calc(13px * var(--fs, 1))',
            }}>Bekor qilish</button>
            <button type="submit" disabled={loading} style={{
              flex:1.5, padding:'11px', borderRadius:12, border:'none',
              background:'linear-gradient(135deg,#6366f1,#8b5cf6)', color:'white',
              fontWeight:800, cursor: loading?'wait':'pointer',
              fontSize:'calc(13px * var(--fs, 1))',
            }}>{loading ? '⏳ Saqlanmoqda...' : '✓ Saqlash'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* ══════════════════════════════════════════════════════════ */
export default function AdminUsers() {
  const [users, setUsers]     = useState([])
  const [roles, setRoles]     = useState([
    { value:'admin', label:'Admin', description:'' },
    { value:'moderator', label:'Moderator', description:'' },
    { value:'user', label:'Foydalanuvchi', description:'' },
  ])
  const [showAdd, setShowAdd] = useState(false)
  const [editing, setEditing] = useState(null)   // tahrirlanayotgan hisob
  const [saving, setSaving]   = useState(null)   // o'zgarayotgan foydalanuvchi id
  const [q, setQ]             = useState('')
  const { isDark } = useThemeStore()
  const { user: me } = useAuthStore()
  const { isMobile } = useBreakpoints()

  const load = () => listUsers().then(r => setUsers(r.data)).catch(err => toast.error(errText(err)))

  // Ro'yxat ko'rilgach menyudagi belgi o'chadi; "Yangi" yozuvi esa shu
  // ochilishda ko'rinib turadi — ro'yxat belgidan oldin yuklangan.
  useEffect(() => {
    load().then(azolarKorildi)
      .then(() => window.dispatchEvent(new Event('azolar-yangilandi'))).catch(() => {})
    getRoles().then(r => { if (Array.isArray(r.data) && r.data.length) setRoles(r.data) }).catch(() => {})
  }, [])

  /** Rolni o'zgartirish mumkinmi — serverdagi himoyalar bilan bir xil mantiq. */
  const roleLocked = (u) => {
    if (u.id === me?.id) return "O'z rolingizni o'zgartira olmaysiz"
    if (u.is_superuser && !me?.is_superuser) return 'Bosh adminni faqat bosh admin o\'zgartiradi'
    return null
  }

  const changeRole = async (u, role) => {
    if (role === u.role) return
    const lbl = roles.find(r => r.value === role)?.label || role
    const ok = await toast.confirm({
      title: 'Rolni o\'zgartirish',
      message: `"${u.username}" uchun yangi rol: ${lbl}.`,
      confirmLabel: 'Ha, o\'zgartirish',
    })
    if (!ok) return
    setSaving(u.id)
    try {
      await updateUserRole(u.id, role)
      toast.success(`Rol o'zgartirildi: ${lbl}`)
      load()
    } catch (err) {
      toast.error(errText(err, "Rolni o'zgartirib bo'lmadi"))
    } finally { setSaving(null) }
  }

  /** O'chirish mumkinmi — bosh adminni faqat boshqa bosh admin o'chiradi. */
  const deleteLocked = (u) => {
    if (u.id === me?.id) return "O'z hisobingizni o'chira olmaysiz"
    if (u.is_superuser && !me?.is_superuser) return "Bosh adminni faqat bosh admin o'chiradi"
    return null
  }

  const handleDelete = async (u) => {
    const locked = deleteLocked(u)
    if (locked) { toast.error(locked); return }
    const ok = await toast.confirm({
      title: 'Hisobni o\'chirish',
      message: `${u.is_superuser ? 'DIQQAT: bu bosh admin hisobi. ' : ''}"${u.username}" hisobi butunlay o\'chiriladi. Bu amalni qaytarib bo\'lmaydi.`,
      confirmLabel: 'Ha, o\'chirish', danger: true,
    })
    if (!ok) return
    try {
      await deleteUser(u.id)
      toast.success("O'chirildi")
      load()
    } catch (err) {
      toast.error(errText(err, "O'chirib bo'lmadi"))
    }
  }

  const sorovJavobi = async (u, tasdiq) => {
    setSaving(u.id)
    try {
      await shaxsSorovi(u.id, tasdiq)
      toast.success(tasdiq ? `${u.sorov_shaxs_name} — ${u.username} hisobiga bog'landi` : "So'rov rad etildi")
      window.dispatchEvent(new Event('azolar-yangilandi'))
      load()
    } catch (err) {
      toast.error(errText(err, "Saqlab bo'lmadi"))
    } finally { setSaving(null) }
  }

  const bg      = isDark ? '#1e293b' : '#ffffff'
  const bgSubtle= isDark ? '#0f172a' : '#f8fafc'
  const border  = isDark ? '#334155' : '#f1f5f9'
  const text1   = isDark ? '#f1f5f9' : '#1e293b'
  const text2   = isDark ? '#94a3b8' : '#64748b'
  const text3   = isDark ? '#64748b' : '#94a3b8'
  const hov     = isDark ? '#334155' : '#f8fafc'

  const needle = q.trim().toLowerCase()
  const shown = needle
    ? users.filter(u => `${u.username} ${u.first_name||''} ${u.last_name||''} ${u.email||''}`
        .toLowerCase().includes(needle))
    : users

  /* Rol tanlash select — jadval va kartada bir xil */
  const RoleSelect = ({ u }) => {
    const locked = roleLocked(u)
    const st = roleStyle(u.role)
    return (
      <div style={{ display:'flex', flexDirection:'column', gap:3, minWidth:150 }}>
        <select
          value={u.role || 'user'}
          disabled={!!locked || saving === u.id}
          title={locked || 'Rolni tanlang'}
          onChange={e => changeRole(u, e.target.value)}
          style={{
            width:'100%', padding:'7px 10px', borderRadius:10, cursor: locked ? 'not-allowed' : 'pointer',
            border:`1.5px solid ${locked ? border : st.hue + '66'}`,
            background: locked ? bgSubtle : `${st.hue}14`,
            color: locked ? text3 : text1, fontWeight:700,
            fontSize:'calc(12.5px * var(--fs, 1))', outline:'none',
            opacity: saving === u.id ? 0.6 : 1,
          }}>
          {roles.map(r => (
            <option key={r.value} value={r.value}>{roleStyle(r.value).icon} {r.label}</option>
          ))}
        </select>
        {locked && (
          <span style={{ fontSize:'calc(10.5px * var(--fs, 1))', color:text3 }}>🔒 {locked}</span>
        )}
      </div>
    )
  }

  const Avatar = ({ u, size = 34 }) => (
    <div style={{
      width:size, height:size, borderRadius:'50%', flexShrink:0,
      background: roleStyle(u.role).grad,
      display:'flex', alignItems:'center', justifyContent:'center',
      color:'white', fontSize:`calc(${size*0.38}px * var(--fs, 1))`, fontWeight:800,
    }}>
      {u.avatar_url
        ? <img src={u.avatar_url} alt="" style={{ width:'100%', height:'100%', borderRadius:'50%', objectFit:'cover' }} />
        : (u.first_name?.[0] || u.username?.[0]?.toUpperCase() || '?')}
    </div>
  )

  const YangiBelgi = ({ u }) => u.yangi ? (
    <span style={{ marginLeft:6, padding:'1px 7px', borderRadius:8, background:'#10b981', color:'white',
      fontSize:'calc(10.5px * var(--fs, 1))', fontWeight:800 }}>Yangi</span>
  ) : null

  const Aloqa = ({ u }) => (u.phone || u.telegram?.id) ? (
    <div style={{ fontSize:'calc(11px * var(--fs, 1))', color:text3 }}>
      {u.phone && <a href={`tel:${u.phone}`} style={{ color:'inherit' }}>{u.phone}</a>}
      {u.phone && u.telegram?.id && ' · '}
      {u.telegram?.id && (u.telegram.username
        ? <a href={`https://t.me/${u.telegram.username.slice(1)}`} target="_blank" rel="noreferrer" style={{ color:'#229ED9' }}>✈️ {u.telegram.username}</a>
        : `✈️ ${u.telegram.ism} (ID ${u.telegram.id})`)}
    </div>
  ) : null

  /* Shajaradan o'zini tanlagan a'zo — admin tasdiqlaguncha bog'lanmaydi */
  const ShaxsSorovi = ({ u }) => u.sorov_shaxs ? (
    <div style={{ marginTop:4, whiteSpace:'normal', color:text2, fontSize:'calc(12px * var(--fs, 1))' }}>
      <div>🧬 O'zini tanladi: <strong>{u.sorov_shaxs_name}</strong></div>
      <div style={{ display:'flex', gap:6, marginTop:5 }}>
        {[[true, '✓ Tasdiqlash', '#10b981'], [false, '✕ Rad etish', '#ef4444']].map(([t, nomi, rang]) => (
          <button key={nomi} onClick={() => sorovJavobi(u, t)} disabled={saving === u.id} style={{
            padding:'6px 10px', borderRadius:9, border:'none', cursor:'pointer', color:'white', background:rang,
            fontSize:'calc(12px * var(--fs, 1))', fontWeight:700 }}>{nomi}</button>
        ))}
      </div>
    </div>
  ) : null

  const fullName = u => (u.first_name || u.last_name)
    ? `${u.first_name || ''} ${u.last_name || ''}`.trim() : '—'

  // O'z hisobini bu yerdan tahrirlab bo'lmaydi — server ham ruxsat bermaydi
  const editLocked = u => u.id === me?.id
    ? "O'z hisobingizni bu yerdan tahrirlab bo'lmaydi"
    : (u.is_superuser && !me?.is_superuser
        ? "Bosh adminni faqat bosh admin o'zgartiradi" : null)

  /* Kabinetni faqat bosh admin ochadi (server ham shuni talab qiladi) */
  const KabinetBtn = ({ u, wide }) => (!me?.is_superuser || u.username === 'mehmon') ? null : (
    <Link to={u.id === me.id ? '/my-profile' : `/admin/users/${u.id}`} title="Kabinetini ochish"
      aria-label={`${u.username} kabineti`}
      style={{
        display: wide ? 'block' : 'inline-block', textAlign:'center', textDecoration:'none',
        fontSize:'calc(12px * var(--fs, 1))', padding: wide ? '8px 14px' : '6px 12px',
        borderRadius:9, marginRight:6, fontWeight:600,
        background: isDark ? 'rgba(16,185,129,0.14)' : '#ecfdf5', color: isDark ? '#6ee7b7' : '#047857',
      }}>
      👤 {wide ? 'Kabinet' : ''}
    </Link>
  )

  const EditBtn = ({ u, wide }) => {
    const locked = editLocked(u)
    return (
      <button onClick={() => setEditing(u)} disabled={!!locked}
        title={locked || "Login va parolni o'zgartirish"}
        style={{
          fontSize:'calc(12px * var(--fs, 1))', padding: wide ? '8px 14px' : '6px 12px',
          borderRadius:9, border:'none', marginRight:6,
          cursor: locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.4 : 1,
          background: isDark ? 'rgba(99,102,241,0.14)' : '#eef2ff',
          color: isDark ? '#a5b4fc' : '#4f46e5', fontWeight:600,
        }}>
        🔑 {wide ? 'Tahrirlash' : ''}
      </button>
    )
  }

  const DeleteBtn = ({ u, wide }) => (
    <button onClick={() => handleDelete(u)} disabled={!!deleteLocked(u)}
      title={deleteLocked(u) || "O'chirish"}
      style={{
        fontSize:'calc(12px * var(--fs, 1))', padding: wide ? '8px 14px' : '6px 12px',
        borderRadius:9, border:'none',
        cursor: deleteLocked(u) ? 'not-allowed' : 'pointer',
        opacity: deleteLocked(u) ? 0.4 : 1,
        background: isDark?'rgba(239,68,68,0.12)':'#fef2f2',
        color: isDark?'#f87171':'#dc2626', fontWeight:600,
      }}>
      🗑 {wide ? "O'chirish" : ''}
    </button>
  )

  return (
    <div style={{ padding: isMobile ? 14 : 24, color:text1 }}>
      <style>{`
        .au-head { display:flex; align-items:flex-end; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:18px; }
        .au-stats { display:grid; grid-template-columns: repeat(auto-fit, minmax(170px,1fr)); gap:12px; margin-top:16px; }
        .au-scroll { overflow-x:auto; -webkit-overflow-scrolling:touch; }
        .au-table { width:100%; border-collapse:collapse; min-width:860px; }
      `}</style>

      {editing && (
        <EditUserModal
          isDark={isDark}
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}

      {showAdd && (
        <AddUserModal
          isDark={isDark}
          roles={roles}
          onClose={() => setShowAdd(false)}
          onAdded={load}
        />
      )}

      {/* Header */}
      <div className="au-head">
        <div>
          <h1 style={{ fontSize:'calc(22px * var(--fs, 1))', fontWeight:900, color:text1, margin:0 }}>
            👥 Foydalanuvchilar va rollar
          </h1>
          <div style={{ fontSize:'calc(12.5px * var(--fs, 1))', color:text3, marginTop:3 }}>
            Jami {users.length} ta hisob — rolni o'zgartirish uchun ro'yxatdan tanlang
          </div>
        </div>

        <div style={{ display:'flex', gap:10, flexWrap:'wrap', alignItems:'center' }}>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="🔍 Qidirish…"
            style={{
              padding:'9px 13px', borderRadius:11, minWidth:170, flex:'1 1 170px',
              border:`1.5px solid ${isDark?'#334155':'#e2e8f0'}`,
              background:bgSubtle, color:text1, outline:'none',
              fontSize:'calc(13px * var(--fs, 1))',
            }} />
          <button onClick={() => setShowAdd(true)} style={{
            padding:'10px 18px', borderRadius:12, border:'none', cursor:'pointer',
            background:'linear-gradient(135deg,#6366f1,#8b5cf6)', whiteSpace:'nowrap',
            color:'white', fontSize:'calc(13px * var(--fs, 1))', fontWeight:800,
            boxShadow:'0 4px 18px rgba(99,102,241,0.45)',
          }}>＋ Yangi foydalanuvchi</button>
        </div>
      </div>

      {/* Rollar izohi */}
      <div style={{
        display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(230px,1fr))', gap:10, marginBottom:16,
      }}>
        {roles.map(r => {
          const st = roleStyle(r.value)
          return (
            <div key={r.value} style={{
              padding:'11px 14px', borderRadius:13,
              background: `${st.hue}14`, border:`1px solid ${st.hue}33`,
            }}>
              <div style={{ fontSize:'calc(13px * var(--fs, 1))', fontWeight:800, color:text1 }}>
                {st.icon} {r.label}
                <span style={{ color:text3, fontWeight:600, marginLeft:6 }}>
                  · {users.filter(u => (u.role||'user') === r.value).length}
                </span>
              </div>
              {r.description && (
                <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', color:text2, marginTop:3 }}>{r.description}</div>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Mobil: kartalar ── */}
      {isMobile ? (
        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {shown.map(u => (
            <div key={u.id} style={{
              background:bg, border:`1px solid ${border}`, borderRadius:16, padding:'13px 14px',
              display:'flex', flexDirection:'column', gap:10,
            }}>
              <div style={{ display:'flex', alignItems:'center', gap:11 }}>
                <Avatar u={u} size={40} />
                <div style={{ minWidth:0, flex:1 }}>
                  <div style={{ fontWeight:800, fontSize:'calc(14px * var(--fs, 1))', color:text1,
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                    {fullName(u)}
                    {u.is_superuser && <span style={{ color:'#f59e0b', marginLeft:5 }}>★</span>}
                    <YangiBelgi u={u} />
                  </div>
                  <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', color:text3 }}>
                    Login: {u.username} {u.id === me?.id ? '· siz' : ''}
                  </div>
                  <Aloqa u={u} />
                </div>
              </div>
              <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', color:text2 }}>
                {u.linked_person_name ? `🧬 ${u.linked_person_name} · ` : ''}
                Qo'shilgan: {fmtDate(u.date_joined)}
              </div>
              <ShaxsSorovi u={u} />
              <RoleSelect u={u} />
              <KabinetBtn u={u} wide />
              <EditBtn u={u} wide />
              <DeleteBtn u={u} wide />
            </div>
          ))}
        </div>
      ) : (
        /* ── Desktop/planshet: jadval (gorizontal scroll bilan) ── */
        <div style={{
          background:bg, borderRadius:16, border:`1px solid ${border}`,
          overflow:'hidden', boxShadow:'0 2px 16px rgba(0,0,0,0.06)',
        }}>
          <div className="au-scroll">
            <table className="au-table" style={{ fontSize:'calc(13px * var(--fs, 1))' }}>
              <thead>
                <tr style={{ background:bgSubtle }}>
                  {['#','Foydalanuvchi','Shajaradagi shaxs','Rol',"Qo'shilgan",'Amallar'].map(h => (
                    <th key={h} style={{
                      textAlign:'left', padding:'12px 16px', fontWeight:700, whiteSpace:'nowrap',
                      color:text2, borderBottom:`1px solid ${border}`, fontSize:'calc(12px * var(--fs, 1))',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((u, i) => (
                  <tr key={u.id}
                    style={{ borderTop: i>0 ? `1px solid ${border}` : 'none', transition:'background 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.background=hov}
                    onMouseLeave={e => e.currentTarget.style.background='transparent'}>

                    <td style={{ padding:'12px 16px', color:text3, fontSize:'calc(12px * var(--fs, 1))', width:40 }}>
                      {i + 1}
                    </td>

                    <td style={{ padding:'12px 16px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <Avatar u={u} />
                        <div>
                          <div style={{ fontWeight:700, color:text1, fontSize:'calc(13px * var(--fs, 1))' }}>
                            {fullName(u)}
                            {u.is_superuser && (
                              <span title="Bosh admin" style={{ color:'#f59e0b', marginLeft:5 }}>★</span>
                            )}
                            {u.id === me?.id && (
                              <span style={{ color:text3, fontWeight:600, marginLeft:6,
                                fontSize:'calc(11px * var(--fs, 1))' }}>(siz)</span>
                            )}
                          </div>
                          <div style={{ fontSize:'calc(11px * var(--fs, 1))', color:text3 }}>Login: {u.username}<YangiBelgi u={u} /></div>
                          <Aloqa u={u} />
                        </div>
                      </div>
                    </td>

                    <td style={{ padding:'12px 16px', color:text2 }}>
                      {u.linked_person_name || (u.sorov_shaxs ? '' : '—')}
                      <ShaxsSorovi u={u} />
                    </td>

                    <td style={{ padding:'12px 16px' }}><RoleSelect u={u} /></td>

                    <td style={{ padding:'12px 16px', color:text3, fontSize:'calc(12px * var(--fs, 1))', whiteSpace:'nowrap' }}>
                      {fmtDate(u.date_joined)}
                    </td>

                    <td style={{ padding:'12px 16px', whiteSpace:'nowrap' }}>
                      <KabinetBtn u={u} /><EditBtn u={u} /><DeleteBtn u={u} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {shown.length === 0 && (
            <div style={{ textAlign:'center', padding:'40px', color:text3, fontSize:'calc(13px * var(--fs, 1))' }}>
              {needle ? 'Qidiruv bo\'yicha hech narsa topilmadi' : "Foydalanuvchilar yo'q"}
            </div>
          )}
        </div>
      )}

      {/* Stats cards */}
      {users.length > 0 && (
        <div className="au-stats">
          {[
            { label:'Jami hisob', value:users.length, icon:'👥', hue:'#6366f1' },
            { label:'Adminlar', value:users.filter(u=>u.role==='admin'||u.is_superuser).length, icon:'🛡️', hue:'#f59e0b' },
            { label:'Moderatorlar', value:users.filter(u=>u.role==='moderator').length, icon:'✍️', hue:'#0ea5e9' },
            { label:'Foydalanuvchilar', value:users.filter(u=>(u.role||'user')==='user').length, icon:'👤', hue:'#10b981' },
          ].map(s => (
            <div key={s.label} style={{
              padding:'14px 12px', borderRadius:14, minWidth:0,
              background:`${s.hue}14`, border:`1px solid ${s.hue}33`,
              display:'flex', alignItems:'center', gap:9,
            }}>
              <span style={{ fontSize:'calc(24px * var(--fs, 1))' }}>{s.icon}</span>
              <div>
                <div style={{ fontSize:'calc(22px * var(--fs, 1))', fontWeight:900, color:s.hue, lineHeight:1 }}>{s.value}</div>
                <div style={{ fontSize:'calc(12px * var(--fs, 1))', color:s.hue, fontWeight:600, opacity:0.78, marginTop:2 }}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
