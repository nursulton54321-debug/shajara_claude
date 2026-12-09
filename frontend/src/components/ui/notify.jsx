/**
 * Markazdagi modal oynali xabarlar — `react-hot-toast` o'rniga.
 *
 * Vite alias orqali butun loyiha shu modulni oladi, shuning uchun mavjud
 * `toast.success(...)` / `toast.error(...)` chaqiruvlari o'zgarmaydi, lekin
 * xabar brauzer burchagida emas, ekran markazida modal bo'lib chiqadi.
 *
 * Qo'llab-quvvatlanadi: toast(), .success, .error, .loading, .dismiss,
 * .custom, .promise va { id, duration } sozlamalari.
 */
import { useEffect, useRef, useState } from 'react'

/* ───────────────────────── holat ───────────────────────── */

let _items = []
let _seq = 0
const _subs = new Set()

const emit = () => _subs.forEach(fn => fn(_items))

function upsert(item) {
  const idx = _items.findIndex(t => t.id === item.id)
  if (idx >= 0) _items = _items.map((t, i) => (i === idx ? { ...t, ...item } : t))
  else _items = [..._items, item]
  emit()
  return item.id
}

function remove(id) {
  _items = id == null ? [] : _items.filter(t => t.id !== id)
  emit()
}

const DEFAULT_MS = { success: 2600, error: 7000, blank: 3200, loading: 0 }

function push(type, message, opts = {}) {
  // Bir xil xabar navbatda turgan bo'lsa, ikkinchisini qo'shmaymiz.
  // Server uyquga ketganda bir necha so'rov birdan qulaydi — aks holda
  // foydalanuvchi ketma-ket 5 ta bir xil oyna ko'rardi.
  if (!opts.id && type !== 'loading') {
    const same = _items.find(it => it.type === type && it.message === message)
    if (same) return same.id
  }
  const id = opts.id ?? `n${++_seq}`
  const duration = opts.duration ?? DEFAULT_MS[type] ?? 3200
  return upsert({ id, type, message, duration, at: Date.now() })
}

/* ───────────────────────── ommaviy API ───────────────────────── */

const toast = (message, opts) => push('blank', message, opts)
toast.success = (message, opts) => push('success', message, opts)
toast.error   = (message, opts) => push('error', message, opts)
toast.loading = (message, opts) => push('loading', message, opts)
toast.custom  = (message, opts) => push('blank', message, opts)
toast.dismiss = (id) => remove(id)
toast.remove  = (id) => remove(id)
/**
 * Tasdiqlash oynasi — brauzerning window.confirm() o'rniga.
 * Promise<boolean> qaytaradi.
 */
toast.confirm = ({
  title = 'Tasdiqlang',
  message = '',
  confirmLabel = 'Ha, davom etish',
  cancelLabel = 'Bekor qilish',
  danger = false,
} = {}) => new Promise(resolve => {
  const id = `c${++_seq}`
  let done = false
  const finish = v => { if (done) return; done = true; remove(id); resolve(v) }
  upsert({ id, type: 'confirm', message, title, confirmLabel, cancelLabel, danger,
           duration: 0, resolve: finish, at: Date.now() })
})

toast.promise = async (promise, msgs = {}, opts = {}) => {
  const id = push('loading', msgs.loading || 'Bajarilmoqda…', opts)
  try {
    const res = await promise
    push('success', typeof msgs.success === 'function' ? msgs.success(res) : (msgs.success || 'Tayyor'), { id })
    return res
  } catch (e) {
    push('error', typeof msgs.error === 'function' ? msgs.error(e) : (msgs.error || 'Xatolik'), { id })
    throw e
  }
}

export default toast

/* ───────────────────────── ko'rinish ───────────────────────── */

const SKIN = {
  success: { icon: '✓', hue: '#10b981', title: 'Bajarildi' },
  error:   { icon: '!', hue: '#ef4444', title: 'Xatolik' },
  loading: { icon: '',  hue: '#6366f1', title: 'Bajarilmoqda' },
  blank:   { icon: 'i', hue: '#6366f1', title: 'Xabar' },
  confirm: { icon: '?', hue: '#6366f1', title: 'Tasdiqlang' },
}

const CSS = `
@keyframes ntf-in   { from { opacity:0; transform: translateY(14px) scale(.94) } to { opacity:1; transform:none } }
@keyframes ntf-out  { to   { opacity:0; transform: translateY(8px) scale(.97) } }
@keyframes ntf-fade { from { opacity:0 } to { opacity:1 } }
@keyframes ntf-spin { to { transform: rotate(360deg) } }
@keyframes ntf-pop  { 0%{transform:scale(.4);opacity:0} 60%{transform:scale(1.12)} 100%{transform:scale(1);opacity:1} }
@keyframes ntf-bar  { 0%{left:-40%} 100%{left:100%} }
@keyframes ntf-ring { 0%{transform:scale(.8);opacity:.55} 70%{transform:scale(1.45);opacity:0} 100%{opacity:0} }
@keyframes ntf-time { from { transform: scaleX(1) } to { transform: scaleX(0) } }

.ntf-backdrop {
  position: fixed; inset: 0; z-index: 2147483000;
  display: flex; align-items: center; justify-content: center; padding: 20px;
  background: rgba(2, 6, 23, .5); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  animation: ntf-fade .16s ease-out;
}
.ntf-card {
  width: 100%; max-width: 420px; border-radius: 20px; overflow: hidden;
  background: var(--ntf-bg); color: var(--ntf-text);
  border: 1px solid var(--ntf-border);
  box-shadow: 0 28px 70px rgba(0,0,0,.42);
  animation: ntf-in .26s cubic-bezier(.34,1.3,.64,1);
  text-align: center; position: relative;
}
.ntf-card.closing { animation: ntf-out .16s ease-in forwards }
.ntf-body { padding: 28px 26px 22px; display: flex; flex-direction: column; align-items: center; gap: 14px }
.ntf-badge {
  width: 62px; height: 62px; border-radius: 50%; position: relative;
  display: flex; align-items: center; justify-content: center;
  font-size: calc(28px * var(--fs, 1)); font-weight: 900; color: #fff;
  animation: ntf-pop .36s cubic-bezier(.34,1.5,.64,1);
}
.ntf-badge::after {
  content: ''; position: absolute; inset: -6px; border-radius: 50%;
  border: 2px solid currentColor; animation: ntf-ring 1.1s ease-out .15s;
}
.ntf-title { font-size: calc(17px * var(--fs, 1)); font-weight: 900; letter-spacing: -.2px }
.ntf-msg {
  font-size: calc(14.5px * var(--fs, 1)); line-height: 1.6; color: var(--ntf-muted);
  white-space: pre-wrap; word-break: break-word; max-height: 44vh; overflow-y: auto;
}
.ntf-btn {
  width: 100%; padding: 12px; border-radius: 13px; border: none; cursor: pointer;
  font-size: calc(14px * var(--fs, 1)); font-weight: 800; color: #fff;
  transition: filter .15s, transform .15s;
}
.ntf-btn:hover { filter: brightness(1.08); transform: translateY(-1px) }
.ntf-btn:focus { outline: none }
.ntf-btn:focus-visible { box-shadow: 0 0 0 3px rgba(255,255,255,.35) }
.ntf-row { display: flex; gap: 10px; width: 100% }
.ntf-ghost {
  background: transparent !important; color: var(--ntf-muted) !important;
  border: 1.5px solid var(--ntf-border) !important; flex: 1;
}
.ntf-spin {
  width: 52px; height: 52px; border-radius: 50%;
  border: 4px solid var(--ntf-border); border-top-color: var(--ntf-hue);
  animation: ntf-spin .75s linear infinite;
}
.ntf-track {
  position: relative; height: 4px; width: 170px; border-radius: 99px;
  background: var(--ntf-border); overflow: hidden;
}
.ntf-track i {
  position: absolute; top: 0; height: 100%; width: 40%; border-radius: 99px;
  background: var(--ntf-hue); animation: ntf-bar 1.15s ease-in-out infinite;
}
.ntf-time { height: 3px; transform-origin: left; background: var(--ntf-hue); opacity: .75 }
.ntf-stack { font-size: calc(12px * var(--fs,1)); color: var(--ntf-muted); padding-bottom: 14px }
`

function useStore() {
  const [items, setItems] = useState(_items)
  useEffect(() => {
    const fn = next => setItems(next)
    _subs.add(fn)
    setItems(_items)
    return () => { _subs.delete(fn) }
  }, [])
  return items
}

function isDarkNow() {
  if (typeof document === 'undefined') return true
  const t = document.documentElement.getAttribute('data-theme')
  if (t) return t !== 'light'
  return !document.body?.classList?.contains('light')
}

export function Toaster() {
  const items = useStore()
  const current = items[items.length - 1] || null
  const [closing, setClosing] = useState(false)
  const timerRef = useRef(null)

  const close = () => {
    if (!current) return
    setClosing(true)
    setTimeout(() => { setClosing(false); remove(current.id) }, 150)
  }

  // Avtomatik yopilish — faqat muddati bor xabarlar uchun
  useEffect(() => {
    clearTimeout(timerRef.current)
    setClosing(false)
    if (!current || !current.duration) return
    timerRef.current = setTimeout(() => {
      setClosing(true)
      setTimeout(() => { setClosing(false); remove(current.id) }, 150)
    }, current.duration)
    return () => clearTimeout(timerRef.current)
  }, [current?.id, current?.type, current?.message, current?.duration])

  // Esc bilan yopish (jarayon ketayotganda emas)
  useEffect(() => {
    if (!current || current.type === 'loading') return
    const h = e => {
      if (current.type === 'confirm') {
        if (e.key === 'Escape') current.resolve(false)
        return
      }
      if (e.key === 'Escape' || e.key === 'Enter') close()
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [current?.id, current?.type])

  if (!current) return <style>{CSS}</style>

  const skin = SKIN[current.type] || SKIN.blank
  const dark = isDarkNow()
  const vars = {
    '--ntf-bg': dark ? '#111827' : '#ffffff',
    '--ntf-text': dark ? '#f1f5f9' : '#0f172a',
    '--ntf-muted': dark ? '#94a3b8' : '#475569',
    '--ntf-border': dark ? '#1f2937' : '#e2e8f0',
    '--ntf-hue': skin.hue,
  }
  const busy = current.type === 'loading'
  const ask = current.type === 'confirm'
  const askHue = ask && current.danger ? '#ef4444' : skin.hue

  return (
    <>
      <style>{CSS}</style>
      <div
        className="ntf-backdrop"
        role={busy ? 'status' : 'alertdialog'}
        aria-live={current.type === 'error' ? 'assertive' : 'polite'}
        onClick={e => {
          if (busy || ask) return
          if (e.target === e.currentTarget) close()
        }}
      >
        <div className={`ntf-card${closing ? ' closing' : ''}`} style={vars}>
          <div className="ntf-body">
            {ask ? (
              <>
                <div className="ntf-badge" style={{ background: askHue, color: askHue }}>
                  <span style={{ color: '#fff' }}>{current.danger ? '!' : '?'}</span>
                </div>
                <div className="ntf-title" style={{ color: askHue }}>
                  {current.title || 'Tasdiqlang'}
                </div>
                <div className="ntf-msg">{current.message}</div>
                <div className="ntf-row">
                  <button className="ntf-btn ntf-ghost" onClick={() => current.resolve(false)}>
                    {current.cancelLabel}
                  </button>
                  <button className="ntf-btn" style={{ background: askHue, flex: 1.4 }}
                    autoFocus onClick={() => current.resolve(true)}>
                    {current.confirmLabel}
                  </button>
                </div>
              </>
            ) : busy ? (
              <>
                <div className="ntf-spin" />
                <div className="ntf-title">{skin.title}</div>
                <div className="ntf-msg">{current.message}</div>
                <div className="ntf-track"><i /></div>
              </>
            ) : (
              <>
                <div className="ntf-badge" style={{ background: skin.hue, color: skin.hue }}>
                  <span style={{ color: '#fff' }}>{skin.icon}</span>
                </div>
                <div className="ntf-title" style={{ color: skin.hue }}>{skin.title}</div>
                <div className="ntf-msg">{current.message}</div>
                <button className="ntf-btn" style={{ background: skin.hue }} onClick={close} autoFocus>
                  Yopish
                </button>
              </>
            )}
          </div>

          {items.length > 1 && (
            <div className="ntf-stack">yana {items.length - 1} ta xabar</div>
          )}

          {!busy && current.duration > 0 && (
            <div
              className="ntf-time"
              style={{ animation: `ntf-time ${current.duration}ms linear forwards` }}
            />
          )}
        </div>
      </div>
    </>
  )
}
