/** Sahifa bo'lagi yuklanayotganda ko'rinadigan yengil holat. */
export default function RouteFallback() {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 14, minHeight: '60vh', padding: 24, color: 'var(--text-secondary)',
    }}>
      <div style={{
        width: 42, height: 42, borderRadius: '50%',
        border: '3px solid var(--border-subtle)', borderTopColor: 'var(--accent, #6366f1)',
        animation: 'routeSpin .8s linear infinite',
      }} />
      <div style={{ fontSize: 'calc(14px * var(--fs,1))', fontWeight: 600 }}>Yuklanmoqda…</div>
      <style>{`@keyframes routeSpin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
