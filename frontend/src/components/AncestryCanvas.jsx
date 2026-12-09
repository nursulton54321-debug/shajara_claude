/**
 * Kirish sahifasining jonli orqa foni — butun ekran bo'ylab o'sadigan shajara.
 *
 * Bu oddiy "daraxt" emas, haqiqiy shajara chizmasi: pastda eng katta avlod
 * (er-xotin juftligi), ulardan yuqoriga tik chiziq, keyin farzandlarni
 * biriktiruvchi gorizontal ko'prik va har bir farzandga tushadigan tarmoq.
 * Avlodlar birin-ketin, pastdan yuqoriga qarab chiziladi; chizilib bo'lgach
 * ajdoddan avlodga tomon yorug'lik to'lqinlari yuguradi.
 *
 * memo: props yo'q — ota komponent qayta chizilganda animatsiya uzilmaydi.
 */
import { memo, useEffect, useRef } from 'react'

const GEN_MS = 760          // bitta avlod qancha vaqtda chiziladi
const GEN_GAP = 430         // keyingi avlod kechikishi
const CYCLE_MS = 34000      // shajara qayta tuziladigan davr

const MALE = '129,180,255'
const FEMALE = '244,143,220'
const LINE = '150,160,255'

export default memo(function AncestryCanvas() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

    let W = 0, H = 0
    let root = null
    let families = []      // tekis ro'yxat — chizish uchun
    let links = []         // ota-ona → farzand yo'llari
    let maxDepth = 4
    let pulses = []
    let raf = 0
    let born = performance.now()
    const mouse = { tx: 0, ty: 0, x: 0, y: 0 }

    /* ── Shajarani tuzish ── */
    /**
     * Avlodlar birin-ketin o'sadi, lekin eng oxirgi qator ekranga sig'ishi
     * kerak — shuning uchun jami "farzandsiz" tugunlar soni ekran kengligiga
     * qarab cheklanadi. Ayrim juftliklar farzandsiz qoladi: shajara shunda
     * tabiiy, notekis ko'rinish oladi.
     */
    function makeTree() {
      const budget = Math.max(8, Math.min(26, Math.round(W / 62)))
      const node = depth => ({ depth, kids: [], seed: Math.random() * 6.283 })
      const top = node(0)
      let frontier = [top]
      let leaves = 1

      for (let d = 0; d < maxDepth && leaves < budget; d++) {
        const next = []
        for (const n of frontier) {
          if (leaves >= budget) break
          // ba'zi shoxlar shu yerda tugaydi
          if (d > 1 && Math.random() < 0.25) continue
          let k = d === 0 ? 3 : (Math.random() < 0.4 ? 3 : 2)
          k = Math.min(k, budget - leaves + 1)
          if (k < 1) break
          for (let i = 0; i < k; i++) {
            const c = node(d + 1)
            n.kids.push(c)
            next.push(c)
          }
          leaves += k - 1
        }
        if (!next.length) break
        frontier = next
      }
      return top
    }

    function layout() {
      let cursor = 0
      const walk = n => {
        if (!n.kids.length) { n.slot = cursor++; return }
        n.kids.forEach(walk)
        n.slot = (n.kids[0].slot + n.kids[n.kids.length - 1].slot) / 2
      }
      walk(root)
      const leaves = Math.max(1, cursor - 1)

      // haqiqiy chuqurlik (ba'zi shoxlar erta tugashi mumkin)
      let deepest = 0
      const depthOf = n => { deepest = Math.max(deepest, n.depth); n.kids.forEach(depthOf) }
      depthOf(root)
      const levels = Math.max(1, deepest)

      const padX = Math.min(110, W * 0.08)
      const bottom = H * 0.88
      const top = H * 0.12
      const genH = (bottom - top) / levels

      families = []
      links = []
      const place = n => {
        n.x = padX + (n.slot / leaves) * (W - padX * 2)
        n.y = bottom - n.depth * genH
        n.appear = n.depth * GEN_GAP
        families.push(n)
        n.kids.forEach(k => {
          links.push({ from: n, to: k, appear: n.depth * GEN_GAP + GEN_MS * 0.45 })
          place(k)
        })
      }
      place(root)
    }

    function build() {
      maxDepth = H < 560 ? 3 : (H < 820 ? 4 : 5)
      // layout() haqiqiy chuqurlikni qaytadan hisoblaydi
      root = makeTree()
      layout()
      pulses = []
      born = performance.now()
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = window.innerWidth
      H = window.innerHeight
      canvas.width = Math.floor(W * dpr)
      canvas.height = Math.floor(H * dpr)
      canvas.style.width = W + 'px'
      canvas.style.height = H + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      build()
    }

    /* ── Geometriya: ota-onadan farzandga boriladigan yo'l ── */
    const SPOUSE_DX = 17        // er-xotin orasidagi masofa

    function linkPath(link) {
      const p = link.from, c = link.to
      const midY = (p.y + c.y) / 2
      return [
        { x: p.x, y: p.y },        // ota-ona juftligi markazi
        { x: p.x, y: midY },       // tik chiziq
        { x: c.x, y: midY },       // farzandlarni biriktiruvchi ko'prik
        { x: c.x, y: c.y },        // farzandga tushish
      ]
    }

    function pointOnPath(pts, t) {
      let total = 0
      const segs = []
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
        segs.push(d); total += d
      }
      let want = t * total
      for (let i = 0; i < segs.length; i++) {
        if (want <= segs[i] || i === segs.length - 1) {
          const r = segs[i] ? want / segs[i] : 0
          return {
            x: pts[i].x + (pts[i + 1].x - pts[i].x) * r,
            y: pts[i].y + (pts[i + 1].y - pts[i].y) * r,
          }
        }
        want -= segs[i]
      }
      return pts[pts.length - 1]
    }

    function strokePath(pts, t, alpha, width) {
      if (t <= 0) return
      let total = 0
      const segs = []
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
        segs.push(d); total += d
      }
      let left = t * total
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 0; i < segs.length && left > 0; i++) {
        const r = Math.min(1, segs[i] ? left / segs[i] : 1)
        ctx.lineTo(pts[i].x + (pts[i + 1].x - pts[i].x) * r,
                   pts[i].y + (pts[i + 1].y - pts[i].y) * r)
        left -= segs[i]
      }
      ctx.strokeStyle = `rgba(${LINE},${alpha})`
      ctx.lineWidth = width
      ctx.stroke()
    }

    /* ── Yorug'lik to'lqinlari ── */
    function spawnPulse() {
      if (!links.length || pulses.length > 30) return
      const seeds = links.filter(l => l.from.depth === 0)
      const l = (seeds.length ? seeds : links)[(Math.random() * (seeds.length || links.length)) | 0]
      pulses.push({ link: l, t: 0, v: 0.016 + Math.random() * 0.012 })
    }

    function nextLink(pulse) {
      const outs = links.filter(l => l.from === pulse.link.to)
      if (!outs.length) return false
      pulse.link = outs[(Math.random() * outs.length) | 0]
      pulse.t = 0
      return true
    }

    /* ── Chizish ── */
    function drawCouple(f, grow, now) {
      const breathe = reduce ? 0 : Math.sin(now / 1100 + f.seed) * 0.9
      const r = (8.5 - f.depth * 0.9) * grow + breathe
      if (r <= 0.4) return
      const dx = SPOUSE_DX - f.depth * 1.6

      // juftlikni biriktiruvchi chiziq
      ctx.strokeStyle = `rgba(${LINE},${0.3 * grow})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(f.x - dx, f.y)
      ctx.lineTo(f.x + dx, f.y)
      ctx.stroke()

      for (const [cx, color] of [[f.x - dx, MALE], [f.x + dx, FEMALE]]) {
        ctx.beginPath()
        ctx.arc(cx, f.y, r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${color},${0.5 * grow})`
        ctx.shadowColor = `rgba(${color},0.95)`
        ctx.shadowBlur = 20 * grow
        ctx.fill()
        ctx.shadowBlur = 0
        // ichki yorqin yadro
        ctx.beginPath()
        ctx.arc(cx, f.y, r * 0.42, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${0.55 * grow})`
        ctx.fill()
      }

      // yangi tug'ilgan avlod uchun tarqaluvchi halqa
      const age = now - born - f.appear
      if (age > 0 && age < 900) {
        const k = age / 900
        ctx.beginPath()
        ctx.arc(f.x, f.y, r + k * 44, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${LINE},${0.3 * (1 - k)})`
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }

    function draw(now) {
      const age = now - born
      ctx.clearRect(0, 0, W, H)

      // sichqoncha ortidan yumshoq siljish + sekin nafas olish
      mouse.x += (mouse.tx - mouse.x) * 0.05
      mouse.y += (mouse.ty - mouse.y) * 0.05
      const bob = reduce ? 0 : Math.sin(now / 3400) * 7
      ctx.save()
      ctx.translate(mouse.x * 42, mouse.y * 26 + bob)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      // ildizlar — eng katta avloddan pastga
      if (root) {
        const g = Math.min(1, age / GEN_MS)
        ctx.strokeStyle = `rgba(${LINE},${0.22 * g})`
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(root.x, root.y)
        ctx.lineTo(root.x, root.y + 70 * g)
        ctx.stroke()
      }

      // bog'lanishlar
      for (const l of links) {
        const local = age - l.appear
        if (local <= 0) continue
        const t = Math.min(1, local / GEN_MS)
        const e = 1 - Math.pow(1 - t, 3)
        strokePath(linkPath(l), e, 0.2 - l.to.depth * 0.018, Math.max(1, 3 - l.to.depth * 0.45))
      }

      // juftliklar
      for (const f of families) {
        const local = age - f.appear
        if (local <= 0) continue
        const t = Math.min(1, local / (GEN_MS * 0.7))
        drawCouple(f, 1 - Math.pow(1 - t, 3), now)
      }

      // ajdoddan avlodga yuguruvchi yorug'lik
      if (!reduce) {
        for (let i = pulses.length - 1; i >= 0; i--) {
          const pl = pulses[i]
          if (age - pl.link.appear < GEN_MS) { pulses.splice(i, 1); continue }
          pl.t += pl.v
          if (pl.t >= 1 && !nextLink(pl)) { pulses.splice(i, 1); continue }
          const pts = linkPath(pl.link)
          const head = pointOnPath(pts, Math.min(1, pl.t))
          const tail = pointOnPath(pts, Math.max(0, pl.t - 0.22))
          const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y)
          grad.addColorStop(0, 'rgba(165,180,252,0)')
          grad.addColorStop(1, 'rgba(224,231,255,0.95)')
          ctx.strokeStyle = grad
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.moveTo(tail.x, tail.y)
          ctx.lineTo(head.x, head.y)
          ctx.stroke()

          ctx.beginPath()
          ctx.arc(head.x, head.y, 3, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(237,242,255,1)'
          ctx.shadowColor = 'rgba(165,180,252,1)'
          ctx.shadowBlur = 18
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
      resizeTimer = setTimeout(resize, 200)
    }

    resize()
    window.addEventListener('mousemove', onMove, { passive: true })
    window.addEventListener('resize', onResize)
    const pulseTimer = reduce ? 0 : setInterval(spawnPulse, 520)
    const cycleTimer = reduce ? 0 : setInterval(build, CYCLE_MS)
    raf = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(raf)
      clearInterval(pulseTimer)
      clearInterval(cycleTimer)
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
