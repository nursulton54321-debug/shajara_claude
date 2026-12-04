import axios from 'axios'

const api = axios.create({ baseURL: (import.meta.env.VITE_API_URL || '') + '/api' })

// ── sessionStorage → localStorage migration (bir martalik) ────
;(function migrateRefresh() {
  const old = sessionStorage.getItem('refresh')
  if (old && !localStorage.getItem('refresh')) {
    localStorage.setItem('refresh', old)
  }
  if (old) sessionStorage.removeItem('refresh')
})()

// ── Auth token ─────────────────────────────────────────────────
// api.defaults.headers.Authorization login paytida o'rnatiladi (authStore).
// Token faqat in-memory — localStorage da saqlanmaydi.
api.interceptors.request.use((config) => {
  if (config.headers.Authorization || api.defaults.headers.Authorization) return config
  return config
})

// ── 401 → token refresh (queue pattern) ──────────────────────
// Bir vaqtda bir nechta so'rov 401 olganda, barchasi navbatga qo'shiladi
// va refresh muvaffaqiyatli bo'lgandan keyin hammasi qayta yuboriladi.
let _refreshing = false
let _failedQueue = []

function _processQueue(error, token = null) {
  _failedQueue.forEach(({ resolve, reject, config }) => {
    if (error) {
      reject(error)
    } else {
      config.headers = config.headers || {}
      config.headers.Authorization = `Bearer ${token}`
      resolve(api(config))
    }
  })
  _failedQueue = []
}

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const status = error.response?.status
    const isRefreshEndpoint = error.config?.url?.includes('/auth/refresh/')

    if (status === 401 && !isRefreshEndpoint) {
      if (_refreshing) {
        // Refresh davom etmoqda — navbatga qo'shamiz
        return new Promise((resolve, reject) => {
          _failedQueue.push({ resolve, reject, config: error.config })
        })
      }

      const refresh = localStorage.getItem('refresh') || sessionStorage.getItem('refresh')
      if (refresh) {
        _refreshing = true
        try {
          const res = await api.post('/auth/refresh/', { refresh })
          const newToken = res.data.access

          const stored = JSON.parse(localStorage.getItem('auth') || '{}')
          if (stored.state) {
            stored.state.token = newToken
            localStorage.setItem('auth', JSON.stringify(stored))
          }
          api.defaults.headers.Authorization = `Bearer ${newToken}`

          _processQueue(null, newToken)
          _refreshing = false

          error.config.headers = error.config.headers || {}
          error.config.headers.Authorization = `Bearer ${newToken}`
          return api(error.config)
        } catch (refreshError) {
          _processQueue(refreshError, null)
          _refreshing = false
          localStorage.removeItem('refresh')
          sessionStorage.removeItem('refresh')
          localStorage.removeItem('auth')
          delete api.defaults.headers.Authorization
          window.dispatchEvent(new Event('auth-expired'))
        }
      }
    }

    // Server uyquga ketgan / vaqtincha javob bermayapti.
    // Render bepul tarifida servis faoliyatsizlikdan keyin o'chadi va birinchi
    // so'rov 502/503/504 yoki umuman javobsiz qaytadi. Shunday holatda
    // o'qish so'rovlarini bir necha marta qayta urinib ko'ramiz.
    const cfg = error.config || {}
    const st = error.response?.status
    const method = (cfg.method || 'get').toLowerCase()
    const retriable = !error.response || st === 502 || st === 503 || st === 504
    const safeMethod = method === 'get' || method === 'head'

    if (retriable && safeMethod && !isRefreshEndpoint) {
      cfg.__retry = (cfg.__retry || 0) + 1
      if (cfg.__retry <= 3) {
        if (cfg.__retry === 1) {
          import('react-hot-toast').then(({ default: t }) =>
            t.loading('Server uyg\'onmoqda, biroz kuting…', { id: 'wakeup' }))
        }
        await new Promise(r => setTimeout(r, cfg.__retry * 2500))
        return api(cfg)
      }
      import('react-hot-toast').then(({ default: t }) => {
        t.dismiss('wakeup')
        t.error('Serverga ulanib bo\'lmadi. Internetni tekshirib, qaytadan urinib ko\'ring.')
      })
      return Promise.reject(error)
    }
    if (cfg.__retry) {
      import('react-hot-toast').then(({ default: t }) => t.dismiss('wakeup'))
    }

    // Server ichki xatosi
    if (st >= 500) {
      import('react-hot-toast').then(({ default: t }) =>
        t.error(`Server xatosi (${st}). Iltimos, keyinroq urinib ko\'ring.`))
    }

    return Promise.reject(error)
  }
)

// ── In-flight GET deduplication ───────────────────────────────
const _inFlight = new Map()

const _rawGet = api.get.bind(api)
api.get = function cachedGet(url, config) {
  const key = url + '\x00' + JSON.stringify((config || {}).params || null)

  if (_inFlight.has(key)) return _inFlight.get(key)

  const req = _rawGet(url, config).finally(() => _inFlight.delete(key))
  _inFlight.set(key, req)
  return req
}

// Cache invalidation — yozish/o'chirish operatsiyalaridan keyin
export function invalidateCache() {
  _inFlight.clear()
}

export default api
