/**
 * Kirish sahifasining jonli orqa foni — o'sib boruvchi shajara.
 *
 * Har safar sahifa ochilganda daraxt noldan o'sadi: tanadan shoxlar chiqadi,
 * uchlarida "avlod" nuqtalari yonadi, keyin ildizdan barglar tomon yorug'lik
 * to'lqinlari yuguradi — avloddan avlodga o'tayotgan davomiylik.
 * Sichqoncha harakatiga qarab butun manzara sekin og'adi (parallaks).
 *
 * memo: props yo'q — ota komponent qayta chizilganda animatsiya uzilmaydi.
 */
import { memo, useEffect, useRef } from 'react'

const MAX_DEPTH = 5
const GROW_MS = 520          // bitta shox qancha vaqtda o'sadi
const STEP_MS = 190          // keyingi bo'g'in kechikishi

export default memo(function AncestryCanvas() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

    let W = 0, H = 0, dpr = 1
    let branches = []
    let pulses = []
    let raf = 0
    let start = performance.now()
    const mouse = { tx: 0, ty: 0, x: 0, y: 0 }

    /* ── Daraxtni yig'ish ── */
    function addBranch(parent, x, y, ang, len, depth) {
      const ex = x + Math.cos(ang) * len
      const ey = y + Math.sin(ang) * len
      const b = {
        x1: x, y1: y, x2: ex, y2: ey, depth,
        delay: depth * STEP_MS + Math.random() * 120,
        children: [],
        seed: Math.random() * Math.PI * 2,
      }
      const idx = branches.push(b) - 1
      if (parent >= 0) branches[parent].children.push(idx)

      if (depth >= MAX_DEPTH || len < 16) return idx
      const kids = depth === 0 ? 3 : (Math.random() < 0.22 ? 3 : 2)
      const spread = 0.46 + Math.random() * 0.22
      for (let i = 0; i < kids; i++) {
        const f = kids === 1 ? 0 : (i / (kids - 1) - 0.5) * 2
        addBranch(idx, ex, ey,
          ang + f * spread + (Math.random() - 0.5) * 0.2,
          len * (0.64 + Math.random() * 0.14),
          depth + 1)
      }
      return idx
    }

    function build() {
      branches = []
      pulses = []
      const trunk = Math.max(90, Math.min(H * 0.3, 260))
      addBranch(-1, W / 2, H * 1.02, -Math.PI / 2, trunk, 0)
      start = performance.now()
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = window.innerWidth
      H = window.innerHeight
      canvas.width = Math.floor(W * dpr)
      canvas.height = Math.floor(H * dpr)
      canvas.style.width = W + 'px'
      canvas.style.height = H + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      build()
    }

    /* ── Yorug'lik to'lqinlari ── */
    function spawnPulse() {
      if (branches.length === 0 || pulses.length > 26) return
      pulses.push({ bi: 0, p: 0, v: 0.011 + Math.random() * 0.009, life: 1 })
    }

    function advance(pulse) {
      const kids = branches[pulse.bi].children
      if (!kids.length) return false
      pulse.bi = kids[(Math.random() * kids.length) | 0]
      pulse.p = 0
      return true
    }

    /* ── Chizish ── */
    function draw(now) {
      const t = now - start
      ctx.clearRect(0, 0, W, H)

      // parallaks — sichqoncha ortidan yumshoq suriladi
      mouse.x += (mouse.tx - mouse.x) * 0.045
      mouse.y += (mouse.ty - mouse.y) * 0.045
      ctx.save()
      ctx.translate(mouse.x * 22, mouse.y * 14)

      ctx.lineCap = 'round'

      for (let i = 0; i < branches.length; i++) {
        const b = branches[i]
        const local = reduce ? GROW_MS : t - b.delay
        if (local <= 0) continue
        const g = Math.min(1, local / GROW_MS)
        // yumshoq chiqish (easeOutCubic)
        const e = 1 - Math.pow(1 - g, 3)

        // shamolda sekin tebranish — chuqur shoxlar kuchliroq
        const sway = reduce ? 0
          : Math.sin(now / 2600 + b.seed) * b.depth * 0.9
        const x2 = b.x1 + (b.x2 - b.x1) * e + sway
        const y2 = b.y1 + (b.y2 - b.y1) * e

        const fade = 0.1 + (MAX_DEPTH - b.depth) * 0.055
        ctx.strokeStyle = `rgba(${150 - b.depth * 10}, ${140 + b.depth * 12}, 255, ${fade})`
        ctx.lineWidth = Math.max(0.7, 5.4 - b.depth * 0.95)
        ctx.beginPath()
        ctx.moveTo(b.x1, b.y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()

        // uchidagi avlod nuqtasi — o'sib bo'lgach yonadi
        if (g >= 1) {
          const pulseR = 1.8 + (MAX_DEPTH - b.depth) * 0.5
            + (reduce ? 0 : Math.sin(now / 900 + b.seed) * 0.5)
          ctx.beginPath()
          ctx.arc(x2, y2, pulseR, 0, Math.PI * 2)
          ctx.fillStyle = b.depth >= MAX_DEPTH - 1
            ? 'rgba(196,181,253,0.55)'
            : 'rgba(129,140,248,0.4)'
          ctx.shadowColor = 'rgba(139,92,246,0.85)'
          ctx.shadowBlur = 11
          ctx.fill()
          ctx.shadowBlur = 0
        }
      }

      // ildizdan barglarga yuguruvchi yorug'lik
      if (!reduce) {
        for (let i = pulses.length - 1; i >= 0; i--) {
          const pl = pulses[i]
          const b = branches[pl.bi]
          if (!b || t - b.delay < GROW_MS) { pulses.splice(i, 1); continue }
          pl.p += pl.v
          if (pl.p >= 1 && !advance(pl)) { pulses.splice(i, 1); continue }
          const x = b.x1 + (b.x2 - b.x1) * pl.p
          const y = b.y1 + (b.y2 - b.y1) * pl.p
          ctx.beginPath()
          ctx.arc(x, y, 2.4, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(224,231,255,0.95)'
          ctx.shadowColor = 'rgba(165,180,252,1)'
          ctx.shadowBlur = 16
          ctx.fill()
          ctx.shadowBlur = 0
        }
      }

      ctx.restore()
      raf = requestAnimationFrame(draw)
    }

    /* ── Hodisalar ── */
    const onMove = e => {
      mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2
      mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2
    }
    let resizeTimer = 0
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(resize, 180)
    }

    resize()
    window.addEventListener('mousemove', onMove, { passive: true })
    window.addEventListener('resize', onResize)
    const pulseTimer = reduce ? 0 : setInterval(spawnPulse, 620)
    // daraxt to'liq o'sib bo'lgach boshlanadigan qayta tug'ilish
    const rebornTimer = reduce ? 0 : setInterval(build, 42000)
    raf = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(raf)
      clearInterval(pulseTimer)
      clearInterval(rebornTimer)
      clearTimeout(resizeTimer)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <canvas ref={canvasRef} aria-hidden="true" style={{
      position: 'absolute', inset: 0,
      width: '100%', height: '100%',
      pointerEvents: 'none', zIndex: 1,
    }} />
  )
})
