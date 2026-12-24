/**
 * Yangi versiyani qurilmaga o'zi yetkazish.
 *
 * Telefon ilovani yopmaydi, fonda ushlab turadi: sahifa qayta yuklanmagani
 * uchun yangi versiya so'ralmasdi ham. Endi ilova ekranga qaytganda (va
 * soatda bir) tekshiriladi.
 *
 * Yangi service worker ishga tushgach ham ochiq sahifa eski kodda qoladi —
 * uni qayta yuklash kerak. Buni istalgan paytda qilsak, to'ldirilayotgan
 * forma yo'qolardi, shuning uchun faqat PIN sahifasida bajariladi
 * (5 daqiqa faoliyatsizlikdan keyin u baribir chiqadi).
 */
const SOAT = 60 * 60 * 1000

let tayyor = false
const tinglovchilar = new Set()

export function yangilanishniKuzat() {
  const sw = navigator.serviceWorker
  if (!sw) return
  // Birinchi o'rnatilish yangilanish emas
  let bor = !!sw.controller
  sw.addEventListener('controllerchange', () => {
    if (bor) {
      tayyor = true
      tinglovchilar.forEach(f => f())
    }
    bor = true
  })

  const tekshir = () => {
    if (document.visibilityState !== 'visible') return
    sw.getRegistration().then(r => r?.update()).catch(() => {})
  }
  document.addEventListener('visibilitychange', tekshir)
  setInterval(tekshir, SOAT)
}

/** Yangi versiya tayyor bo'lsa (yoki bo'lishi bilan) sahifani qayta yuklaydi. */
export function yangiVersiyagaOt() {
  const yukla = () => window.location.reload()
  if (tayyor) { yukla(); return () => {} }
  tinglovchilar.add(yukla)
  return () => tinglovchilar.delete(yukla)
}
