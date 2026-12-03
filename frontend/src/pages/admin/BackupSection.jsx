// Admin → Sozlamalar → Zahira nusxalar
// Avtomatik (har 24 soatda Telegramga) zahira holati, qo'lda zahira olish, yuklab olish va tiklash.
import { useEffect, useRef, useState, useCallback } from 'react'
import toast from 'react-hot-toast'
import { getBackupStatus, runBackupNow, exportBackup, importBackup } from '../../api/persons'
import { fs, C, useChartTheme } from '../../components/charts/ChartKit'
import { fmtDateTime } from '../../utils/date'

const TRIGGER = { auto: '🤖 Avtomatik', manual: '👆 Qo\'lda' }

function timeAgo(iso) {
  if (!iso) return null
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'hozirgina'
  if (mins < 60) return `${mins} daqiqa oldin`
  const h = Math.round(mins / 60)
  if (h < 48) return `${h} soat oldin`
  return `${Math.round(h / 24)} kun oldin`
}

export default function BackupSection() {
  const t = useChartTheme()
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(null)   // 'run' | 'download' | 'restore'
  const fileRef = useRef(null)

  const load = useCallback(async () => {
    setErr(null)
    try {
      const r = await getBackupStatus()
      setData(r.data)
    } catch (e) {
      setErr(e?.response?.status === 500
        ? "Zahira jadvali hali yaratilmagan. Serverda `python manage.py migrate` bajarilishi kerak."
        : "Zahira holatini yuklab bo'lmadi.")
    }
  }, [])
  useEffect(() => { load() }, [load])

  const runNow = async () => {
    setBusy('run')
    const id = toast.loading('📤 Zahira olinib, Telegramga yuborilmoqda...')
    try {
      const r = await runBackupNow()
      if (r.data.ok) toast.success(`✅ Zahira yuborildi: ${r.data.persons} shaxs, ${r.data.families} oila`, { id })
      else toast.error(`❌ ${r.data.error || 'Zahira olinmadi'}`, { id, duration: 7000 })
      load()
    } catch {
      toast.error('❌ Zahira olishda xato', { id })
    } finally { setBusy(null) }
  }

  const download = async () => {
    setBusy('download')
    try {
      const res = await exportBackup()
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/zip' }))
      const a = document.createElement('a'); a.href = url
      a.download = `shajara-backup-${new Date().toISOString().slice(0, 10)}.zip`; a.click(); URL.revokeObjectURL(url)
      toast.success('✅ ZIP yuklab olindi')
    } catch { toast.error('❌ Yuklab olishda xato') }
    finally { setBusy(null) }
  }

  const restore = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!window.confirm(
      `"${file.name}" faylidan tiklansinmi?\n\n` +
      "• Bazada yo'q shaxslar, oilalar va eslatmalar qo'shiladi.\n" +
      "• Mavjud ma'lumotlar o'chirilmaydi va takrorlanmaydi (ism + tug'ilgan sana bo'yicha solishtiriladi)."
    )) return
    setBusy('restore')
    const id = toast.loading('♻️ Tiklanmoqda...')
    try {
      const r = await importBackup(file)
      const d = r.data
      toast.success(`✅ Tiklandi: ${d.persons_created} yangi shaxs, ${d.families_created} oila, ${d.reminders_created} eslatma`, { id, duration: 6000 })
    } catch (er) {
      toast.error(`❌ ${er?.response?.data?.error || 'Tiklashda xato'}`, { id })
    } finally { setBusy(null) }
  }

  const card = { background: t.surface, borderRadius: 16, border: `1px solid ${t.border}`, padding: 18 }
  const btn = (bg, disabled) => ({
    padding: '12px 16px', borderRadius: 12, border: 'none', cursor: disabled ? 'default' : 'pointer',
    background: bg, color: 'white', fontSize: fs(14.5), fontWeight: 800, opacity: disabled ? 0.6 : 1,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flex: '1 1 180px',
  })

  const lastOk = data?.last_ok_at
  const hoursSince = lastOk ? (Date.now() - new Date(lastOk).getTime()) / 3600000 : null
  const healthy = hoursSince != null && hoursSince <= (data?.interval_hours || 24) + 2

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Holat */}
      <div style={{ ...card, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap',
        borderColor: err ? '#ef4444' : healthy ? C.alive : C.amber }}>
        <div style={{ fontSize: fs(40) }}>{err ? '⚠️' : healthy ? '🛡️' : '⏳'}</div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: fs(17), fontWeight: 900, color: t.text }}>
            {err ? 'Holatni aniqlab bo\'lmadi' : healthy ? 'Ma\'lumotlar himoyalangan' : lastOk ? 'Zahira eskirgan' : 'Hali zahira olinmagan'}
          </div>
          <div style={{ fontSize: fs(14), color: t.muted, marginTop: 4, lineHeight: 1.5 }}>
            {err || (lastOk
              ? <>Oxirgi muvaffaqiyatli zahira: <b style={{ color: t.text }}>{fmtDateTime(lastOk)}</b> ({timeAgo(lastOk)})</>
              : 'Birinchi zahira sayt ochilganda avtomatik olinadi yoki pastdagi tugma bilan hozir oling.')}
          </div>
          {!err && (
            <div style={{ fontSize: fs(13), color: t.muted, marginTop: 6 }}>
              🤖 Har {data?.interval_hours || 24} soatda bazaning to'liq nusxasi (ZIP) admin Telegramiga avtomatik yuboriladi.
            </div>
          )}
        </div>
      </div>

      {/* Amallar */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button onClick={runNow} disabled={!!busy || !!err} style={btn('linear-gradient(135deg,#4f46e5,#7c3aed)', !!busy || !!err)}>
          {busy === 'run' ? '⏳' : '📤'} Hozir zahira olish
        </button>
        <button onClick={download} disabled={!!busy} style={btn('linear-gradient(135deg,#0ea5e9,#0284c7)', !!busy)}>
          {busy === 'download' ? '⏳' : '⬇️'} ZIP yuklab olish
        </button>
        <button onClick={() => fileRef.current?.click()} disabled={!!busy} style={btn('linear-gradient(135deg,#64748b,#475569)', !!busy)}>
          {busy === 'restore' ? '⏳' : '♻️'} ZIP dan tiklash
        </button>
        <input ref={fileRef} type="file" accept=".zip" style={{ display: 'none' }} onChange={restore} />
      </div>

      {/* Tarix */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ flex: 1, fontSize: fs(16), fontWeight: 800, color: t.text }}>📜 Zahiralar tarixi</div>
          <button onClick={load} style={{ border: 'none', background: 'transparent', color: C.accent, fontWeight: 800, fontSize: fs(13.5), cursor: 'pointer' }}>🔄 Yangilash</button>
        </div>
        {!data?.logs?.length ? (
          <div style={{ fontSize: fs(14), color: t.muted, padding: '10px 0' }}>Hali yozuv yo'q.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {data.logs.map(l => (
              <div key={l.id} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12,
                background: t.sunken, flexWrap: 'wrap',
              }}>
                <span style={{ fontSize: fs(18) }}>{l.ok ? '✅' : '❌'}</span>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontSize: fs(14), fontWeight: 700, color: t.text }}>{fmtDateTime(l.created_at)}</div>
                  <div style={{ fontSize: fs(12.5), color: l.ok ? t.muted : '#ef4444' }}>
                    {l.ok ? `${l.persons} shaxs · ${l.families} oila · ${l.size_kb} KB · ${l.sent_to} ta chatga` : (l.error || 'Xato')}
                  </div>
                </div>
                <span style={{ fontSize: fs(12.5), fontWeight: 700, color: t.muted, whiteSpace: 'nowrap' }}>{TRIGGER[l.trigger] || l.trigger}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
