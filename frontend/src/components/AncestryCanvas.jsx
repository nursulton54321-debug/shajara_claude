/**
 * Kirish sahifasining jonli orqa foni — butun ekran bo'ylab o'sadigan shajara.
 *
 * Bu oddiy "daraxt" emas, haqiqiy shajara chizmasi: pastda eng katta avlod
 * (er-xotin juftligi), ulardan yuqoriga tik chiziq, keyin farzandlarni
 * biriktiruvchi gorizontal ko'prik va har bir farzandga tushadigan tarmoq.
 * Avlodlar birin-ketin, pastdan yuqoriga qarab chiziladi; chizilib bo'lgach
 * ajdoddan avlodga tomon yorug'lik to'lqinlari yuguradi.
 *
 * Shu qurilmada avval PIN bilan kirilgan bo'lsa, tugunlarda shaxslarning xira
 * portretlari ko'rinadi (utils/pinPortretlar.js). Daraxt shakli bezak: haqiqiy
 * qarindoshlikni bildirmaydi. Portret yo'q joyda oddiy nuqta qoladi.
 *
 * `holat` ref orqali o'qiladi — o'zgarganda animatsiya qaytadan boshlanmaydi.
 */
import { memo, useEffect, useRef } from 'react'
import { portretlarniOl } from '../utils/pinPortretlar'

const GEN_MS = 760          // bitta avlod qancha vaqtda chiziladi
const GEN_GAP = 430         // keyingi avlod kechikishi
const CYCLE_MS = 34000      // shajara qayta tuziladigan davr

const MALE = '129,180,255'
const FEMALE = '244,143,220'
const LINE = '150,160,255'
const LINE_XATO = '255,105,125'
const ALMASH_MS = 2600      // portretlar shu oraliqda bittadan almashadi
const OQISH_MS = 1100       // bitta almashuv davomiyligi
const KATTALIK = [42, 35, 29, 24, 20, 17]   // avlod bo'yicha portret radiusi

const siq = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const aralash = m => { for (let i = m.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [m[i], m[j]] = [m[j], m[i]] } return m }

/** Dumaloq portretning ikki ko'rinishi: xira (tinch holat) va tiniq (nur tekkanda). */
function portretTayyorla({ jins, img }) {
  const S = 96
  const doira = chiz => {
    const c = document.createElement('canvas')
    c.width = c.height = S
    const x = c.getContext('2d')
    x.imageSmoothingQuality = 'high'
    x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.clip()
    chiz(x)
    return c
  }
  // ctx.filter Safari'da yo'q — xiralik kichraytirib-kattalashtirish bilan olinadi
  const mayda = document.createElement('canvas')
  mayda.width = mayda.height = 15
  const m = mayda.getContext('2d')
  m.imageSmoothingQuality = 'high'
  m.drawImage(img, 0, 0, 15, 15)
  return {
    jins,
    tiniq: doira(x => x.drawImage(img, 0, 0, S, S)),
    xira: doira(x => {
      x.drawImage(mayda, 0, 0, S, S)
      x.globalAlpha = 0.4
      x.drawImage(img, 0, 0, S, S)
      x.globalAlpha = 1
      x.fillStyle = 'rgba(46,34,120,0.36)'
      x.fillRect(0, 0, S, S)
    }),
  }
}

/** Nurli halqa — har kadrda shadowBlur ishlatishdan ancha yengil. */
function nurTayyorla(rang) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 20, 64, 64, 64)
  g.addColorStop(0, `rgba(${rang},0.75)`)
  g.addColorStop(0.45, `rgba(${rang},0.3)`)
  g.addColorStop(1, `rgba(${rang},0)`)
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  return c
}

export default memo(function AncestryCanvas({ holat = 'kutish' }) {
  const canvasRef = useRef(null)
  const holatRef = useRef({ nomi: 'kutish', vaqt: 0 })

  useEffect(() => {
    holatRef.current = { nomi: holat, vaqt: performance.now() }
  }, [holat])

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
    let oldingi = born
    let portretlar = []
    let zaxira = []        // hozir hech qaysi tugunda turmagan portretlar
    let uchqunlar = []
    let almashVaqti = 0
    let line = LINE
    let bekor = false
    const telefon = window.innerWidth < 768
    const nur = { male: nurTayyorla(MALE), female: nurTayyorla(FEMALE) }
    const mouse = { tx: 0, ty: 0, x: 0, y: 0, px: -999, py: -999 }

    /* ── Shajarani tuzish ── */
    /**
     * Avlodlar birin-ketin o'sadi, lekin eng oxirgi qator ekranga sig'ishi
     * kerak — shuning uchun jami "farzandsiz" tugunlar soni ekran kengligiga
     * qarab cheklanadi. Ayrim juftliklar farzandsiz qoladi: shajara shunda
     * tabiiy, notekis ko'rinish oladi.
     */
    function makeTree() {
      // Portretga nuqtadan ko'proq joy kerak
      const budget = portretlar.length
        ? Math.max(4, Math.min(13, Math.round(W / 125)))
        : Math.max(8, Math.min(26, Math.round(W / 62)))
      const node = depth => ({
        depth, kids: [], seed: Math.random() * 6.283, nur: 0,
        // er va xotin o'rni; `p` — hozirgi portret, `eski` — so'nayotgani
        joylar: ['male', 'female'].map(jins => ({ jins, p: null, eski: null, t: 1 })),
      })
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

      const padX = portretlar.length ? siq(W * 0.09, 50, 130) : Math.min(110, W * 0.08)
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

      // Portret kattaligi avlodga qarab, lekin qo'shni juftlikka va ekran
      // chetiga tegmaydigan qilib (juftlik eni taxminan 4r + 6)
      const qatorlar = new Map()
      for (const n of families) qatorlar.set(n.depth, [...(qatorlar.get(n.depth) || []), n])
      for (const [d, qator] of qatorlar) {
        qator.sort((a, b) => a.x - b.x)
        let oraliq = Infinity
        qator.forEach((n, i) => {
          oraliq = Math.min(oraliq, 2 * n.x, 2 * (W - n.x), i ? n.x - qator[i - 1].x : Infinity)
        })
        const r = siq(Math.min((oraliq - 16) / 4, genH * 0.3), 9, KATTALIK[Math.min(d, 5)] * (telefon ? 0.75 : 1))
        for (const n of qator) n.r = r
      }
    }

    /** PIN oynasi ortida qolgan tugunga portret eng oxirida beriladi. */
    const oynaOrtida = n => Math.abs(n.x - W / 2) < Math.min(230, W * 0.46) && Math.abs(n.y - H / 2) < 250

    function portretlarniJoylash() {
      zaxira = aralash([...portretlar])
      const tartib = aralash([...families]).sort((a, b) => (oynaOrtida(a) - oynaOrtida(b)) || (a.depth - b.depth))
      for (const n of tartib) {
        for (const j of n.joylar) {
          const i = zaxira.findIndex(p => p.jins === j.jins)
          if (i >= 0) j.p = zaxira.splice(i, 1)[0]
        }
      }
      canvas.dataset.portret = String(portretlar.length - zaxira.length)
    }

    function portretAlmashtir() {
      const hammasi = families.filter(n => !oynaOrtida(n))
        .flatMap(n => n.joylar.filter(j => j.t >= 1).map(j => ({ n, j })))
      const bor = hammasi.filter(x => x.j.p)
      if (!bor.length) return
      const { n, j } = bor[(Math.random() * bor.length) | 0]
      const qoy = (joy, p) => { joy.eski = joy.p; joy.p = p; joy.t = 0 }
      const i = zaxira.findIndex(p => p.jins === j.jins)
      if (i >= 0) {
        const yangi = zaxira.splice(i, 1)[0]
        zaxira.push(j.p)
        qoy(j, yangi)
      } else {
        // Zaxira yo'q: portret boshqa tugun bilan o'rin almashadi
        const boshqa = hammasi.filter(x => x.j !== j && x.j.jins === j.jins && (x.j.p || n.depth > 1))
        if (!boshqa.length) return
        const y = boshqa[(Math.random() * boshqa.length) | 0]
        const p = j.p
        qoy(j, y.j.p)
        qoy(y.j, p)
        y.n.nur = Math.max(y.n.nur, 0.7)
      }
      n.nur = Math.max(n.nur, 0.7)
    }

    function build() {
      maxDepth = H < 560 ? 3 : (H < 820 ? 4 : 5)
      // Telefonda PIN oynasi o'rtani to'sadi: portretlar uning tepasi va pastida
      if (telefon && portretlar.length) maxDepth = 1
      // layout() haqiqiy chuqurlikni qaytadan hisoblaydi
      root = makeTree()
      layout()
      portretlarniJoylash()
      pulses = []
      uchqunlar = []
      // Harakat kamaytirilgan bo'lsa daraxt tayyor holda chiziladi
      born = performance.now() - (reduce ? 20000 : 0)
      almashVaqti = performance.now() + 5000
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, telefon ? 1.5 : 2)
      W = window.innerWidth
      H = window.innerHeight
      canvas.width = Math.floor(W * dpr)
      canvas.height = Math.floor(H * dpr)
      canvas.style.width = W + 'px'
      canvas.style.height = H + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      build()
      if (reduce) draw(performance.now())
    }

    /* ── Geometriya: ota-onadan farzandga boriladigan yo'l ── */
    const SPOUSE_DX = 17        // er-xotin orasidagi masofa

    // Yaqin (katta) avlod sichqonchaga kuchliroq, uzoqdagisi sekinroq siljiydi
    const orin = n => ({
      x: n.x + mouse.x * (54 - n.depth * 9),
      y: n.y + mouse.y * (34 - n.depth * 5),
    })

    function linkPath(link) {
      const p = orin(link.from), c = orin(link.to)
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
      ctx.strokeStyle = `rgba(${line},${alpha})`
      ctx.lineWidth = width
      ctx.stroke()
    }

    /* ── Yorug'lik to'lqinlari ── */
    function spawnPulse() {
      if (!links.length || pulses.length > (telefon ? 12 : 30)) return
      const seeds = links.filter(l => l.from.depth === 0)
      const l = (seeds.length ? seeds : links)[(Math.random() * (seeds.length || links.length)) | 0]
      pulses.push({ link: l, t: 0, v: 0.016 + Math.random() * 0.012 })
    }

    /** Nur tugunga yetdi: portret yorishadi, atrofga uchqun sochiladi. */
    function yetdi(n) {
      n.nur = 1
      if (uchqunlar.length > (telefon ? 40 : 140)) return
      const { x, y } = orin(n)
      for (let i = 0; i < (telefon ? 5 : 10); i++) {
        const b = Math.random() * 6.283, v = 0.5 + Math.random() * 1.7
        uchqunlar.push({ x, y, vx: Math.cos(b) * v, vy: Math.sin(b) * v - 0.4, umr: 1,
          rang: Math.random() < 0.5 ? MALE : FEMALE })
      }
    }

    function nextLink(pulse) {
      yetdi(pulse.link.to)
      const outs = links.filter(l => l.from === pulse.link.to)
      if (!outs.length) return false
      pulse.link = outs[(Math.random() * outs.length) | 0]
      pulse.t = 0
      return true
    }

    /* ── Chizish ── */
    function drawPortret(p, x, y, r, alpha, n) {
      if (alpha <= 0.01) return
      const rang = p.jins === 'male' ? MALE : FEMALE
      const g = r * (2.1 + n * 0.9)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = alpha * (0.42 + n * 0.58)
      ctx.drawImage(nur[p.jins], x - g, y - g, g * 2, g * 2)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = alpha
      ctx.drawImage(p.xira, x - r, y - r, r * 2, r * 2)
      if (n > 0.02) {
        ctx.globalAlpha = alpha * n
        ctx.drawImage(p.tiniq, x - r, y - r, r * 2, r * 2)
      }
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.arc(x, y, r + 1, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(${rang},${0.55 + n * 0.45})`
      ctx.lineWidth = 1.5 + n
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    function drawPortretli(f, grow, now) {
      const { x, y } = orin(f)
      const nafas = reduce ? 0 : Math.sin(now / 1300 + f.seed) * 0.8
      const r = Math.max(0, f.r * grow + nafas)
      const dx = f.r + 3
      const yaqin = reduce ? 0 : siq(1 - Math.hypot(mouse.px - x, mouse.py - y) / 130)
      const n = siq(Math.max(f.nur, yaqin))
      // Tepadagi avlodlar xiraroq; nur tekkanda hammasi yorishadi
      const asos = (0.62 - f.depth * 0.045) * grow
      const alpha = asos + (1 - asos) * n * 0.9 * grow
      const kat = r * (1 + n * 0.1)

      f.joylar.forEach((j, i) => {
        const jx = x + (i ? dx : -dx)
        if (j.p) drawPortret(j.p, jx, y, kat, alpha * j.t, n)
        if (j.eski) drawPortret(j.eski, jx, y, kat * (1 - j.t * 0.25), alpha * (1 - j.t), n)
        const bosh = j.p ? (j.eski ? 0 : 1 - j.t) : j.t
        if (bosh > 0.01) nuqta(jx, y, siq(f.r * 0.3, 3.5, 8.5) * grow, j.jins, grow * bosh, n)

        // Halqa bo'ylab aylanuvchi nur
        if (j.p && !reduce && f.depth <= 2) {
          const b = now / (1500 + f.depth * 500) + f.seed + i * Math.PI
          ctx.beginPath()
          ctx.arc(jx, y, kat + 4, b, b + 1.1)
          ctx.strokeStyle = `rgba(255,255,255,${(0.32 + n * 0.5) * grow * j.t})`
          ctx.lineWidth = 1.6
          ctx.stroke()
        }
      })
    }

    function nuqta(x, y, r, jins, alpha, n) {
      const g = r * (3 + n * 2)
      ctx.globalAlpha = siq(alpha * (0.7 + n * 0.3))
      ctx.drawImage(nur[jins], x - g, y - g, g * 2, g * 2)
      ctx.beginPath()
      ctx.arc(x, y, r * 0.55, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.fill()
      ctx.globalAlpha = 1
    }

    function drawCouple(f, grow, now) {
      if (portretlar.length) {
        drawPortretli(f, grow, now)
        halqa(f, f.r, now)
        return
      }
      const o = orin(f)
      const breathe = reduce ? 0 : Math.sin(now / 1100 + f.seed) * 0.9
      const r = (8.5 - f.depth * 0.9) * grow + breathe
      if (r <= 0.4) return
      const dx = SPOUSE_DX - f.depth * 1.6

      // juftlikni biriktiruvchi chiziq
      ctx.strokeStyle = `rgba(${line},${0.3 * grow})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(o.x - dx, o.y)
      ctx.lineTo(o.x + dx, o.y)
      ctx.stroke()

      for (const [cx, color] of [[o.x - dx, MALE], [o.x + dx, FEMALE]]) {
        ctx.beginPath()
        ctx.arc(cx, o.y, r * (1 + f.nur * 0.35), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${color},${(0.5 + f.nur * 0.4) * grow})`
        ctx.shadowColor = `rgba(${color},0.95)`
        ctx.shadowBlur = 20 * grow
        ctx.fill()
        ctx.shadowBlur = 0
        // ichki yorqin yadro
        ctx.beginPath()
        ctx.arc(cx, o.y, r * 0.42, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${0.55 * grow})`
        ctx.fill()
      }

      halqa(f, r, now)
    }

    /** Yangi tug'ilgan avlod uchun tarqaluvchi halqa. */
    function halqa(f, r, now) {
      const age = now - born - f.appear
      if (age > 0 && age < 900) {
        const k = age / 900
        const o = orin(f)
        ctx.beginPath()
        ctx.arc(o.x, o.y, r + k * 44, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${line},${0.3 * (1 - k)})`
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }

    function draw(now) {
      // Sekin qurilmada ham tezlik bir xil: qadam 60 kadr/s ga nisbatan
      const qadam = Math.min(4, (now - oldingi) / 16.7)
      oldingi = now
      const h = holatRef.current
      const ochildi = h.nomi === 'ochildi' ? siq((now - h.vaqt) / 850) : 0
      const xato = h.nomi === 'xato' && !reduce ? 1 - siq((now - h.vaqt) / 520) : 0
      if (!reduce && !ochildi && now - born > CYCLE_MS) build()
      const age = now - born
      line = xato > 0 ? LINE_XATO : LINE
      ctx.clearRect(0, 0, W, H)

      if (!reduce && portretlar.length && now > almashVaqti) {
        almashVaqti = now + ALMASH_MS
        portretAlmashtir()
      }
      for (const f of families) {
        f.nur = Math.max(0, f.nur - 0.014 * qadam)
        // PIN to'g'ri: yorug'lik to'lqini ildizdan butun daraxtga tarqaladi
        if (ochildi && root && Math.hypot(f.x - root.x, f.y - root.y) < ochildi * 1.5 * Math.hypot(W, H)) f.nur = 1
        for (const j of f.joylar) {
          if (j.t < 1) { j.t = Math.min(1, j.t + (16.7 * qadam) / OQISH_MS); if (j.t === 1) j.eski = null }
        }
      }

      // sichqoncha ortidan yumshoq siljish + sekin nafas olish
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, 0.05 * qadam)
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, 0.05 * qadam)
      const bob = reduce ? 0 : Math.sin(now / 3400) * 7
      ctx.save()
      // Yangi tur oldidan daraxt so'nadi, PIN ochilganda esa oldinga yaqinlashadi
      ctx.globalAlpha = 1
      canvas.style.opacity = reduce ? 1 : siq((CYCLE_MS - age) / 800)
      if (ochildi) {
        const z = 1 + ochildi * ochildi * 0.22
        ctx.translate(W / 2, H / 2)
        ctx.scale(z, z)
        ctx.translate(-W / 2, -H / 2)
      }
      ctx.translate(Math.sin(now / 22) * 13 * xato, bob)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      // ildizlar — eng katta avloddan pastga
      if (root) {
        const g = Math.min(1, age / GEN_MS)
        ctx.strokeStyle = `rgba(${line},${0.22 * g})`
        ctx.lineWidth = 3
        ctx.beginPath()
        const o = orin(root)
        ctx.moveTo(o.x, o.y)
        ctx.lineTo(o.x, o.y + 70 * g)
        ctx.stroke()
      }

      // bog'lanishlar
      for (const l of links) {
        const local = age - l.appear
        if (local <= 0) continue
        const t = Math.min(1, local / GEN_MS)
        const e = 1 - Math.pow(1 - t, 3)
        strokePath(linkPath(l), e, 0.2 - l.to.depth * 0.018 + Math.min(l.from.nur, l.to.nur) * 0.4 + xato * 0.3, Math.max(1, 3 - l.to.depth * 0.45))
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
          pl.t += pl.v * qadam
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

        for (let i = uchqunlar.length - 1; i >= 0; i--) {
          const u = uchqunlar[i]
          u.x += u.vx * qadam; u.y += u.vy * qadam; u.vy += 0.02 * qadam
          u.umr -= 0.021 * qadam
          if (u.umr <= 0) { uchqunlar.splice(i, 1); continue }
          ctx.beginPath()
          ctx.arc(u.x, u.y, 1.9 * u.umr, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(${u.rang},${u.umr})`
          ctx.fill()
        }
      }

      if (ochildi && root) {
        const o = orin(root)
        ctx.beginPath()
        ctx.arc(o.x, o.y, ochildi * 1.5 * Math.hypot(W, H), 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(224,231,255,${0.5 * (1 - ochildi)})`
        ctx.lineWidth = 40 * (1 - ochildi) + 2
        ctx.stroke()
      }

      ctx.restore()
      if (!reduce) raf = requestAnimationFrame(draw)
    }

    /* ── Hodisalar ── */
    const onMove = e => {
      if (reduce || e.pointerType === 'touch') return
      mouse.px = e.clientX
      mouse.py = e.clientY
      mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2
      mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2
    }
    let resizeTimer = 0
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(resize, 200)
    }

    portretlarniOl().catch(() => []).then(r => {
      if (bekor) return
      portretlar = r.map(portretTayyorla)
      resize()
      if (!reduce) raf = requestAnimationFrame(draw)
    })
    window.addEventListener('mousemove', onMove, { passive: true })
    window.addEventListener('resize', onResize)
    const pulseTimer = reduce ? 0 : setInterval(spawnPulse, telefon ? 900 : 520)

    return () => {
      bekor = true
      cancelAnimationFrame(raf)
      clearInterval(pulseTimer)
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
