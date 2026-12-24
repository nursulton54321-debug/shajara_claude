import { yangilanishniKuzat } from './utils/yangilanish'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'
import useDesignStore from './store/designStore'

// Dizayn sozlamalarini ilova ochilishida qo'llash
useDesignStore.getState().init()

// ── 6.3 PWA: Service Worker ro'yxatga olish ──────────────────
yangilanishniKuzat()
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
  <BrowserRouter>
    <App />
    <Toaster />
  </BrowserRouter>
  </ErrorBoundary>
)
