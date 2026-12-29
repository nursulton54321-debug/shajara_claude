import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// Tizimda "harakatni kamaytirish" yoqilgan bo'lsa, qor o'zi boshlanmaydi;
// foydalanuvchi baribir qo'lda yoqa oladi.
const kamHarakat = () => !!globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

export const TEZLIK = { min: 0.3, max: 2.5, qadam: 0.1 }

const useQorStore = create(persist(
  (set, get) => ({
    yoqilgan: !kamHarakat(),
    tezlik: 1,
    sichqoncha: true,
    // Ochiq oynacha: uni ochgan tugmaning joyi ({left, top, bottom}) yoki null
    panel: null,
    // Har bosishda oshadi — Qor.jsx shuni ko'rib uyumlarni to'kadi
    tozalash: 0,

    yoq:           (yoqilgan)   => set({ yoqilgan }),
    setTezlik:     (tezlik)     => set({ tezlik: Math.min(TEZLIK.max, Math.max(TEZLIK.min, Number(tezlik) || 1)) }),
    setSichqoncha: (sichqoncha) => set({ sichqoncha }),
    tozala: () => set({ tozalash: get().tozalash + 1 }),
    panelniOch: (el) => {
      if (get().panel) return set({ panel: null })
      const { left, right, top, bottom } = el.getBoundingClientRect()
      set({ panel: { left, right, top, bottom } })
    },
    panelniYop: () => set({ panel: null }),
  }),
  { name: 'qor', partialize: ({ yoqilgan, tezlik, sichqoncha }) => ({ yoqilgan, tezlik, sichqoncha }) }
))

export default useQorStore
