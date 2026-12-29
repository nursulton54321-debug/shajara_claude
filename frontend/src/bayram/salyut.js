/** Mushakbozlik. Uchqun yo'q paytda kadr chizilmaydi, ya'ni protsessorni band qilmaydi. */
const RANGLAR = [[348, 95], [45, 100], [150, 85], [205, 100], [285, 90], [22, 100]]
const tasodif = (a, b) => a + Math.random() * (b - a)

export function salyutYarat(canvas) {
  const ctx = canvas.getContext('2d')
  let raketalar = [], uchqun = [], kadr = 0, oldingi = 0, W = 0, H = 0

  function olcham() {
    const p = Math.min(window.devicePixelRatio || 1, 1.5)
    W = window.innerWidth; H = window.innerHeight
    canvas.width = Math.round(W * p); canvas.height = Math.round(H * p)
    ctx.setTransform(p, 0, 0, p, 0, 0)
  }

  function portla({ x, y, kuch }) {
    const [rang, t] = RANGLAR[Math.floor(Math.random() * RANGLAR.length)]
    const ikkinchi = RANGLAR[Math.floor(Math.random() * RANGLAR.length)][0]
    const tur = Math.random()      // halqa | oltin tol | oddiy shar
    const soni = Math.round((tur < 0.2 ? 44 : 84) * Math.min(1, W / 900 + 0.35))
    for (let i = 0; i < soni; i++) {
      const b = i / soni * Math.PI * 2 + tasodif(-0.04, 0.04)
      const v = kuch * (tur < 0.2 ? 1 : Math.sqrt(Math.random()) * 1.1)
      const tol = tur > 0.75
      uchqun.push({
        x, y, iz: [], vx: Math.cos(b) * v, vy: Math.sin(b) * v,
        umr: tol ? tasodif(1.7, 2.6) : tasodif(0.9, 1.7), yosh: 0,
        ogir: tol ? 95 : 62, rang: tol ? 42 : i % 3 ? rang : ikkinchi, t: tol ? 90 : t,
      })
    }
  }

  function aylan(vaqt) {
    const dt = Math.min(0.04, (vaqt - oldingi) / 1000); oldingi = vaqt
    ctx.clearRect(0, 0, W, H)
    ctx.lineCap = 'round'
    raketalar = raketalar.filter(r => {
      r.vy += 330 * dt; r.x += r.vx * dt; r.y += r.vy * dt
      const g = ctx.createLinearGradient(r.x, r.y, r.x - r.vx * 0.09, r.y - r.vy * 0.09)
      g.addColorStop(0, 'rgba(255,236,190,.95)'); g.addColorStop(1, 'rgba(255,170,70,0)')
      ctx.strokeStyle = g; ctx.lineWidth = 2.2
      ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - r.vx * 0.09, r.y - r.vy * 0.09); ctx.stroke()
      if (r.vy < -45) return true
      portla(r)
      return false
    })
    uchqun = uchqun.filter(u => {
      u.yosh += dt
      if (u.yosh >= u.umr) return false
      const s = Math.exp(-1.7 * dt)
      u.vx *= s; u.vy = u.vy * s + u.ogir * dt
      u.iz.push(u.x, u.y); if (u.iz.length > 14) u.iz.splice(0, 2)
      u.x += u.vx * dt; u.y += u.vy * dt
      const q = 1 - u.yosh / u.umr
      // So'nish oldidan miltillaydi
      const a = q < 0.35 && Math.random() < 0.4 ? q * 0.4 : Math.min(1, q * 1.5)
      ctx.strokeStyle = `hsla(${u.rang},${u.t}%,${58 + 26 * q * q}%,${a})`
      ctx.lineWidth = 0.8 + 1.5 * q
      ctx.beginPath(); ctx.moveTo(u.iz[0], u.iz[1])
      for (let i = 2; i < u.iz.length; i += 2) ctx.lineTo(u.iz[i], u.iz[i + 1])
      ctx.lineTo(u.x, u.y); ctx.stroke()
      return true
    })
    kadr = raketalar.length || uchqun.length ? requestAnimationFrame(aylan) : 0
  }

  /** Raketa pastdan ko'tarilib, (x, y) atrofida portlaydi; ulushlar 0..1. */
  function ot(xu = tasodif(0.12, 0.88), yu = tasodif(0.12, 0.38)) {
    if (document.hidden || raketalar.length > 8) return
    const y0 = H + 5, bal = y0 - yu * H
    raketalar.push({ x: xu * W, y: y0, vx: tasodif(-25, 25), vy: -Math.sqrt(2 * 330 * bal + 45 * 45), kuch: tasodif(190, 300) * Math.min(1, W / 1100 + 0.4) })
    if (!kadr) { oldingi = performance.now(); kadr = requestAnimationFrame(aylan) }
  }

  olcham()
  window.addEventListener('resize', olcham)
  return { ot, toxta() { cancelAnimationFrame(kadr); window.removeEventListener('resize', olcham) } }
}
