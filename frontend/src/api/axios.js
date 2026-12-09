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


// ── Uyquga ketgan serverni uyg'otish ──────────────────────────
// Bir vaqtda nechta so'rov qulasa ham, uyg'otish bitta marta ketadi
// va hamma shuni kutadi — shuning uchun ketma-ket 5 ta xato oynasi chiqmaydi.
const API_ROOT = (import.meta.env.VITE_API_URL || '') + '/api'
let _waking = null

const toastApi = () => import('react-hot-toast').then(m => m.default)
const notify = (kind, text) => toastApi().then(t => t[kind](text, { id: `net-${kind}` }))

const serverAsleepText = (repeatable) => repeatable
  ? "Server javob bermayapti. Bir ozdan so'ng qaytadan urinib ko'ring."
  : "Server javob bermadi. Ma'lumot saqlanmagan bo'lishi mumkin — sahifani yangilab, tekshiring."

async function wakeServer() {
  if (_waking) return _waking
  _waking = (async () => {
    const t = await toastApi()
    t.loading("Server uyg'onmoqda, biroz kuting…", { id: 'wakeup' })
    const deadline = Date.now() + 90000
    while (Date.now() < deadline) {
      try {
        await axios.get(`${API_ROOT}/health/`, { timeout: 10000 })
        t.dismiss('wakeup')
        return true
      } catch {
        await new Promise(r => setTimeout(r, 3000))
      }
    }
    t.dismiss('wakeup')
    return false
  })()
  _waking.finally(() => { _waking = null })
  return _waking
}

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
    // Render bepul tarifida servis faoliyatsizlikdan keyin o'chadi va
    // uyg'onishi 30-60 soniya olishi mumkin. Shunday holatda barcha
    // so'rovlar bitta "uyg'otish" jarayonini kutadi va undan keyin
    // qaytadan yuboriladi — foydalanuvchi bitta xabar ko'radi.
    const cfg = error.config || {}
    const st = error.response?.status
    const method = (cfg.method || 'get').toLowerCase()
    const noResponse = !error.response
    const timedOut = error.code === 'ECONNABORTED'
    const asleep = noResponse || st === 502 || st === 503 || st === 504

    // GET/PUT/PATCH/DELETE — HTTP bo'yicha takrorlash xavfsiz.
    // POST ni esa faqat so'rov serverga umuman yetib bormagan bo'lsa
    // takrorlaymiz (ulanish rad etilgan). Vaqt tugashi (timeout) da
    // takrorlamaymiz — server allaqachon qabul qilgan bo'lishi mumkin.
    const repeatable = method !== 'post' || (noResponse && !timedOut)

    if (asleep && !isRefreshEndpoint) {
      cfg.__retry = (cfg.__retry || 0) + 1
      if (cfg.__retry <= 2) {
        const awake = await wakeServer()
        if (awake && repeatable) return api(cfg)
        if (awake) {
          notify('error', "Server uyg'ondi. Amalni qaytadan bajaring.")
          return Promise.reject(error)
        }
      }
      notify('error', serverAsleepText(repeatable))
      return Promise.reject(error)
    }

    // Server ichki xatosi
    if (st >= 500) {
      notify('error', `Serverda ichki xato (${st}). Biroz kutib, qaytadan urinib ko'ring.`)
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
