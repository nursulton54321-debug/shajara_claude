/**
 * YANGI YIL BEZAGI — VAQTINCHA. Bayramdan keyin olib tashlanadi:
 *   1. `src/bayram/` papkasi o'chiriladi;
 *   2. shu papkadan import qilgan joylar tozalanadi: `App.jsx`, `PinGate.jsx`,
 *      `DashboardPage.jsx`, `QorSozlama.jsx` (qidiruv: "bayram/");
 *   3. `e2e/smoke.spec.js` dagi "Yangi yil" testi o'chiriladi.
 * Qor alohida: `components/Qor.jsx`, `QorSozlama.jsx`, `store/qorStore.js`,
 * `utils/qor.js`, `data-qor*` atributlari.
 */
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const YIL = 2027
const BAYRAM = new Date(YIL, 0, 1).getTime()

export const useBayram = create(persist(
  set => ({
    yoqilgan: true,
    pin: false,        // PIN sahifasi ochiqmi: u yerda bezak kattaroq
    yoq: yoqilgan => set({ yoqilgan }),
  }),
  { name: 'bayram', partialize: ({ yoqilgan }) => ({ yoqilgan }) }
))

/** Yangi yilgacha qolgan vaqt; `keldi` — bayram boshlangan. */
export function qolgan(hozir = Date.now()) {
  const s = Math.max(0, Math.ceil((BAYRAM - hozir) / 1000))
  return { keldi: s === 0, kun: Math.floor(s / 86400), soat: Math.floor(s / 3600) % 24, daqiqa: Math.floor(s / 60) % 60, soniya: s % 60 }
}

export function useQolgan() {
  const [q, setQ] = useState(() => qolgan())
  useEffect(() => {
    if (q.keldi) return
    const t = setInterval(() => setQ(qolgan()), 1000)
    return () => clearInterval(t)
  }, [q.keldi])
  return q
}
