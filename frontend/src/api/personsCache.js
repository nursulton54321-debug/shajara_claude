/**
 * Butun shaxslar ro'yxati — kerak bo'lganda yuklanib, saqlanadi.
 *
 * Ikki joy shu ro'yxatga muhtoj: global qidiruv (Ctrl+K) va yangi
 * shaxs qo'shishdagi takror tekshiruvi. Ikkisi alohida so'rov
 * yubormasligi uchun kesh shu yerda — bitta joyda.
 *
 * Ro'yxat sahifa ochilishi bilan EMAS, faqat haqiqatan kerak
 * bo'lganda olinadi: ilgari GlobalSearch har sahifada mount
 * bo'lgani uchun butun shajara har o'tishda qaytadan so'ralardi.
 */
import { getPersons } from './persons'

const KESH_UMRI = 2 * 60 * 1000   // yangi shaxs qo'shilsa ham tez yangilansin

let kesh = null                   // { vaqt, royxat }
let kutilayotgan = null           // bir vaqtda ikki so'rov ketmasin

export function shaxslarniOl() {
  if (kesh && Date.now() - kesh.vaqt < KESH_UMRI) return Promise.resolve(kesh.royxat)
  if (kutilayotgan) return kutilayotgan

  kutilayotgan = getPersons({ page_size: 5000 })
    .then(r => {
      kesh = { vaqt: Date.now(), royxat: r.data || [] }
      return kesh.royxat
    })
    .catch(() => (kesh?.royxat || []))   // xato bo'lsa eskisi bilan ishlayveramiz
    .finally(() => { kutilayotgan = null })

  return kutilayotgan
}

/** Shaxs qo'shilgan/o'zgargandan keyin — keyingi so'rov yangisini olsin. */
export function keshniTashla() {
  kesh = null
}
