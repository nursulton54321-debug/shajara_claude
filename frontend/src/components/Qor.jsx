/**
 * Qor yog'ishi — butun sayt ustidagi bitta canvas (bosishlarni to'smaydi).
 *
 * Qor kartalar, tugmalar va shajara tugunlarining ustki chetiga to'planadi.
 * Yuzalar sahifadan o'zi topiladi: inline `border-radius` li, fonli va usti
 * ochiq elementlar, shuningdek `data-qor` belgilanganlar. Uyum elementga
 * bog'langan, shuning uchun sahifa surilsa u bilan birga siljiydi.
 */
import { useEffect, useRef } from 'react'
import useQorStore from '../store/qorStore'
import useThemeStore from '../store/themeStore'
import { QADAM, burchak, chegaralar, supur, tushir, yoyil } from '../utils/qor'

const YUZA = '[style*="border-radius"], .pg-card, .shell-mobile-nav, [data-qor]'
const YUZA_SONI = 40
const TARQOQ_CHEK = 240
const TA = Math.PI * 2
const tasodif = (a, b) => a + Math.random() * (b - a)

/* ── Donalar rasmi bir marta tayyorlanadi, keyin faqat nusxalanadi ── */
function rasm(chiz) {
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const g = c.getContext('2d')
  g.translate(48, 48)
  chiz(g)
  return c
}

function donalar(qorongi) {
  const oq = qorongi ? '255,255,255' : '132,165,212'
  const nuqta = rasm(g => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 46)
    gr.addColorStop(0, `rgba(${oq},1)`)
    gr.addColorStop(0.4, `rgba(${oq},.9)`)
    gr.addColorStop(1, `rgba(${oq},0)`)
    g.fillStyle = gr
    g.fillRect(-48, -48, 96, 96)
  })
  // Olti qirrali kristallar: shoxchalar joyi va uzunligi har xil
  const kristall = shoxlar => rasm(g => {
    g.strokeStyle = `rgba(${oq},.95)`
    g.lineCap = 'round'
    if (qorongi) { g.shadowColor = 'rgba(190,215,255,.9)'; g.shadowBlur = 6 }
    for (let k = 0; k < 6; k++) {
      g.rotate(TA / 6)
      g.lineWidth = 4.5
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -42); g.stroke()
      g.lineWidth = 3.2
      for (const [y, u] of shoxlar) {
        g.beginPath()
        g.moveTo(-u, -y - u * 0.75); g.lineTo(0, -y); g.lineTo(u, -y - u * 0.75)
        g.stroke()
      }
    }
  })
  return { nuqta, kristallar: [
    kristall([[14, 9], [26, 11]]),
    kristall([[10, 13], [30, 8]]),
    kristall([[20, 15]]),
  ] }
}

/* ── Bitta dona: mayda (uzoq) — ko'p, yirik kristall va xira yaqin dona — kam ── */
function yangiDona(W, y) {
  const tur = Math.random()
  const d = { x: tasodif(-40, W + 40), y, vx: 0, faza: Math.random() * TA, tebranish: tasodif(6, 24), chastota: tasodif(0.5, 1.5) }
  if (tur < 0.05)      Object.assign(d, { r: tasodif(8, 13), shakl: -1, alfa: 0.2, qonadi: false })
  else if (tur < 0.24) Object.assign(d, { r: tasodif(4.5, 9), shakl: Math.floor(Math.random() * 3), alfa: 0.9, qonadi: true })
  else {
    const r = 1 + 4 * Math.random() ** 1.8
    Object.assign(d, { r, shakl: -1, alfa: 0.45 + Math.min(0.45, r * 0.13), qonadi: true })
  }
  d.tushish = 24 + 25 * Math.sqrt(d.r)
  d.vy = d.tushish
  d.burch = Math.random() * TA
  d.aylanish = tasodif(-0.9, 0.9)
  return d
}

function boshla(canvas) {
  const ctx = canvas.getContext('2d')
  let uyumlar = new WeakMap()     // element → uyum; ko'rinmay qolsa ham saqlanadi
  const uslublar = new WeakMap()  // element → { fonli, r, qirquvchi }
  const yerUyumi = { el: null }
  const sich = { x: -1e4, y: -1e4, vx: 0, vy: 0, vaqt: 0, ox: null, oy: 0 }
  let W = 0, H = 0, qorongi = null, rasmlar = null
  let yuzalar = [], dona = [], sifat = 1, tarqoq = []
  let kadr = 0, oldingi = 0, soat = 0, ortacha = 16, kochki = 0, pin = false

  function olcham() {
    W = window.innerWidth; H = window.innerHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    canvas._dpr = dpr
  }
  const kerakli = () => Math.round(Math.min(260, Math.max(70, W * H / 5000)) * sifat)

  /* ── Yuzalarni topish ── */
  function uslub(el) {
    const bor = uslublar.get(el)
    if (bor) return bor
    const s = getComputedStyle(el)
    const shaffof = /^(transparent|rgba\(.*, ?0(\.0\d*)?\))$/.test(s.backgroundColor)
    let q = el.parentElement
    while (q && q !== document.body && getComputedStyle(q).overflow === 'visible') q = q.parentElement
    const u = {
      fonli: !shaffof || s.backgroundImage !== 'none' || parseFloat(s.borderTopWidth) > 0,
      r: parseFloat(s.borderTopLeftRadius) || 0,
      qirquvchi: q && q !== document.body ? q : null,
    }
    uslublar.set(el, u)
    return u
  }
  const ochiqmi = (el, x, y) => {
    const u = document.elementFromPoint(x, y)
    return !!u && el.contains(u)
  }
  function uyumOl(el, w, h, r) {
    let u = uyumlar.get(el)
    if (u && u.w === w && u.b === h) return u
    const eng = Math.min(13, 3 + h * 0.13, 4 + w * 0.035)
    let cheg = chegaralar(w, eng)
    // data-qor-chap: chap chetdagi belgini (farzand raqami) qor yopmasin
    const chap = Number(el.dataset.qorChap) || 0
    if (chap) {
      const ichki = chegaralar(w - chap, eng)
      cheg = new Float32Array(cheg.length)
      cheg.set(ichki, cheg.length - ichki.length)
    }
    const qor = new Float32Array(cheg.length)
    // O'lcham o'zgarsa yig'ilgan qor yangi kenglikka moslanadi
    if (u) for (let i = 0; i < qor.length; i++) {
      qor[i] = Math.min(cheg[i], u.qor[Math.round(i * (u.qor.length - 1) / (qor.length - 1))])
    }
    u = { el, w, b: h, r, eng, cheg, qor, sigim: cheg.reduce((a, b) => a + b, 0) }
    uyumlar.set(el, u)
    return u
  }

  function izla() {
    pin = !!document.querySelector('.pg-bg')
    const q = pin || useThemeStore.getState().isDark
    if (q !== qorongi) { qorongi = q; rasmlar = donalar(q) }
    const topildi = []
    const elementlar = document.querySelectorAll(YUZA)
    for (let i = 0; i < elementlar.length && i < 1500 && topildi.length < YUZA_SONI; i++) {
      const el = elementlar[i]
      const w = el.offsetWidth, h = el.offsetHeight
      if (!w || w < 90 || h < 30 || el.closest('[data-qorsiz]')) continue
      const b = el.getBoundingClientRect()
      if (b.width < 44 || b.top < 14 || b.top > H - 12 || b.right < 20 || b.left > W - 20) continue
      const s = uslub(el)
      if (!s.fonli || s.r > h * 0.45) continue
      // Ichma-ich qutilarning usti bir joyda bo'lsa, tashqisi yetarli
      if (topildi.some(t => Math.abs(t.top - b.top) < 8 && t.u.el.contains(el))) continue
      const chap = Math.max(b.left, 0), ong = Math.min(b.right, W)
      if (![0.5, 0.25, 0.75].some(k => ochiqmi(el, chap + (ong - chap) * k, b.top + 4))) continue
      topildi.push({ u: uyumOl(el, w, h, s.r), qirquvchi: s.qirquvchi, left: b.left, top: b.top, k: b.width / w, ochiq: true, siljidi: false })
    }
    // Ekran pasti: telefonda uning o'rnida navigatsiya qatori turadi
    if (W >= 768 || pin) {
      if (yerUyumi.w !== W) {
        const n = Math.ceil(W / QADAM) + 1, eski = yerUyumi.qor
        const cheg = new Float32Array(n).fill(11), qor = new Float32Array(n)
        if (eski) qor.set(eski.subarray(0, n))
        Object.assign(yerUyumi, { w: W, r: 0, eng: 11, cheg, qor, sigim: 11 * n, bezak: null })
      }
      topildi.push({ u: yerUyumi, qirquvchi: null, left: 0, top: H, k: 1, ochiq: true, siljidi: false })
    }
    yuzalar = topildi
  }

  /* ── Sichqoncha / barmoq ── */
  function harakat(e) {
    // Barmoqni touchmove kuzatadi: sahifa surila boshlasa pointermove to'xtaydi
    if (e.pointerType === 'touch') return
    joylash(e)
  }
  const barmoq = e => joylash(e.touches[0])
  function joylash(e) {
    const t = performance.now(), dt = Math.max(8, t - sich.vaqt) / 1000
    if (dt < 0.2) {
      const chek = v => Math.max(-1600, Math.min(1600, v))
      sich.vx = sich.vx * 0.5 + chek((e.clientX - sich.x) / dt) * 0.5
      sich.vy = sich.vy * 0.5 + chek((e.clientY - sich.y) / dt) * 0.5
    }
    if (dt >= 0.2 || sich.ox === null) { sich.ox = e.clientX; sich.oy = e.clientY }
    sich.x = e.clientX; sich.y = e.clientY; sich.vaqt = t
  }
  const ketdi = () => { sich.x = sich.y = -1e4; sich.vx = sich.vy = 0; sich.ox = null }

  function sochil(x, y, soni, vx, vy) {
    for (let i = 0; i < soni && tarqoq.length < TARQOQ_CHEK; i++) {
      const d = yangiDona(W, y + tasodif(-5, 3))
      Object.assign(d, { x: x + tasodif(-16, 16), r: tasodif(1, 3.2), shakl: -1, alfa: 0.9, qonadi: Math.random() < 0.6,
        vx: vx * tasodif(0.15, 0.5) + tasodif(-30, 30), vy: vy * 0.25 + tasodif(-50, 10) })
      d.tushish = 60 + 25 * Math.sqrt(d.r)
      tarqoq.push(d)
    }
  }

  /* ── Bir dona uchun bir qadam; false — ekrandan chiqdi yoki yuzaga qo'ndi ── */
  function yur(d, dt, tez, shamol, sezgir) {
    const kuch = Math.min(1, 2.2 * dt)
    d.vx += ((shamol * (0.5 + d.r * 0.12) + Math.sin(soat * d.chastota + d.faza) * d.tebranish) * Math.sqrt(tez) - d.vx) * kuch
    d.vy += (d.tushish * tez - d.vy) * kuch
    if (sezgir) {
      const dx = d.x - sich.x, dy = d.y - sich.y, m = Math.hypot(dx, dy)
      if (m < 150) {
        const f = (1 - m / 150) ** 2
        d.vx += (sich.vx * 2.6 + dx / (m + 1) * 260) * f * dt
        d.vy += (sich.vy * 2.6 + dy / (m + 1) * 260) * f * dt
      }
    }
    const y0 = d.y
    d.x += d.vx * dt; d.y += d.vy * dt; d.burch += d.aylanish * dt
    if (d.y > H + 20 || d.x < -80 || d.x > W + 80) return false
    if (!d.qonadi || d.vy <= 0) return true
    for (const s of yuzalar) {
      if (!s.ochiq || s.siljidi) continue
      const xl = (d.x - s.left) / s.k
      if (xl < 2 || xl > s.u.w - 2) continue
      const sirt = s.top + (burchak(xl, s.u.w, s.u.r) - s.u.qor[Math.round(xl / QADAM)]) * s.k
      if (y0 > sirt || d.y < sirt) continue
      // Bir qismi oldidan o'tib ketadi — pastdagi yuzalarga ham qor yetsin
      if (Math.random() > 0.6) continue
      tushir(s.u.qor, s.u.cheg, xl, d.r * d.r * 4 + 6, 4 + d.r)
      for (let i = 0; i < 6; i++) yoyil(s.u.qor, s.u.cheg, 0.8)
      return false
    }
    return true
  }

  function donaniChiz(d) {
    const o = d.shakl < 0 ? d.r * 2 : d.r * 2.1
    ctx.globalAlpha = d.alfa * (pin ? 1 : 0.85)
    if (d.shakl < 0) return ctx.drawImage(rasmlar.nuqta, d.x - o / 2, d.y - o / 2, o, o)
    const p = canvas._dpr, c = Math.cos(d.burch) * p, s = Math.sin(d.burch) * p
    ctx.setTransform(c, s, -s, c, d.x * p, d.y * p)
    ctx.drawImage(rasmlar.kristallar[d.shakl], -o / 2, -o / 2, o, o)
    ctx.setTransform(p, 0, 0, p, 0, 0)
  }

  function uyumniChiz(s) {
    const { u } = s, { qor, w, r } = u
    let baland = 0
    for (const v of qor) if (v > baland) baland = v
    if (baland < 0.35) return
    ctx.save()
    if (s.qirquvchi) {
      const b = s.qirquvchi.getBoundingClientRect()
      ctx.beginPath(); ctx.rect(b.left, b.top, b.width, b.height); ctx.clip()
    }
    ctx.translate(s.left, s.top); ctx.scale(s.k, s.k)
    if (u.bezak?.q !== qorongi) {
      const g = ctx.createLinearGradient(0, -u.eng, 0, 4)
      g.addColorStop(0, qorongi ? '#ffffff' : '#eef5ff')
      g.addColorStop(1, qorongi ? '#cfdff5' : '#a9c4ea')
      u.bezak = { q: qorongi, g }
    }
    const X = i => Math.min(i * QADAM, w), n = qor.length
    const Y = i => burchak(X(i), w, r) - qor[i]
    ctx.beginPath()
    ctx.moveTo(0, Y(0) + 1)
    for (let i = 0; i < n - 1; i++) ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2)
    ctx.lineTo(X(n - 1), Y(n - 1))
    // Pastki chet yuzaga biroz botadi, qor joyida yotgandek ko'rinadi
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(X(i), burchak(X(i), w, r) + Math.min(1.6, qor[i] * 0.4))
    ctx.closePath()
    ctx.globalAlpha = 0.97
    ctx.fillStyle = u.bezak.g
    ctx.fill()
    ctx.restore()
  }

  function aylan(t) {
    kadr = requestAnimationFrame(aylan)
    const oraliq = t - oldingi
    oldingi = t
    if (oraliq > 500) return                 // yorliq fonda turgan edi
    const dt = Math.min(0.05, oraliq / 1000)
    soat += dt
    // Qurilma ulgurmasa donalar kamayadi
    ortacha += (oraliq - ortacha) * 0.03
    if (ortacha > 30 && sifat > 0.35) { sifat *= 0.8; ortacha = 18 }

    const { tezlik: tez, sichqoncha } = useQorStore.getState()
    const shamol = 13 * Math.sin(soat * 0.13) + 8 * Math.sin(soat * 0.41 + 1)
    const sezgir = sichqoncha && sich.x > -1e3
    const susay = Math.exp(-dt * 5)
    sich.vx *= susay; sich.vy *= susay

    for (const s of yuzalar) {
      if (!s.u.el) continue
      const b = s.u.el.getBoundingClientRect()
      s.siljidi = Math.abs(b.top - s.top) > 1.5 || Math.abs(b.left - s.left) > 1.5
      if (s.siljidi) s.ochiq = b.width > 0 && ochiqmi(s.u.el, Math.max(4, Math.min(W - 4, b.left + b.width / 2)), b.top + 4)
      s.left = b.left; s.top = b.top; s.k = b.width / s.u.w || 1
    }

    // Kursor uyum ustidan o'tsa, qorni supurib ketadi
    const tezligi = Math.hypot(sich.vx, sich.vy)
    if (sezgir && tezligi > 40) for (const s of yuzalar) {
      if (!s.ochiq) continue
      // Tez harakatda kursor kadrlar orasida sakraydi — butun yo'li supuriladi
      const dx = sich.x - sich.ox, dy = sich.y - sich.oy
      const qadamlar = Math.min(60, Math.ceil(Math.hypot(dx, dy) / 14)) || 1
      for (let i = 1; i <= qadamlar; i++) {
        const x = sich.ox + dx * i / qadamlar, y = sich.oy + dy * i / qadamlar
        const xl = (x - s.left) / s.k
        if (xl < -10 || xl > s.u.w + 10 || y < s.top - s.u.eng * s.k - 12 || y > s.top + 14) continue
        const olindi = supur(s.u.qor, xl, 26 / s.k, 2.5)
        if (olindi > 3) sochil(x, s.top - 4, Math.min(6, 1 + olindi / 20), sich.vx, sich.vy)
      }
    }
    if (sich.ox !== null) { sich.ox = sich.x; sich.oy = sich.y }

    // To'lib ketgan uyumdan vaqti-vaqti bilan bir bo'lagi ko'chib tushadi
    kochki += dt
    if (kochki > 1.2 && yuzalar.length) {
      kochki = 0
      const s = yuzalar[Math.floor(Math.random() * yuzalar.length)]
      if (s.ochiq && s.u.qor.reduce((a, b) => a + b, 0) > s.u.sigim * 0.8) {
        const xl = tasodif(0.1, 0.9) * s.u.w
        supur(s.u.qor, xl, tasodif(25, 55), 0.85)
        if (s.u.el) sochil(s.left + xl * s.k, s.top + 6, 14, 0, 60)
      }
    }

    ctx.clearRect(0, 0, W, H)
    for (const s of yuzalar) if (s.ochiq) uyumniChiz(s)

    const soni = kerakli()
    while (dona.length < soni) dona.push(yangiDona(W, -tasodif(10, H * 0.9)))
    if (dona.length > soni) dona.length = soni
    for (let i = 0; i < dona.length; i++) {
      if (!yur(dona[i], dt, tez, shamol, sezgir)) dona[i] = yangiDona(W, -tasodif(10, 60))
      if (dona[i].y > -15) donaniChiz(dona[i])
    }
    tarqoq = tarqoq.filter(d => yur(d, dt, tez, shamol, sezgir))
    tarqoq.forEach(donaniChiz)
    ctx.globalAlpha = 1
  }

  /* ── "Qorni tozalash": hamma uyum birdan to'kiladi ── */
  function tozala() {
    const jami = yuzalar.reduce((a, s) => a + (s.ochiq ? s.u.w * s.k : 0), 0) || 1
    for (const s of yuzalar) {
      const eni = s.u.w * s.k, soni = s.ochiq ? Math.ceil(eni / jami * (TARQOQ_CHEK - tarqoq.length)) : 0
      for (let i = 0; i < soni; i++) {
        const xl = Math.random() * s.u.w
        if (s.u.qor[Math.round(xl / QADAM)] > 1) sochil(s.left + xl * s.k, s.top, 1, 0, 40)
      }
      s.u.qor.fill(0)
    }
    uyumlar = new WeakMap()   // ekrandan tashqaridagi uyumlar ham
    izla()
  }

  olcham(); izla()
  oldingi = performance.now()
  kadr = requestAnimationFrame(aylan)
  const taymer = setInterval(() => { if (!document.hidden) izla() }, 400)
  window.addEventListener('resize', olcham)
  window.addEventListener('pointermove', harakat, { passive: true })
  window.addEventListener('touchmove', barmoq, { passive: true })
  window.addEventListener('touchend', ketdi)
  window.addEventListener('touchcancel', ketdi)
  const obunaniUz = useQorStore.subscribe((s, a) => { if (s.tozalash !== a.tozalash) tozala() })
  document.documentElement.addEventListener('pointerleave', ketdi)
  return () => {
    cancelAnimationFrame(kadr); clearInterval(taymer)
    window.removeEventListener('resize', olcham)
    window.removeEventListener('pointermove', harakat)
    window.removeEventListener('touchmove', barmoq)
    window.removeEventListener('touchend', ketdi)
    window.removeEventListener('touchcancel', ketdi)
    obunaniUz()
    document.documentElement.removeEventListener('pointerleave', ketdi)
  }
}

export default function Qor() {
  const yoqilgan = useQorStore(s => s.yoqilgan)
  const ref = useRef(null)
  useEffect(() => { if (yoqilgan) return boshla(ref.current) }, [yoqilgan])
  if (!yoqilgan) return null
  return (
    <>
      <style>{'@media print { .qor-parda { display: none } }'}</style>
      <canvas ref={ref} className="qor-parda" data-testid="qor" aria-hidden="true" style={{
        position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 1000000, pointerEvents: 'none',
      }} />
    </>
  )
}
