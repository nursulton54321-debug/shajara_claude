import { parolKuchi } from '../utils/passwordStrength'
import useThemeStore from '../store/themeStore'

/** Parol ostidagi ishonchlilik chizig'i va yozuvi */
export default function ParolKuchi({ parol, shaxsiy }) {
  const { isDark } = useThemeStore()
  const k = parolKuchi(parol, shaxsiy)
  return (
    <div role="status" data-testid="parol-kuchi" style={{ minHeight: k ? undefined : 0 }}>
      {k && (
        <div style={{ marginTop: 6 }}>
          <div aria-hidden="true" style={{ display: 'flex', gap: 4 }}>
            {[0, 1, 2, 3, 4].map(i => (
              <span key={i} style={{
                flex: 1, height: 4, borderRadius: 2, transition: 'background .2s',
                background: i <= k.daraja ? k.rang : (isDark ? '#334155' : '#e2e8f0'),
              }} />
            ))}
          </div>
          <div style={{ marginTop: 4, fontSize: 'calc(11.5px * var(--fs, 1))', color: isDark ? '#94a3b8' : '#64748b' }}>
            Parol: <strong style={{ color: k.rang }}>{k.nom}</strong>
            {k.maslahat && ` · ${k.maslahat}`}
          </div>
        </div>
      )}
    </div>
  )
}
