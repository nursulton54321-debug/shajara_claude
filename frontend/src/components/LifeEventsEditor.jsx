/**
 * Shaxsning hayot voqealari muharriri.
 *
 * Maktabga borgan, o'qishni tugatgan, ishga kirgan, harbiy xizmat, haj,
 * mukofot va boshqalar. Voqealar Reminder jadvalida saqlanadi va shaxs
 * sahifasidagi "Hayot tarixi" tasmasida xronologik ko'rinadi.
 *
 * Yangi shaxs yaratilayotganda ID hali yo'q — voqealar ro'yxatda turadi
 * va shaxs saqlangandan keyin birvarakayiga yuboriladi (flush()).
 */
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import toast from 'react-hot-toast'
import { createReminder, deleteReminder, getReminders, getReminderTypes } from '../api/reminders'
import useThemeStore from '../store/themeStore'

/**
 * Zaxira ro'yxat — server javob bermaganda ishlatiladi.
 * Asosiy manba: /persons/reminders/types/ (modeldagi TYPE_CHOICES).
 * Nomlarni bu yerda qo'lda o'zgartirmang: server bilan farq qilib ketadi.
 */
export const EVENT_TYPES = [
  { value: 'school_start', label: "Maktabga borgan",       icon: '🎒' },
  { value: 'school_end',   label: "Maktabni tugatgan",     icon: '🎓' },
  { value: 'uni_start',    label: "O'qishga kirgan",       icon: '📚' },
  { value: 'uni_end',      label: "O'qishni tugatgan",     icon: '🎓' },
  { value: 'work_start',   label: "Ishga kirgan",          icon: '💼' },
  { value: 'work_end',     label: "Ishdan ketgan",         icon: '🏠' },
  { value: 'military',     label: "Harbiy xizmat",         icon: '🎖️' },
  { value: 'hajj',         label: "Haj / Umra",            icon: '🕌' },
  { value: 'award',        label: "Mukofot / Unvon",       icon: '🏆' },
  { value: 'move',         label: "Ko'chib o'tgan",        icon: '🏡' },
  { value: 'illness',      label: "Kasallik / Davolanish", icon: '🏥' },
  { value: 'travel',       label: "Sayohat",               icon: '✈️' },
  { value: 'memorial',     label: "Xotira kuni",           icon: '🕯️' },
  { value: 'other',        label: "Boshqa voqea",          icon: '📌' },
]

const HIDDEN = new Set(['birthday', 'death', 'wedding'])

const LifeEventsEditor = forwardRef(function LifeEventsEditor({ personId }, ref) {
  const { isDark } = useThemeStore()
  const [saved, setSaved] = useState([])     // bazadagi voqealar
  const [draft, setDraft] = useState([])     // hali saqlanmagan (yangi shaxs)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [row, setRow] = useState({ type: 'school_start', date: '', note: '' })
  // Turlar serverdan keladi — nom, ikonka va rang hamma bo'limda bir xil bo'lsin
  const [types, setTypes] = useState(EVENT_TYPES)

  useEffect(() => {
    getReminderTypes()
      .then(r => {
        const rows = (r.data || []).filter(t => t.manual)
        if (rows.length) setTypes(rows)
      })
      .catch(() => { /* server javob bermasa zaxira ro'yxat qoladi */ })
  }, [])

  const META = Object.fromEntries(types.map(e => [e.value, e]))

  useEffect(() => {
    if (!personId) return
    getReminders({ person: personId })
      .then(r => {
        const rows = r.data?.results ?? r.data ?? []
        setSaved(rows.filter(x => !HIDDEN.has(x.type)))
      })
      .catch(() => {})
  }, [personId])

  /** Shaxs saqlangandan keyin chaqiriladi — qoralamalarni bazaga yozadi. */
  useImperativeHandle(ref, () => ({
    async flush(newId) {
      if (!draft.length) return
      for (const d of draft) {
        try {
          await createReminder({ person: newId, type: d.type, date: d.date,
                                 note: d.note || '', is_active: true })
        } catch { /* bittasi o'tmasa qolganlari davom etadi */ }
      }
      setDraft([])
    },
    hasDraft: () => draft.length > 0,
  }), [draft])

  const add = async () => {
    if (!row.date) { toast.error('Voqea sanasini kiriting'); return }
    if (personId) {
      setBusy(true)
      try {
        const r = await createReminder({ person: personId, type: row.type,
                                         date: row.date, note: row.note || '', is_active: true })
        setSaved(s => [...s, r.data])
        toast.success('Voqea qo‘shildi')
      } catch {
        toast.error('Voqeani qo‘shib bo‘lmadi')
      } finally { setBusy(false) }
    } else {
      setDraft(d => [...d, { ...row, _k: Date.now() }])
    }
    setRow({ type: row.type, date: '', note: '' })
    setOpen(false)
  }

  const removeSaved = async (ev) => {
    const ok = await toast.confirm({
      title: 'Voqeani o‘chirish',
      message: `"${META[ev.type]?.label || ev.type}" voqeasi hayot tarixidan o‘chiriladi.`,
      confirmLabel: 'Ha, o‘chirish',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteReminder(ev.id)
      setSaved(s => s.filter(x => x.id !== ev.id))
    } catch {
      toast.error('O‘chirib bo‘lmadi')
    }
  }

  const all = [
    ...saved.map(e => ({ ...e, _saved: true })),
    ...draft.map(e => ({ ...e, _saved: false })),
  ].sort((a, b) => (a.date || '').localeCompare(b.date || ''))

  const card = {
    background: isDark ? 'rgba(30,41,59,0.6)' : '#f8fafc',
    border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
    borderRadius: 12,
  }
  const input = {
    width: '100%', padding: '9px 11px', borderRadius: 10,
    border: `1.5px solid ${isDark ? '#334155' : '#e2e8f0'}`,
    background: isDark ? '#0f172a' : '#fff',
    color: isDark ? '#e2e8f0' : '#0f172a',
    fontSize: 'calc(13.5px * var(--fs,1))',
  }

  // Bu muharrir shaxs formasi ichida turadi: matn maydonida Enter bosilsa
  // brauzer butun formani yuborib yuboradi — buni to'xtatamiz.
  const noSubmit = e => {
    if (e.key === 'Enter') { e.preventDefault(); add() }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {all.length === 0 && !open && (
        <div style={{ ...card, padding: '18px 16px', textAlign: 'center' }}>
          <div style={{ fontSize: 'calc(26px * var(--fs,1))' }}>🗓️</div>
          <div style={{ fontSize: 'calc(13px * var(--fs,1))', color: isDark ? '#94a3b8' : '#64748b', marginTop: 4 }}>
            Hali voqea qo‘shilmagan. Maktab, o‘qish, ish, harbiy xizmat,
            haj va boshqa muhim sanalarni qo‘shing.
          </div>
        </div>
      )}

      {all.map(ev => {
        // Saqlangan yozuvda server bergan nom va ikonka ustuvor —
        // shunda tahrirlash oynasi bilan shaxs kartasi bir xil ko'rinadi
        const m = {
          icon:  ev.icon  || META[ev.type]?.icon  || '📌',
          label: ev.type_display || META[ev.type]?.label || ev.type,
        }
        return (
          <div key={ev.id ?? ev._k} style={{ ...card, padding: '10px 12px',
            display: 'flex', alignItems: 'center', gap: 11 }}>
            <span style={{ fontSize: 'calc(20px * var(--fs,1))' }}>{m.icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 'calc(13.5px * var(--fs,1))', fontWeight: 700,
                color: isDark ? '#e2e8f0' : '#0f172a' }}>
                {m.label}
                {!ev._saved && (
                  <span style={{ marginLeft: 8, fontSize: 'calc(11px * var(--fs,1))',
                    color: '#f59e0b', fontWeight: 700 }}>saqlanmagan</span>
                )}
              </div>
              <div style={{ fontSize: 'calc(12.5px * var(--fs,1))', color: isDark ? '#94a3b8' : '#64748b' }}>
                {ev.date}{ev.note ? ` · ${ev.note}` : ''}
              </div>
            </div>
            <button type="button" title="O‘chirish"
              onClick={() => ev._saved ? removeSaved(ev) : setDraft(d => d.filter(x => x._k !== ev._k))}
              style={{ background: 'none', border: 'none', cursor: 'pointer',
                color: '#f87171', fontSize: 'calc(15px * var(--fs,1))' }}>
              🗑️
            </button>
          </div>
        )
      })}

      {open ? (
        <div style={{ ...card, padding: 13, display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 9 }}>
            <select value={row.type} onChange={e => setRow(r => ({ ...r, type: e.target.value }))} style={input}>
              {types.map(t => (
                <option key={t.value} value={t.value}>{t.icon} {t.label}</option>
              ))}
            </select>
            <input type="date" value={row.date} style={input} onKeyDown={noSubmit}
              onChange={e => setRow(r => ({ ...r, date: e.target.value }))} />
          </div>
          <input type="text" value={row.note} maxLength={200} style={input} onKeyDown={noSubmit}
            placeholder="Izoh (ixtiyoriy): maktab nomi, lavozim, joy…"
            onChange={e => setRow(r => ({ ...r, note: e.target.value }))} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setOpen(false)}
              style={{ ...input, width: 'auto', flex: 1, cursor: 'pointer', fontWeight: 700,
                background: 'transparent', color: isDark ? '#94a3b8' : '#64748b' }}>
              Bekor qilish
            </button>
            <button type="button" onClick={add} disabled={busy}
              style={{ ...input, width: 'auto', flex: 1.4, cursor: 'pointer', fontWeight: 800,
                background: '#6366f1', color: '#fff', border: 'none' }}>
              {busy ? 'Qo‘shilmoqda…' : '+ Qo‘shish'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)}
          style={{
            padding: '10px 14px', borderRadius: 11, cursor: 'pointer', fontWeight: 700,
            fontSize: 'calc(13.5px * var(--fs,1))',
            border: `1.5px dashed ${isDark ? '#475569' : '#cbd5e1'}`,
            background: 'transparent', color: '#6366f1',
          }}>
          + Voqea qo‘shish
        </button>
      )}
    </div>
  )
})

export default LifeEventsEditor
