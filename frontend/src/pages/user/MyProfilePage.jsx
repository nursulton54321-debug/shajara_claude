/**
 * Mening profilim — rasm, aloqa ma'lumotlari, shajaradagi o'rni va parol
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { updateMe, changePassword, telegramHavola, telegramUzish } from '../../api/users'
import { getPersons, linkMyProfile, unlinkMyProfile } from '../../api/persons'
import useAuthStore from '../../store/authStore'
import useThemeStore from '../../store/themeStore'
import ParolKuchi from '../../components/PasswordStrength'
import { BOT_URL } from '../../utils/bot'
import toast from 'react-hot-toast'

const fz = n => `calc(${n}px * var(--fs, 1))`

/** Egasining o'zi uchun amallar; bosh admin uchun — api/users.js, kabinetAmallari */
const OZIM = {
  saqla: updateMe, tgHavola: telegramHavola, tgUzish: telegramUzish,
  shaxs: (id) => id ? linkMyProfile(id) : unlinkMyProfile(),
}

/** Serverdagi maydon xatolari → { maydon: matn } */
function xatolar(err) {
  const d = err?.response?.data
  if (!d || typeof d !== 'object') return { umumiy: "Saqlab bo'lmadi. Qayta urinib ko'ring." }
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)]))
}

async function nusxala(matn) {
  try {
    await navigator.clipboard.writeText(matn)
    toast.success('Nusxalandi')
    return true
  } catch { toast.error("Nusxalab bo'lmadi"); return false }
}

const raqamlar = (s) => (s || '').replace(/\D/g, '').slice(0, 15)

export default function MyProfilePage() {
  const user = useAuthStore(s => s.user)
  const setUser = useAuthStore(s => s.setUser)
  const refreshUser = useAuthStore(s => s.refreshUser)
  // Sahifa faqat kirganlarga ochiladi (App.jsx, PrivateRoute). Chiqish
  // tugmasi bosilgan lahzada esa user hali shu sahifa turganda yo'qoladi.
  if (!user) return null
  return <Profil key={user.id} user={user} setUser={setUser} refreshUser={refreshUser} />
}

/**
 * Kabinetning o'zi. `amal` — so'rovlar to'plami, `admin` — bosh admin
 * boshqa odamning kabinetini ochganda (pages/admin/AdminKabinet.jsx).
 */
export function Profil({ user, setUser, refreshUser, amal = OZIM, admin = false }) {
  const { isDark } = useThemeStore()
  const s = uslublar(isDark)
  // Admin so'rovni tasdiqlagan bo'lishi mumkin
  useEffect(() => { refreshUser() }, [refreshUser])

  const ism = `${user.first_name || ''} ${user.last_name || ''}`.trim()
  return (
    <div className="prof">
      <style>{CSS}</style>
      <div style={{ ...s.card, display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', marginBottom: 16 }}>
        <Rasm user={user} setUser={setUser} amal={amal} s={s} />
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <h1 style={{ margin: 0, fontSize: fz(22), fontWeight: 900, overflowWrap: 'anywhere' }}>{ism || user.username}</h1>
          <div style={{ fontSize: fz(13), color: 'var(--text-secondary)', marginTop: 3 }}>
            Login: <strong>{user.username}</strong> · {user.role_label || 'Foydalanuvchi'}
          </div>
        </div>
      </div>

      <div className="prof-grid">
        <div className="prof-ustun">
          <Malumotlar user={user} setUser={setUser} amal={amal} s={s} />
          <Telegram user={user} setUser={setUser} refreshUser={refreshUser} amal={amal} admin={admin} s={s} />
        </div>
        <div className="prof-ustun">
          <Shajaradagi user={user} refreshUser={refreshUser} amal={amal} admin={admin} s={s} />
          {admin ? <KirishMalumoti user={user} setUser={setUser} amal={amal} s={s} /> : <Parol user={user} s={s} />}
        </div>
      </div>
    </div>
  )
}

// ─── Rasm ─────────────────────────────────────────────────────
function Rasm({ user, setUser, amal, s }) {
  const fayl = useRef(null)
  const [band, setBand] = useState(false)
  const [buzuq, setBuzuq] = useState(false)
  useEffect(() => setBuzuq(false), [user.avatar_url])

  async function saqla(tana, xabar) {
    setBand(true)
    try {
      setUser((await amal.saqla(tana)).data)
      toast.success(xabar)
    } catch (err) {
      const x = xatolar(err)
      toast.error(x.avatar || x.detail || x.umumiy || "Rasm saqlanmadi")
    } finally { setBand(false) }
  }
  function tanlandi(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (f.size > 10 * 1024 * 1024) { toast.error("Rasm 10 MB dan kichik bo'lsin."); return }
    const fd = new FormData()
    fd.append('avatar', f)
    saqla(fd, 'Rasm yangilandi')
  }

  const bor = user.avatar_url && !buzuq
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{
        width: 92, height: 92, borderRadius: '50%', flexShrink: 0, overflow: 'hidden', opacity: band ? 0.5 : 1,
        background: 'linear-gradient(135deg,#6366f1,#7c3aed)', color: 'white', fontWeight: 800, fontSize: fz(36),
        display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 16px rgba(99,102,241,0.4)',
      }}>
        {bor
          ? <img src={user.avatar_url} alt="Profil rasmi" onError={() => setBuzuq(true)}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : (user.first_name?.[0] || user.username?.[0] || 'U').toUpperCase()}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input ref={fayl} type="file" accept="image/*" hidden onChange={tanlandi} data-testid="avatar-fayl" />
        <button type="button" onClick={() => fayl.current.click()} disabled={band} style={s.kichik}>
          {band ? '⏳ Saqlanmoqda…' : bor ? '📷 Almashtirish' : '📷 Rasm yuklash'}
        </button>
        {user.avatar_url && (
          <button type="button" onClick={() => saqla({ clear_avatar: true }, "Rasm o'chirildi")} disabled={band}
            style={{ ...s.kichik, color: '#ef4444' }}>🗑 O'chirish</button>
        )}
      </div>
    </div>
  )
}

// ─── Shaxsiy ma'lumotlar ──────────────────────────────────────
function Malumotlar({ user, setUser, amal, s }) {
  const [form, setForm] = useState({
    first_name: user.first_name || '', last_name: user.last_name || '',
    phone: raqamlar(user.phone), email: user.email || '',
  })
  const [xato, setXato] = useState({})
  const [band, setBand] = useState(false)
  const yoz = (k, v) => { setForm(f => ({ ...f, [k]: v })); setXato(x => ({ ...x, [k]: '', umumiy: '' })) }

  async function saqla(e) {
    e.preventDefault()
    setBand(true)
    try {
      const { data } = await amal.saqla({ ...form, phone: form.phone ? `+${form.phone}` : '' })
      setUser(data)
      setForm(f => ({ ...f, phone: raqamlar(data.phone) }))
      setXato({})
      toast.success("Ma'lumotlar saqlandi")
    } catch (err) { setXato(xatolar(err)) } finally { setBand(false) }
  }

  const maydon = (k, nomi, atr = {}) => (
    <Maydon nomi={nomi} xato={xato[k]} s={s}>
      <input value={form[k]} onChange={e => yoz(k, e.target.value)} style={s.input(xato[k])} {...atr} />
    </Maydon>
  )
  return (
    <form onSubmit={saqla} style={s.card} noValidate>
      <Sarlavha belgi="👤">Shaxsiy ma'lumotlar</Sarlavha>
      <div className="prof-juft">
        {maydon('first_name', 'Ism', { autoComplete: 'given-name', maxLength: 150 })}
        {maydon('last_name', 'Familiya', { autoComplete: 'family-name', maxLength: 150 })}
        <Maydon nomi="Telefon" xato={xato.phone} s={s}>
          <span style={{ position: 'relative', display: 'block' }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)', fontSize: fz(14) }}>+</span>
            <input value={form.phone} onChange={e => yoz('phone', raqamlar(e.target.value))}
              type="tel" inputMode="numeric" name="phone" autoComplete="tel" placeholder="998901234567"
              style={{ ...s.input(xato.phone), paddingLeft: 26 }} />
          </span>
        </Maydon>
        {maydon('email', 'Email', { type: 'email', autoComplete: 'email', placeholder: 'email@example.com' })}
      </div>
      {xato.umumiy && <div role="alert" style={s.xato}>{xato.umumiy}</div>}
      <button type="submit" disabled={band} style={s.asosiy('#4f46e5,#7c3aed', band)}>
        {band ? '⏳ Saqlanmoqda…' : '💾 Saqlash'}
      </button>
    </form>
  )
}

// ─── Telegram ─────────────────────────────────────────────────
// Username qo'lda yozilmaydi: botda "Ha, bog'lash" bosilganda haqiqiy
// akkauntni Telegramning o'zi aytadi.
function Telegram({ user, setUser, refreshUser, amal, admin, s }) {
  const [havola, setHavola] = useState('')
  const [xato, setXato] = useState(false)
  const [kutish, setKutish] = useState(false)
  const [band, setBand] = useState(false)
  const tg = user.telegram?.id ? user.telegram : null

  useEffect(() => {
    if (tg) { setKutish(false); return }
    setXato(false)
    amal.tgHavola().then(r => setHavola(`${BOT_URL}?start=${r.data.start}`)).catch(() => setXato(true))
  }, [tg?.id])   // eslint-disable-line react-hooks/exhaustive-deps

  // Botdan qaytganda natija o'zi ko'rinsin
  useEffect(() => {
    if (!kutish) return
    const t = setInterval(refreshUser, 4000)
    const tugadi = setTimeout(() => setKutish(false), 3 * 60 * 1000)
    window.addEventListener('focus', refreshUser)
    return () => { clearInterval(t); clearTimeout(tugadi); window.removeEventListener('focus', refreshUser) }
  }, [kutish, refreshUser])

  async function uz() {
    setBand(true)
    try {
      setUser((await amal.tgUzish()).data)
      toast.success('Telegram uzildi')
    } catch { toast.error("Saqlab bo'lmadi") } finally { setBand(false) }
  }

  return (
    <section style={s.card} data-testid="telegram">
      <Sarlavha belgi="✈️">Telegram</Sarlavha>
      {tg ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ fontSize: fz(14), minWidth: 0, overflowWrap: 'anywhere' }}>
            ✅ <strong>{tg.ism || tg.username}</strong>
            <div style={{ fontSize: fz(12), color: 'var(--text-secondary)', marginTop: 2 }}>
              {tg.username && `${tg.username} · `}ID {tg.id}
            </div>
          </div>
          <button type="button" onClick={uz} disabled={band} style={{ ...s.kichik, color: '#ef4444' }}>✕ Uzish</button>
        </div>
      ) : (
        <>
          <p style={{ margin: '0 0 12px', fontSize: fz(13), lineHeight: 1.5, color: 'var(--text-secondary)' }}>
            {admin
              ? <>Havolani nusxalab, shu odamga yuboring. U o'z Telegram'ida <strong>Start</strong> va <strong>Ha, bog'lash</strong>ni bosadi. Havola 24 soat ishlaydi. O'zingiz ochmang: sizning akkauntingiz bog'lanib qoladi.</>
              : <>Tugmani bosing, botda <strong>Start</strong> va <strong>Ha, bog'lash</strong>ni tanlang. Username yozish shart emas.</>}
          </p>
          {xato
            ? <div role="alert" style={s.xato}>Havola yuklanmadi. Sahifani yangilang.</div>
            : admin
            ? <button type="button" disabled={!havola} style={s.asosiy('#229ED9,#1c87ba', !havola)}
                onClick={async () => { if (await nusxala(havola)) setKutish(true) }}>
                📋 Bog'lash havolasini nusxalash
              </button>
            : <a href={havola || undefined} target="_blank" rel="noreferrer" onClick={() => havola && setKutish(true)}
                style={{ ...s.asosiy('#229ED9,#1c87ba', !havola), display: 'block', boxSizing: 'border-box', textAlign: 'center', textDecoration: 'none' }}>
                Telegram'ni bog'lash
              </a>}
          {kutish && <div role="status" style={{ marginTop: 8, fontSize: fz(12), color: 'var(--text-secondary)' }}>{admin ? '⏳ Odam botda tasdiqlashi kutilmoqda…' : '⏳ Botda tasdiqlashingiz kutilmoqda…'}</div>}
        </>
      )}
    </section>
  )
}

// ─── Shajaradagi o'zi ─────────────────────────────────────────
function Shajaradagi({ user, refreshUser, amal, admin, s }) {
  const [q, setQ] = useState('')
  const [topildi, setTopildi] = useState(null)   // null — hali qidirilmagan
  const [band, setBand] = useState(false)
  const [almashtir, setAlmashtir] = useState(false)
  const tanlash = almashtir || (!user.linked_person_id && !user.sorov_shaxs)

  useEffect(() => {
    const matn = q.trim()
    if (!tanlash || matn.length < 2) { setTopildi(null); return }
    let eskirdi = false
    const t = setTimeout(() => {
      getPersons({ search: matn, page_size: 8 })
        .then(r => { if (!eskirdi) setTopildi((r.data.results || r.data).slice(0, 8)) })
        .catch(() => { if (!eskirdi) setTopildi([]) })
    }, 300)
    return () => { eskirdi = true; clearTimeout(t) }
  }, [q, tanlash])

  async function bajar(ish, xabar) {
    setBand(true)
    try {
      const { data } = await ish()
      await refreshUser()
      setQ(''); setAlmashtir(false)
      toast.success(data?.kutilmoqda ? "So'rov yuborildi. Admin tasdiqlagach bog'lanadi." : xabar)
    } catch (err) {
      toast.error(err?.response?.data?.error || "Saqlab bo'lmadi")
    } finally { setBand(false) }
  }

  return (
    <section style={s.card}>
      <Sarlavha belgi="🧬">{admin ? 'Shajaradagi shaxs' : "Shajaradagi o'zim"}</Sarlavha>
      {user.linked_person_id && (
        <div style={{ fontSize: fz(14), marginBottom: 10 }}>
          ✅ <Link to={`/persons/${user.linked_person_id}`} style={{ color: '#6366f1', fontWeight: 800 }}>{user.linked_person_name}</Link>
        </div>
      )}
      {user.sorov_shaxs && (
        <div style={{ fontSize: fz(13), marginBottom: 10, padding: '9px 12px', borderRadius: 11, background: '#f59e0b1f', border: '1px solid #f59e0b55' }}>
          ⏳ <strong>{user.sorov_shaxs_name}</strong> — admin tasdig'i kutilmoqda
        </div>
      )}
      {tanlash ? (
        <>
          <Maydon nomi={admin ? "Bu odamni shajaradan qidirib tanlang" : "Ismingizni qidirib, ro'yxatdan o'zingizni tanlang"} s={s}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="🔍 Kamida 2 ta harf" autoComplete="off" style={s.input()} />
          </Maydon>
          {topildi && (
            <div className="prof-royxat" style={{ border: `1px solid ${s.chiziq}` }}>
              {topildi.length === 0 && <div style={{ padding: 12, color: 'var(--text-secondary)', fontSize: fz(13) }}>Topilmadi</div>}
              {topildi.map(p => (
                <button key={p.id} type="button" disabled={band}
                  onClick={() => bajar(() => amal.shaxs(p.id), "Shajaraga bog'landi")}
                  style={{ borderBottom: `1px solid ${s.chiziq}` }}>
                  <span>{p.gender === 'female' ? '👩' : '👨'} {p.full_name}</span>
                  {p.birth_date && <span style={{ color: 'var(--text-secondary)' }}>{p.birth_date.slice(0, 4)}</span>}
                </button>
              ))}
            </div>
          )}
          {almashtir && <button type="button" onClick={() => { setAlmashtir(false); setQ('') }} style={s.kichik}>Bekor qilish</button>}
        </>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setAlmashtir(true)} disabled={band} style={s.kichik}>🔄 Boshqasini tanlash</button>
          <button type="button" onClick={() => bajar(() => amal.shaxs(null), "Bog'liqlik uzildi")} disabled={band}
            style={{ ...s.kichik, color: '#ef4444' }}>{user.linked_person_id ? '✕ Uzish' : "✕ So'rovni bekor qilish"}</button>
        </div>
      )}
    </section>
  )
}

// ─── Parol ────────────────────────────────────────────────────
function Parol({ user, s }) {
  const BOSH = { old_password: '', new_password: '', takror: '' }
  const [pw, setPw] = useState(BOSH)
  const [xato, setXato] = useState({})
  const [band, setBand] = useState(false)
  const yoz = (k, v) => { setPw(p => ({ ...p, [k]: v })); setXato(x => ({ ...x, [k]: '', umumiy: '' })) }

  async function saqla(e) {
    e.preventDefault()
    const x = {}
    if (!pw.old_password) x.old_password = 'Eski parolni kiriting.'
    if (pw.new_password.length < 8) x.new_password = 'Parol kamida 8 ta belgi.'
    if (pw.new_password !== pw.takror) x.takror = 'Parollar mos emas.'
    if (Object.keys(x).length) { setXato(x); return }
    setBand(true)
    try {
      await changePassword({ old_password: pw.old_password, new_password: pw.new_password })
      setPw(BOSH); setXato({})
      toast.success('Parol yangilandi')
    } catch (err) { setXato(xatolar(err)) } finally { setBand(false) }
  }

  const maydon = (k, nomi, auto) => (
    <Maydon nomi={nomi} xato={xato[k]} s={s}>
      <input type="password" value={pw[k]} onChange={e => yoz(k, e.target.value)} autoComplete={auto} style={s.input(xato[k])} />
    </Maydon>
  )
  return (
    <form onSubmit={saqla} style={s.card} noValidate>
      <Sarlavha belgi="🔒">Parolni almashtirish</Sarlavha>
      {/* Brauzer loginni shu yerga yozadi; usiz u "Telefon" maydonini to'ldirardi */}
      <input type="text" name="username" autoComplete="username" value={user.username} readOnly hidden />
      {maydon('old_password', 'Eski parol', 'current-password')}
      <div className="prof-juft">
        <div>
          {maydon('new_password', 'Yangi parol (kamida 8 belgi)', 'new-password')}
          <div style={{ margin: '-6px 0 12px' }}>
            <ParolKuchi parol={pw.new_password} shaxsiy={[user.username, user.first_name, user.last_name]} />
          </div>
        </div>
        {maydon('takror', 'Yangi parolni takrorlang', 'new-password')}
      </div>
      {(xato.umumiy || xato.detail) && <div role="alert" style={s.xato}>{xato.umumiy || xato.detail}</div>}
      <button type="submit" disabled={band} style={s.asosiy('#ef4444,#dc2626', band)}>
        {band ? '⏳ Yangilanmoqda…' : '🔒 Parolni yangilash'}
      </button>
    </form>
  )
}

// ─── Login va parol (bosh admin) ──────────────────────────────
// Eski parolni hech kim ko'ra olmaydi: bazada faqat qaytarib bo'lmaydigan
// izi turadi. Shuning uchun yangisi qo'yiladi va shu sahifada ko'rsatiladi.
const PAROL_BELGI = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function parolYarat() {
  // 4 tadan bo'lingan 12 belgi: telefonda aytish va yozish oson
  const son = crypto.getRandomValues(new Uint32Array(12))
  return [...son].map((n, i) => (i && i % 4 === 0 ? '-' : '') + PAROL_BELGI[n % PAROL_BELGI.length]).join('')
}

function KirishMalumoti({ user, setUser, amal, s }) {
  const [login, setLogin] = useState(user.username)
  const [parol, setParol] = useState('')
  const [tayyor, setTayyor] = useState(null)      // saqlangan { login, parol }
  const [xato, setXato] = useState({})
  const [band, setBand] = useState(false)

  async function saqla(e) {
    e.preventDefault()
    const tana = {}
    if (login.trim() !== user.username) tana.username = login.trim()
    if (parol) tana.password = parol
    if (!Object.keys(tana).length) { setXato({ umumiy: "Yangi login yoki parol yozing." }); return }
    const ok = await toast.confirm({
      title: "Kirish ma'lumotini almashtirish",
      message: `${user.username}: ${[tana.username && 'login', tana.password && 'parol'].filter(Boolean).join(' va ')} almashadi. Eskisi bilan kirib bo'lmaydi.`,
      confirmLabel: 'Ha, almashtirish',
    })
    if (!ok) return
    setBand(true)
    try {
      const { data } = await amal.kirish(tana)
      setUser(data)
      setTayyor({ login: data.username, parol })
      setParol(''); setXato({})
    } catch (err) { setXato(xatolar(err)) } finally { setBand(false) }
  }

  return (
    <form onSubmit={saqla} style={s.card} noValidate autoComplete="off" data-testid="kirish">
      <Sarlavha belgi="🔑">Login va parol</Sarlavha>
      <p style={{ margin: '0 0 12px', fontSize: fz(13), lineHeight: 1.5, color: 'var(--text-secondary)' }}>
        Hozirgi parolni ko'rib bo'lmaydi, u bazada shifrlangan. Yangisini qo'ying va odamga bering.
      </p>
      <Maydon nomi="Login" xato={xato.username} s={s}>
        <input value={login} onChange={e => { setLogin(e.target.value); setXato({}) }} autoComplete="off" autoCapitalize="none"
          spellCheck={false} maxLength={30} style={s.input(xato.username)} />
      </Maydon>
      <Maydon nomi="Yangi parol (kamida 8 belgi)" xato={xato.password} s={s}>
        <input value={parol} onChange={e => { setParol(e.target.value); setXato({}) }} autoComplete="off" autoCapitalize="none"
          spellCheck={false} placeholder="O'zgarmaydi" style={s.input(xato.password)} />
        <ParolKuchi parol={parol} shaxsiy={[login, user.first_name, user.last_name]} />
      </Maydon>
      <button type="button" onClick={() => { setParol(parolYarat()); setXato({}) }} style={s.kichik}>🎲 Parol yaratish</button>
      {(xato.umumiy || xato.detail) && <div role="alert" style={{ ...s.xato, marginTop: 8 }}>{xato.umumiy || xato.detail}</div>}
      <button type="submit" disabled={band} style={s.asosiy('#ef4444,#dc2626', band)}>
        {band ? '⏳ Saqlanmoqda…' : '🔑 Almashtirish'}
      </button>
      {tayyor && (
        <div role="status" style={{ marginTop: 12, padding: '11px 13px', borderRadius: 11, background: '#10b9811f', border: '1px solid #10b98155', fontSize: fz(14), overflowWrap: 'anywhere' }}>
          <div>Login: <strong>{tayyor.login}</strong></div>
          {tayyor.parol && <div>Parol: <strong data-testid="yangi-parol">{tayyor.parol}</strong></div>}
          <div style={{ margin: '6px 0 8px', fontSize: fz(12), color: 'var(--text-secondary)' }}>Sahifadan chiqsangiz, parol qayta ko'rinmaydi.</div>
          <button type="button" style={s.kichik}
            onClick={() => nusxala(`Login: ${tayyor.login}${tayyor.parol ? `\nParol: ${tayyor.parol}` : ''}`)}>📋 Nusxalash</button>
        </div>
      )}
    </form>
  )
}

// ─── Umumiy bo'laklar ─────────────────────────────────────────
function Sarlavha({ belgi, children }) {
  return <h2 style={{ margin: '0 0 14px', fontSize: fz(15), fontWeight: 800 }}>{belgi} {children}</h2>
}

function Maydon({ nomi, xato, s, children }) {
  return (
    <label style={{ display: 'block', marginBottom: 12, minWidth: 0 }}>
      <span style={{ display: 'block', marginBottom: 5, fontSize: fz(12), fontWeight: 700, color: 'var(--text-secondary)' }}>{nomi}</span>
      {children}
      {xato && <span role="alert" style={{ ...s.xato, display: 'block', marginTop: 4 }}>{xato}</span>}
    </label>
  )
}

function uslublar(isDark) {
  const chiziq = isDark ? '#334155' : '#e2e8f0'
  return {
    chiziq,
    card: { background: isDark ? '#1e293b' : '#fff', borderRadius: 20, border: `1px solid ${chiziq}`, padding: 20, minWidth: 0,
      boxShadow: isDark ? '0 4px 24px rgba(0,0,0,0.3)' : '0 4px 24px rgba(0,0,0,0.06)' },
    input: (xato) => ({ width: '100%', padding: '11px 13px', fontSize: fz(14), borderRadius: 11, outline: 'none', boxSizing: 'border-box',
      background: isDark ? '#0f172a' : '#f8fafc', color: 'var(--text-primary)', border: `1.5px solid ${xato ? '#ef4444' : chiziq}` }),
    xato: { color: isDark ? '#f87171' : '#dc2626', fontSize: fz(12), fontWeight: 600 },
    kichik: { padding: '8px 13px', borderRadius: 10, border: `1.5px solid ${chiziq}`, background: 'transparent', cursor: 'pointer',
      color: 'var(--text-primary)', fontSize: fz(13), fontWeight: 700 },
    asosiy: (ranglar, band) => ({ marginTop: 6, width: '100%', padding: 12, borderRadius: 12, border: 'none', color: 'white', fontWeight: 800,
      background: `linear-gradient(135deg,${ranglar})`, fontSize: fz(14), cursor: band ? 'wait' : 'pointer', opacity: band ? 0.6 : 1 }),
  }
}

const CSS = `
.prof { width: 100%; max-width: 1400px; margin: 0 auto; padding: 24px 24px 88px; box-sizing: border-box; color: var(--text-primary); }
.prof-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
.prof-ustun { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.prof-juft { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); column-gap: 14px; }
.prof-royxat { border-radius: 11px; overflow: hidden; margin-bottom: 10px; }
.prof-royxat button { display: flex; justify-content: space-between; gap: 10px; width: 100%; padding: 11px 13px; border: none; background: transparent;
  color: var(--text-primary); text-align: left; cursor: pointer; font: inherit; font-size: calc(13px * var(--fs, 1)); }
.prof-royxat button:last-child { border-bottom: none !important; }
.prof-royxat button:hover { background: rgba(99,102,241,0.12); }
@media (max-width: 1000px) { .prof-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { .prof { padding: 14px 12px 88px; } }
`
