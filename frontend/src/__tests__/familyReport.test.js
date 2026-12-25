/**
 * utils/familyReport.js — statistika sahifasi va botdagi kitob uchun umumiy hisob.
 */
import { describe, it, expect } from 'vitest'
import { buildReport, bookData } from '../utils/familyReport'

const P = [
  { id: 1, full_name: 'Karimov Ali', gender: 'male', birth_date: '1930-03-01', death_date: '2000-04-01', deceased: true },
  { id: 2, full_name: 'Karimova Zuhra', gender: 'female', birth_date: null, deceased: true },
  { id: 3, full_name: 'Karimov Vali', gender: 'male', birth_date: '1960-03-05', father_id: 1, mother_id: 2 },
]

describe('buildReport', () => {
  it('odamlarni to\'g\'ri sanaydi', () => {
    const S = buildReport(P)
    expect(S.total).toBe(3)
    expect(bookData(P, S)).toBeTruthy()
  })

  it('bo\'sh oilada yiqilmaydi', () => {
    expect(() => bookData([])).not.toThrow()
  })
})
