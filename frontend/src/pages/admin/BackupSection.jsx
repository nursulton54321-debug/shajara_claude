// Admin → Sozlamalar → Zahira nusxalar
// Avtomatik (har 24 soatda Telegramga) zahira holati, qo'lda zahira olish, yuklab olish va tiklash.
import { useEffect, useRef, useState, useCallback } from 'react'
import toast from 'react-hot-toast'
import { getBackupStatus, runBackupNow, exportBackup, importBackup, previewBackup, getRestoreJob } from '../../api/persons'
import { fs, C, useChartTheme } from '../../components/charts/ChartKit'
import { fmtDateTime } from '../../utils/date'

const NL2 = String.fromCharCode(10, 10)

/** Serverdan kelgan xatoni o'qiladigan matnga aylantiradi (holat kodi bilan). */
function backupError(err, fallback) {
  const st = err?.response?.status
  const data = err?.response?.data
  if (!err?.response) {
    return 'Serverga ulanib bo' + String.fromCharCode(39) + 'lmadi. Fayl katta bo' + String.fromCharCode(39) +
      'lsa internet uzilib qolgan bo' + String.fromCharCode(39) + 'lishi mumkin — qaytadan urinib ko' +
      String.fromCharCode(39) + 'ring.'
  }
  if (st === 413) return 'Fayl server qabul qiladigan hajmdan katta (413).'
  if (st === 401 || st === 403) return 'Ruxsat yo' + String.fromCharCode(39) + 'q — admin sifatida qayta kiring.'
  if (st === 504 || st === 502) return 'Server javob bermadi (' + st + '). Fayl katta bo' +
    String.fromCharCode(39) + 'lgani uchun vaqt tugagan bo' + String.fromCharCode(39) +
    'lishi mumkin. Biroz kutib, qaytadan urining.'
  const detail = typeof data === 'string' ? data.slice(0, 200) : (data?.error || data?.detail)
  return detail ? detail + ' (' + st + ')' : fallback + ' (' + st + ')'
}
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
  const [pending, setPending] = useState(null)  // { file, info } — tiklash tasdiqlanishini kutmoqda
  const [mode, setMode] = useState('merge')     // 'merge' | 'replace'
  const [result, setResult] = useState(null)    // oxirgi tiklash natijasi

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

  /* ── Tiklash: avval ZIP ichini ko'rsatamiz, keyin rejim tanlanadi ── */
  const pickFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.zip')) { toast.error('ZIP fayl yuklang'); return }
    setBusy('preview')
    const id = toast.loading('🔍 ZIP yuborilmoqda…')
    try {
      const r = await previewBackup(file, e => {
        if (!e.total) return
        const pct = Math.round((e.loaded / e.total) * 100)
        toast.loading(pct < 100
          ? `📤 Fayl yuborilmoqda — ${pct}%`
          : '🔍 Server ZIP ni tekshirmoqda…', { id })
      })
      toast.dismiss(id)
      setPending({ file, info: r.data })
      setMode('merge')
    } catch (er) {
      toast.error(backupError(er, "ZIP ni o'qib bo'lmadi"), { id })
    } finally { setBusy(null) }
  }

  /** Fon rejimidagi tiklash tugashini kutadi va qadamlarni ko'rsatadi. */
  const waitForJob = (jobId, toastId) => new Promise((resolve, reject) => {
    const started = Date.now()
    let misses = 0

    const tick = async () => {
      try {
        const { data: st } = await getRestoreJob(jobId)
        misses = 0
        if (st.state === 'done') return resolve(st.result)
        if (st.state === 'error') return reject(new Error(st.error || 'Tiklashda xato'))

        const sec = st.elapsed ?? Math.round((Date.now() - started) / 1000)
        const dur = sec < 60 ? `${sec} soniya` : `${Math.floor(sec / 60)} daq ${sec % 60} s`
        const count = st.total ? ` — ${st.done}/${st.total}` : ''
        toast.loading(`${st.step || 'Tiklanmoqda'}${count} · ${dur}`, { id: toastId })
        setTimeout(tick, 2000)
      } catch (e) {
        // 404 — yozuv topilmadi. Server qayta ishga tushgan bo'lishi mumkin,
        // bir necha marta qayta so'raymiz, shundan keyin aytamiz.
        if (e?.response?.status === 404 && ++misses >= 3) {
          return reject(new Error(
            "Tiklash holati yo'qoldi — server qayta ishga tushgan bo'lishi mumkin. " +
            "Sahifani yangilab, nima tiklanganini tekshiring; kerak bo'lsa " +
            'qaytadan yuklang (tiklangan rasmlar qayta yozilmaydi).'))
        }
        if (Date.now() - started > 25 * 60 * 1000) return reject(e)
        setTimeout(tick, 4000)
      }
    }
    setTimeout(tick, 1500)
  })

  const doRestore = async () => {
    if (!pending) return
    const { file } = pending
    if (mode === 'replace') {
      const ok = await toast.confirm({
        title: "TO\'LIQ ALMASHTIRISH",
        danger: true,
        message: 'Bazadagi hozirgi barcha shaxslar, oilalar, eslatmalar, taklifnomalar va '
          + 'havolalar O\'CHIRILADI va ZIP dagi holat bilan almashtiriladi.' + NL2
          + 'Bu amalni qaytarib bo\'lmaydi.',
        confirmLabel: 'Ha, almashtirilsin',
      })
      if (!ok) return
    }
    setBusy('restore')
    const id = toast.loading(mode === 'replace' ? '♻️ Almashtirilmoqda...' : '♻️ Tiklanmoqda...')
    try {
      const r = await importBackup(file, mode, e => {
        if (!e.total) return
        const pct = Math.round((e.loaded / e.total) * 100)
        toast.loading(pct < 100
          ? `📤 Fayl yuborilmoqda — ${pct}%`
          : 'Server faylni qabul qildi…', { id })
      })

      // Server tiklashni fon rejimida bajaradi — holatini so'rab turamiz
      const job = r.data?.job
      let d = r.data
      if (job) {
        d = await waitForJob(job, id)
      }
      setResult(d)
      setPending(null)
      toast.success(
        mode === 'replace'
          ? `Almashtirildi: bazada ${d.persons} shaxs, ${d.rows_written} yozuv yozildi.`
          : `Tiklandi: ${d.persons_created} yangi shaxs, ${d.families_created} oila, ${d.reminders_created} eslatma.`,
        { id, duration: 8000 })
      load()
    } catch (er) {
      toast.error(er?.response ? backupError(er, 'Tiklashda xato') : (er?.message || 'Tiklashda xato'),
        { id, duration: 14000 })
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
          {busy === 'restore' || busy === 'preview' ? '⏳' : '♻️'} ZIP dan tiklash
        </button>
        <input ref={fileRef} type="file" accept=".zip" style={{ display: 'none' }} onChange={pickFile} />
      </div>

      {/* ── Tiklashni tasdiqlash: ZIP ichidagi ma'lumotlar ── */}
      {pending && (
        <div style={{ ...card, borderColor: C.accent }}>
          <div style={{ fontSize: fs(16), fontWeight: 900, color: t.text, marginBottom: 4 }}>
            🔍 ZIP ichida nima bor
          </div>
          <div style={{ fontSize: fs(13), color: t.muted, marginBottom: 12, wordBreak: 'break-all' }}>
            {pending.file.name} · {(pending.file.size / 1048576).toFixed(2)} MB
            {pending.info.created_at && <> · olingan: {fmtDateTime(pending.info.created_at)}</>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 10 }}>
            {[
              ['👥', 'Shaxs', pending.info.persons],
              ['💍', 'Oila', pending.info.families],
              ['⏰', 'Eslatma', pending.info.reminders],
              ['🔑', 'Hisob', pending.info.users],
              ['🖼️', 'Rasm', pending.info.photos],
            ].map(([ic, label, v]) => (
              <div key={label} style={{ background: t.sunken, borderRadius: 12, padding: '10px 12px' }}>
                <div style={{ fontSize: fs(20), fontWeight: 900, color: t.text }}>{ic} {v ?? 0}</div>
                <div style={{ fontSize: fs(12.5), color: t.muted, fontWeight: 600 }}>{label}</div>
              </div>
            ))}
          </div>

          <div style={{
            marginTop: 12, padding: '10px 13px', borderRadius: 12, fontSize: fs(13), lineHeight: 1.55,
            background: pending.info.full ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)',
            border: `1px solid ${pending.info.full ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.35)'}`,
            color: t.text,
          }}>
            {pending.info.full
              ? "✅ To'liq zahira (format 3): barcha jadvallar, hisoblar, bog'lanishlar va ID lar saqlangan — baza aynan shu holatga qaytadi."
              : "⚠️ Eski format (2): faqat shaxslar, oilalar va eslatmalar bor. Hisoblar, taklifnomalar va bog'lanishlar tiklanmaydi."}
          </div>

          {/* Rejim tanlash */}
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { v: 'merge', ic: '➕', title: "Qo'shish (xavfsiz)",
                desc: "Bazadagi ma'lumotlar o'chirilmaydi, yetishmayotganlari qo'shiladi. Yozuvlar ID bo'yicha solishtiriladi — nusxa BOSHQA bazadan olingan bo'lsa, aniq natija uchun 'To'liq almashtirish'ni tanlang." },
              { v: 'replace', ic: '🔄', title: "To'liq almashtirish",
                desc: "Hozirgi shajara butunlay o'chiriladi va ZIP dagi holat tiklanadi. Hisobingiz saqlanadi." },
            ].map(o => (
              <button key={o.v} type="button" onClick={() => setMode(o.v)} style={{
                textAlign: 'left', padding: '11px 13px', borderRadius: 12, cursor: 'pointer',
                border: `1.5px solid ${mode === o.v ? (o.v === 'replace' ? '#ef4444' : C.alive) : t.border}`,
                background: mode === o.v ? (o.v === 'replace' ? 'rgba(239,68,68,0.10)' : 'rgba(16,185,129,0.10)') : t.sunken,
                color: t.text,
              }}>
                <div style={{ fontSize: fs(14), fontWeight: 800 }}>
                  {mode === o.v ? '◉' : '○'} {o.ic} {o.title}
                </div>
                <div style={{ fontSize: fs(12.5), color: t.muted, marginTop: 3, lineHeight: 1.5 }}>{o.desc}</div>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <button onClick={() => setPending(null)} disabled={busy === 'restore'} style={{
              padding: '12px 18px', borderRadius: 12, cursor: 'pointer', flex: '1 1 140px',
              border: `1.5px solid ${t.border}`, background: 'transparent', color: t.muted,
              fontSize: fs(14), fontWeight: 800,
            }}>Bekor qilish</button>
            <button onClick={doRestore} disabled={busy === 'restore'}
              style={btn(mode === 'replace'
                ? 'linear-gradient(135deg,#dc2626,#b91c1c)'
                : 'linear-gradient(135deg,#059669,#047857)', busy === 'restore')}>
              {busy === 'restore' ? '⏳ Bajarilmoqda...' : (mode === 'replace' ? '🔄 Almashtirish' : "➕ Qo'shib tiklash")}
            </button>
          </div>
        </div>
      )}

      {/* Oxirgi tiklash natijasi */}
      {result && (
        <div style={{ ...card, borderColor: C.alive }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{ flex: 1, fontSize: fs(16), fontWeight: 900, color: t.text }}>✅ Tiklash yakunlandi</div>
            <button onClick={() => setResult(null)} style={{
              border: 'none', background: 'transparent', color: t.muted, cursor: 'pointer', fontSize: fs(18),
            }}>×</button>
          </div>
          <div style={{ fontSize: fs(13.5), color: t.muted, lineHeight: 1.7 }}>
            Rejim: <b style={{ color: t.text }}>{result.mode === 'replace' ? "to'liq almashtirish" : "qo'shish"}</b> ·
            format {result.format} · bazada <b style={{ color: t.text }}>{result.persons}</b> shaxs
            {result.rows_written != null && <> · yozilgan {result.rows_written}</>}
            {result.rows_updated ? <> · yangilangan {result.rows_updated}</> : null}
          </div>
          {result.counts && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {Object.entries(result.counts).map(([k, v]) => (
                <span key={k} style={{
                  fontSize: fs(12), fontWeight: 700, padding: '4px 10px', borderRadius: 99,
                  background: t.sunken, color: t.muted,
                }}>{k.split('.').pop()}: {v}</span>
              ))}
            </div>
          )}
        </div>
      )}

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
