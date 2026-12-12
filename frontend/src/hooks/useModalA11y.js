/**
 * Oyna (modal) uchun klaviatura va ekran o'qigich qoidalari.
 *
 * Loyihada oynalar oddiy `position:fixed` div bilan chizilgan edi.
 * Ko'rinishi to'g'ri, lekin:
 *   - Escape bosilsa yopilmasdi (ko'pchilikda);
 *   - Tab bosilganda fokus oyna ortidagi sahifaga chiqib ketardi,
 *     ya'ni ko'rinmayotgan tugmalar bosilishi mumkin edi;
 *   - oyna yopilgach fokus qayerda qolgani noma'lum edi;
 *   - ekran o'qigich uni oddiy matn deb o'qirdi — "oyna ochildi"
 *     deb aytmasdi.
 *
 * Hook shu to'rttasini hal qiladi va hamma oynada bir xil ishlaydi.
 *
 * MUHIM: hook komponentning har renderida chaqirilishi kerak —
 * `if (!open) return null` dan OLDIN. Aks holda React "hooks soni
 * o'zgardi" deb yiqiladi. Oyna ko'rinmasa `ochiq` false beriladi.
 *
 * @param {boolean} ochiq   oyna ko'rinib turibdimi
 * @param {Function} yopish Escape bosilganda chaqiriladi
 * @param {string} nom      ekran o'qigich aytadigan sarlavha
 * @returns oyna ildiziga beriladigan atributlar (ref ham ichida)
 */
import { useEffect, useRef } from 'react'

// Fokus olishi mumkin bo'lgan elementlar
const FOKUSLI = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled])',
  'select:not([disabled])', 'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function useModalA11y(ochiq, yopish, nom) {
  const ref = useRef(null)
  const oldingiFokus = useRef(null)

  // Chaqiruvchi ko'pincha `() => setOpen(false)` beradi — bu har
  // renderda YANGI funksiya. To'g'ridan-to'g'ri dependency qilsak,
  // effekt har renderda qayta ishga tushib, fokusni tortib oladi.
  // Shuning uchun ref orqali: effekt faqat `ochiq` ga bog'liq.
  const yopishRef = useRef(yopish)
  useEffect(() => { yopishRef.current = yopish }, [yopish])

  useEffect(() => {
    if (!ochiq) return

    // Oyna yopilgach fokus qaytib kelishi uchun eslab qolamiz
    oldingiFokus.current = document.activeElement

    const ichidagilar = () => {
      const el = ref.current
      if (!el) return []
      return [...el.querySelectorAll(FOKUSLI)].filter(e => e.offsetParent !== null)
    }

    // Fokusni oyna ichiga olib kiramiz — lekin faqat tashqarida
    // bo'lsa. Ba'zi oynalar o'z maydonini (masalan qidiruv
    // kiritmasini) o'zi fokuslaydi; uni tortib olmaymiz.
    const t = setTimeout(() => {
      const el = ref.current
      if (el && !el.contains(document.activeElement)) {
        // Konteynerning o'ziga: ekran o'qigich sarlavhani aytadi,
        // keyingi Tab ichidagi birinchi tugmaga o'tadi
        el.focus?.()
      }
    }, 0)

    const tugma = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        yopishRef.current?.()
        return
      }
      if (e.key !== 'Tab') return

      const royxat = ichidagilar()
      if (!royxat.length) return
      const birinchi = royxat[0]
      const oxirgi   = royxat[royxat.length - 1]

      // Halqa: oxirgidan keyin birinchiga, birinchidan oldin oxirgiga
      if (!ref.current?.contains(document.activeElement)) {
        e.preventDefault(); birinchi.focus()
      } else if (!e.shiftKey && document.activeElement === oxirgi) {
        e.preventDefault(); birinchi.focus()
      } else if (e.shiftKey && document.activeElement === birinchi) {
        e.preventDefault(); oxirgi.focus()
      }
    }

    document.addEventListener('keydown', tugma, true)
    const egasi = oldingiFokus.current
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', tugma, true)
      // Fokusni egasiga qaytaramiz — klaviatura bilan ishlayotgan odam
      // o'zi qayerda turganini yo'qotmasin
      if (egasi && document.body.contains(egasi)) egasi.focus?.()
    }
  }, [ochiq])

  return {
    ref,
    role: 'dialog',
    'aria-modal': true,
    'aria-label': nom,
    tabIndex: -1,
  }
}
