// ── Daraxtning asosiy o'lchamlari va kichik yordamchilari ────────
//
// Bu qiymatlarni joylashuv hisobi ham, tugunlarni chizish ham
// ishlatadi. Ikkala tomon bir xil sonlarni ko'rishi shart, shuning
// uchun ular shu yerda — bitta joyda — turadi.
import { createContext } from 'react'
import { fmtDate as globalFmtDate } from '../../../utils/date'

// ── Node position persistence (localStorage) ──────────────────
export const POS_KEY = 'shajara_node_positions'
export const loadSavedPos = () => { try { return JSON.parse(localStorage.getItem(POS_KEY) || '{}') } catch { return {} } }
export const savePosToLS  = (pos) => { try { localStorage.setItem(POS_KEY, JSON.stringify(pos)) } catch {} }

// ── Constants ─────────────────────────────────────────────────
export const PW          = 252   // keng: ism, familiya va otasining ismi to'liq sig'adi
export const PH          = 96    // ism ikki qatorga chiqishi mumkin
export const CW          = 28
export const RANK_SEP    = 18
export const NODE_SEP    = 16
export const CC_GAP      = 6

export const fmtDate = (d) => globalFmtDate(d) === '—' ? '' : globalFmtDate(d)
export const calcAge = (birth, death) => {
  if (!birth) return null
  const e = death ? new Date(death + 'T00:00:00') : new Date()
  return Math.floor((e - new Date(birth + 'T00:00:00')) / (365.25 * 86400000))
}

// ── Hover context — ReactFlow node memo'ni chetlab o'tish ──────
export const HoverCtx = createContext({ hoveredId: null, connectedIds: null })
