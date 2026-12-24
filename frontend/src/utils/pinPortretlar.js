/**
 * PIN sahifasi foni uchun portretlar.
 *
 * PIN sahifasi parolsiz ochiladi, shuning uchun rasmlar u yerda serverdan
 * SO'RALMAYDI: begona odam oila suratlarini ko'rmasligi kerak. Buning o'rniga
 * PIN bilan kirilgandan keyin rasmlarning juda kichik (48px), xiralashtirilgan
 * nusxasi shu qurilmaning o'zida saqlanadi va keyingi safar fonda chiqadi.
 * "Akkauntdan chiqish" bosilsa o'chiriladi.
 */
import { shaxslarniOl } from '../api/personsCache'

const KALIT = 'pin_portretlar'
const YANGILASH = 12 * 60 * 60 * 1000
const TOMON = 48
const KOPI = 40

// Tozalash paytida ketayotgan saqlash rasmlarni qayta yozib qo'ymasin
let avlod = 0

function oqi() {
  try {
    const d = JSON.parse(localStorage.getItem(KALIT))
    return Array.isArray(d?.rasmlar) ? d : null
  } catch { return null }
}

/** @returns {{ jins: 'male'|'female', img: HTMLImageElement }[]} */
export async function portretlarniOl() {
  const rasmlar = oqi()?.rasmlar || []
  const tayyor = await Promise.all(rasmlar.map(r => new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve({ jins: r.jins, img })
    img.onerror = () => resolve(null)
    img.src = r.rasm
  })))
  return tayyor.filter(Boolean)
}

export function portretlarniTozala() {
  avlod++
  localStorage.removeItem(KALIT)
}

async function kichraytir(url) {
  let blob
  try {
    blob = await fetch(url, { mode: 'cors' }).then(r => r.blob())
  } catch {
    // Keshdagi "opaque" javob xalaqit berishi mumkin — qaytadan so'raymiz
    blob = await fetch(url, { mode: 'cors', cache: 'reload' }).then(r => r.blob())
  }
  if (!blob.type.startsWith('image/')) return null
  const bmp = await createImageBitmap(blob)
  const s = Math.min(bmp.width, bmp.height)
  const c = document.createElement('canvas')
  c.width = c.height = TOMON
  const x = c.getContext('2d')
  x.imageSmoothingQuality = 'high'
  // Portretda yuz odatda yuqoriroqda bo'ladi
  x.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) * 0.2, s, s, 0, 0, TOMON, TOMON)
  bmp.close?.()
  // Yengil xiralik: yarim shaffof nusxalar bir pikselga surib qo'yiladi
  x.globalAlpha = 0.25
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) x.drawImage(c, dx, dy)
  return c.toDataURL('image/jpeg', 0.72)
}

/** PIN ochilgandan keyin, bo'sh vaqtda chaqiriladi. */
export async function portretlarniYangila() {
  const eski = oqi()
  if (eski && Date.now() - eski.vaqt < YANGILASH) return
  const boshi = avlod
  const shaxslar = await shaxslarniOl()
  if (!shaxslar.length) return          // tarmoq yoki ruxsat yo'q — eskisi qolsin

  const rasmlar = []
  for (const p of shaxslar.filter(p => p.photo_url).slice(0, KOPI)) {
    try {
      const rasm = await kichraytir(p.photo_url)
      if (rasm) rasmlar.push({ jins: p.gender === 'female' ? 'female' : 'male', rasm })
    } catch { /* bitta rasm ochilmasa qolganlari qolaversin */ }
    if (avlod !== boshi) return
  }
  try {
    localStorage.setItem(KALIT, JSON.stringify({ vaqt: Date.now(), rasmlar }))
  } catch { /* joy yo'q — fon rasmsiz qoladi */ }
}
