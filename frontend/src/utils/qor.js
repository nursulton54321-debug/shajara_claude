/**
 * Qor uyumining hisob-kitobi (DOM'siz, shuning uchun alohida sinaladi).
 *
 * Uyum — ustunlar balandligi massivi: har ustun QADAM piksel kenglikda.
 */
export const QADAM = 4

/** Ustunlar uchun eng katta balandlik: o'rtada to'liq, chetlarda silliq pasayadi. */
export function chegaralar(kenglik, eng) {
  const n = Math.max(2, Math.ceil(kenglik / QADAM) + 1)
  const chet = Math.min(kenglik / 2, eng * 2.4)
  return Float32Array.from({ length: n }, (_, i) => {
    const x = Math.min(i * QADAM, kenglik)
    const t = Math.min(1, Math.min(x, kenglik - x) / chet)
    return eng * Math.sqrt(t * (2 - t))
  })
}

/** Yumaloq burchakda yuza pastga egiladi: x nuqtadagi pasayish. */
export function burchak(x, kenglik, r) {
  const d = r - Math.min(x, kenglik - x)
  return d <= 0 ? 0 : r - Math.sqrt(Math.max(0, r * r - Math.min(d, r) ** 2))
}

/** `hajm` (px²) qorni x atrofiga qo'shadi. Sig'magani qaytariladi. */
export function tushir(h, cheg, x, hajm, yoyilish = 3) {
  const orta = x / QADAM
  const a = Math.max(0, Math.ceil(orta - yoyilish)), b = Math.min(h.length - 1, Math.floor(orta + yoyilish))
  let vazn = 0
  for (let i = a; i <= b; i++) vazn += 1 - Math.abs(i - orta) / (yoyilish + 1)
  if (vazn <= 0) return hajm
  let ortiq = 0
  for (let i = a; i <= b; i++) {
    const q = (hajm / QADAM) * (1 - Math.abs(i - orta) / (yoyilish + 1)) / vazn
    const yangi = Math.min(cheg[i], h[i] + q)
    ortiq += (h[i] + q - yangi) * QADAM
    h[i] = yangi
  }
  return ortiq
}

/** Tik qiyalik turmaydi: ortiqcha qor qo'shni ustunga sirg'aladi. `cheg` null — chegarasiz. */
export function yoyil(h, cheg, tik = 1.6) {
  for (let i = 0; i < h.length - 1; i++) {
    const farq = h[i] - h[i + 1]
    if (Math.abs(farq) <= tik) continue
    const [dan, ga] = farq > 0 ? [i, i + 1] : [i + 1, i]
    const m = Math.min((Math.abs(farq) - tik) / 2, cheg ? Math.max(0, cheg[ga] - h[ga]) : Infinity)
    h[dan] -= m
    h[ga] += m
  }
}

/**
 * Kursor `xa` dan `xb` gacha yurdi: yo'ldagi qor uning oldiga surilib uyiladi.
 * `oldinga` (0..1) — qancha qismi suriladi, qolgani o'sha zahoti pastga to'kiladi.
 * Qaytaradi: { tokildi, chetdan } — uyumga sig'magan va yuza chetidan oshgan hajm.
 */
export function sur(h, xa, xb, radius, baland, oldinga = 1) {
  const yon = xb < xa ? -1 : 1
  const chap = Math.min(xa, xb), ong = Math.max(xa, xb)
  const a = Math.max(0, Math.ceil((chap - radius) / QADAM))
  const b = Math.min(h.length - 1, Math.floor((ong + radius) / QADAM))
  let yuk = 0
  for (let i = a; i <= b; i++) {
    const x = i * QADAM
    const d = x < chap ? chap - x : x > ong ? x - ong : 0
    const m = h[i] * Math.min(1, 2.2 * (1 - d / radius))
    h[i] -= m
    yuk += m * QADAM
  }
  let tokildi = yuk * (1 - oldinga), chetdan = 0
  yuk *= oldinga
  if (yuk <= 0) return { tokildi, chetdan }
  // Kursor oldidagi uyum: yaqin ustunlarda baland, uzoqlashgani sari past
  const N = 9, bosh = Math.round((xb + yon * radius) / QADAM), vazn = N * (N + 1) / 2
  for (let k = 0; k < N; k++) {
    const i = bosh + yon * k, q = yuk * (N - k) / vazn
    if (i < 0 || i >= h.length) { chetdan += q; continue }
    const yangi = Math.min(Math.max(baland, h[i]), h[i] + q / QADAM)
    tokildi += q - (yangi - h[i]) * QADAM
    h[i] = yangi
  }
  return { tokildi, chetdan }
}

/** x atrofidagi qorni oladi (ko'chki), olingan hajmni qaytaradi. */
export function supur(h, x, radius, kuch) {
  let olindi = 0
  const a = Math.max(0, Math.ceil((x - radius) / QADAM))
  const b = Math.min(h.length - 1, Math.floor((x + radius) / QADAM))
  for (let i = a; i <= b; i++) {
    const m = h[i] * Math.min(1, kuch * (1 - Math.abs(i * QADAM - x) / radius))
    h[i] -= m
    olindi += m * QADAM
  }
  return olindi
}
