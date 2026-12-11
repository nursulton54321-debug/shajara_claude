// ── Bo'sh daraxt ekrani va iqtiboslar ────────────────────────────
//
// Hali birorta shaxs qo'shilmaganda ko'rinadigan sahifa.

// ── TreeEmptyState ─────────────────────────────────────────────
export function TreeEmptyState({ navigate, isDark }) {
  const steps = [
    { icon: '➕', label: "Shaxs qo'shish", desc: "Birinchi a'zoni bazaga kiriting", to: '/persons/add', color: '#10b981' },
    { icon: '🔗', label: "Ota-ona bog'lash", desc: "Oila aloqalarini yarating", to: '/relationship', color: '#6366f1' },
    { icon: '🌳', label: "Daraxtni ko'rish", desc: "Shajara chiroyli ko'rinishda", to: null, color: '#f59e0b' },
  ]
  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: 10,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: isDark
        ? 'linear-gradient(150deg,#1e1b4b 0%,#1e1433 50%,#1e1428 100%)'
        : 'linear-gradient(150deg,#eef2ff 0%,#f5f0ff 50%,#fdf4ff 100%)',
    }}>
      <div style={{ textAlign: 'center', maxWidth: 480, padding: '0 24px' }}>
        {/* Animated illustration */}
        <div style={{
          fontSize: 'calc(80px * var(--fs, 1))', marginBottom: 8,
          animation: 'emptyFloat 3s ease-in-out infinite',
          display: 'inline-block',
        }}>🌱</div>

        <h2 style={{
          fontSize: 'calc(26px * var(--fs, 1))', fontWeight: 900, margin: '0 0 10px',
          color: isDark ? '#f1f5f9' : '#1e293b',
        }}>Shajara hali bo'sh</h2>

        <p style={{
          fontSize: 'calc(15px * var(--fs, 1))', color: isDark ? '#94a3b8' : '#64748b',
          marginBottom: 32, lineHeight: 1.6,
        }}>
          Oila daraxtingizni boshlash uchun birinchi a'zoni qo'shing.<br/>
          Bu faqat bir necha daqiqa oladi!
        </p>

        {/* Steps */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 28, justifyContent: 'center' }}>
          {steps.map((s, i) => (
            <div key={i} style={{
              flex: 1, padding: '16px 10px', borderRadius: 16,
              background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.85)',
              border: `1.5px solid ${s.color}30`,
              backdropFilter: 'blur(8px)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
            }}>
              <div style={{
                width: 42, height: 42, borderRadius: 12, fontSize: 'calc(20px * var(--fs, 1))',
                background: `${s.color}18`,
                border: `1.5px solid ${s.color}40`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>{s.icon}</div>
              <div style={{ fontSize: 'calc(12px * var(--fs, 1))', fontWeight: 800, color: isDark ? '#e2e8f0' : '#1e293b' }}>{s.label}</div>
              <div style={{ fontSize: 'calc(11px * var(--fs, 1))', color: isDark ? '#64748b' : '#94a3b8', lineHeight: 1.4 }}>{s.desc}</div>
              <div style={{
                width: 20, height: 20, borderRadius: '50%', fontSize: 'calc(11px * var(--fs, 1))', fontWeight: 900,
                background: s.color, color: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>{i + 1}</div>
            </div>
          ))}
        </div>

        {/* CTA */}
        <button
          onClick={() => navigate('/persons/add')}
          style={{
            padding: '14px 36px', borderRadius: 16, border: 'none', cursor: 'pointer',
            background: 'linear-gradient(135deg,#6366f1,#7c3aed)',
            color: 'white', fontSize: 'calc(16px * var(--fs, 1))', fontWeight: 800,
            boxShadow: '0 8px 28px rgba(99,102,241,0.45)',
            transition: 'all 0.2s',
          }}
          onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = '0 14px 36px rgba(99,102,241,0.55)' }}
          onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 8px 28px rgba(99,102,241,0.45)' }}
        >
          ➕ Birinchi a'zoni qo'shish
        </button>

        <div style={{ marginTop: 14, fontSize: 'calc(12px * var(--fs, 1))', color: isDark ? '#64748b' : '#94a3b8' }}>
          Yoki <span
            style={{ color: '#6366f1', fontWeight: 700, cursor: 'pointer' }}
            onClick={() => navigate('/persons')}
          >shaxslar ro'yxatini</span> ko'ring
        </div>
      </div>

      <style>{`
        @keyframes emptyFloat {
          0%,100% { transform: translateY(0px) }
          50%      { transform: translateY(-12px) }
        }
      `}</style>
    </div>
  )
}

// ── Donolar gapi ──────────────────────────────────────────────
export const FAMILY_QUOTES = [
  { text: "Ildiz chuqur bo'lsa — daraxt baland o'sar.",            author: "Xalq naqlı" },
  { text: "Ajdodlarni bilmagan — o'z yo'lini bilmaydi.",           author: "Sharq hikmati" },
  { text: "Oila — insonning birinchi maktabi.",                     author: "V. Gyugo" },
  { text: "Nasabni bilmoq — o'zligini bilmoqdir.",                  author: "Alisher Navoiy" },
  { text: "Kelajakni qurayotganlar o'tmishini biladi.",             author: "Konfutsiy" },
  { text: "Shajara — xotira emas, tiriklarning hayoti.",            author: "Xalq naqlı" },
  { text: "Ota-boboni ulug'lagan — o'z farzandini tarbiyalagan.",  author: "Sharq hikmatı" },
  { text: "Avlodlar zanjiri uzilmasa — millat abadiy.",             author: "Milliy maqol" },
  { text: "Ildizlarini yodda tutgan daraxt bo'ron ura olmaydi.",    author: "Afrika naqlı" },
  { text: "Oila tarixi — xalq tarixining ko'zgusi.",                author: "Tarixchi" },
  { text: "Yaxshi ot — meros, yaxshi ism — boylik.",                author: "O'zbek naqlı" },
  { text: "Bobo yo'lidan borgan — adashmas.",                       author: "Sharq hikmatı" },
  { text: "Sulolangni bilmasang — kelajaging noma'lum.",            author: "Xalq naqlı" },
  { text: "Oilani sevgan — dunyoni sevgan.",                        author: "Buyuk Britaniya naqlı" },
  { text: "Shajara — o'lganlarning tirik hujjati.",                 author: "Tarixchi" },
]
