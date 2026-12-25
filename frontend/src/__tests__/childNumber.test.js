/** utils/childNumber.js — aka-ukalarda farzand raqami takrori. */
import { describe, it, expect } from 'vitest'
import { farzandRaqamiEgasi } from '../utils/childNumber'

const P = [
  { id: 1, father_id: null, mother_id: null, child_number: 1 },
  { id: 10, father_id: 1, mother_id: null, child_number: 1 },
  { id: 11, father_id: 1, mother_id: 2, child_number: 2 },
  { id: 12, father_id: 1, mother_id: 2, child_number: 4 },
]
const f = (child_number, father, mother = '') => ({ child_number, father, mother })

describe('farzandRaqamiEgasi', () => {
  it('band raqam egasini va birinchi bo\'sh raqamni aytadi', () => {
    expect(farzandRaqamiEgasi(f('2', '1'), P)).toMatchObject({ egasi: { id: 11 }, bosh: 3 })
    expect(farzandRaqamiEgasi(f('2', '', '2'), P)).toMatchObject({ egasi: { id: 11 }, bosh: 1 })
  })

  it('bo\'sh raqam, ota-onasiz shaxs va boshqa oila ogohlantirilmaydi', () => {
    expect(farzandRaqamiEgasi(f('3', '1'), P)).toBe(null)
    expect(farzandRaqamiEgasi(f('1', ''), P)).toBe(null)
    expect(farzandRaqamiEgasi(f('1', '99'), P)).toBe(null)
    expect(farzandRaqamiEgasi(f('', '1'), P)).toBe(null)
  })

  it('tahrirlashda shaxs o\'zi bilan solishtirilmaydi', () => {
    expect(farzandRaqamiEgasi(f('2', '1', '2'), P, '11')).toBe(null)
  })

  it('boshqa nikohdagi farzand bilan sanoq to\'qnashmaydi', () => {
    expect(farzandRaqamiEgasi(f('2', '1', '3'), P)).toBe(null)
    // Onasi noma'lum bo'lsa farqi ham noma'lum — ogohlantiramiz
    expect(farzandRaqamiEgasi(f('1', '1', '3'), P)).toMatchObject({ egasi: { id: 10 } })
  })
})
