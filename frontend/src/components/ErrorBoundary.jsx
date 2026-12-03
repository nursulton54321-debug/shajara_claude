import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', height: '100vh', gap: 16,
        background: '#0f172a', color: '#f1f5f9',
        fontFamily: 'system-ui, sans-serif',
      }}>
        <div style={{ fontSize: 'calc(48px * var(--fs, 1))' }}>⚠️</div>
        <h2 style={{ fontSize: 'calc(20px * var(--fs, 1))', fontWeight: 700 }}>Kutilmagan xato yuz berdi</h2>
        <p style={{ color: '#94a3b8', fontSize: 'calc(14px * var(--fs, 1))' }}>
          {this.state.error?.message || 'Noma\'lum xato'}
        </p>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '10px 24px', borderRadius: 10, border: 'none',
            background: 'linear-gradient(135deg,#3b82f6,#6366f1)',
            color: 'white', fontWeight: 700, cursor: 'pointer', fontSize: 'calc(14px * var(--fs, 1))',
          }}
        >
          Sahifani yangilash
        </button>
      </div>
    )
  }
}
