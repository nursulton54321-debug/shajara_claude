/**
 * utils/familyStats.js — shajaradagi eng ko'p ishlatiladigan hisoblar.
 *
 * Bu yerda tekshirilayotgan narsalar o'ylab topilgan emas: har biri
 * haqiqatan yuz bergan xatodan keyin yozilgan.
 */
import { describe, it, expect } from 'vitest'
import {
  calcAge, isDead, ageLabel, computeGenerations, orderByLineage,
  getCoords, getPlaceLabel,
} from '../utils/familyStats'

describe('calcAge', () => {
  it('vafot sanasi berilsa shu sanagacha hisoblaydi', () => {
    expect(calcAge('1930-01-01', '2000-01-01')).toBe(70)
  })

  it('tug\'ilgan sana yo\'q bo\'lsa null', () => {
    expect(calcAge(null)).toBeNull()
    expect(calcAge('')).toBeNull()
  })

  it('tug\'ilgan kun yetmagan bo\'lsa yoshni oshirib yubormaydi', () => {
    // 1990-12-31 da tug'ilgan, 2000-12-30 da 9 yoshda
    expect(calcAge('1990-12-31', '2000-12-30')).toBe(9)
    expect(calcAge('1990-12-31', '2000-12-31')).toBe(10)
  })
})

describe('isDead', () => {
  it('uchta belgining istalgan biri yetarli', () => {
    expect(isDead({ death_date: '2001-05-05' })).toBe(true)
    expect(isDead({ deceased: true })).toBe(true)
    expect(isDead({ is_deceased: true })).toBe(true)
  })

  it('tirik odam uchun false', () => {
    expect(isDead({ birth_date: '1990-01-01' })).toBe(false)
    expect(isDead({})).toBe(false)
    expect(isDead(null)).toBe(false)
  })
})

describe('ageLabel', () => {
  // Botdagi eslatmalarda vafot etganlar "94 yosh bo'ladi" deb
  // yozilib, tirikdek ko'ringan edi. Veb qismida ham shu xato bor edi.
  it('vafot etgan odam haqida o\'tgan zamonda yozadi', () => {
    expect(ageLabel({ birth_date: '1930-01-01', death_date: '2000-01-01' }))
      .toBe('70 yil yashagan')
  })

  it('vafot sanasi noma\'lum bo\'lsa yosh to\'qib chiqarilmaydi', () => {
    // Bugungi kungacha hisoblansa, umri aslidan uzun ko'rinib qolardi
    expect(ageLabel({ birth_date: '1930-01-01', deceased: true })).toBeNull()
  })

  it('tirik odam uchun hozirgi zamon', () => {
    expect(ageLabel({ birth_date: '1990-01-01' })).toMatch(/^\d+ yosh$/)
  })

  it('yoshi noma\'lum bo\'lsa null — chaqiruvchi hech narsa chizmaydi', () => {
    expect(ageLabel({})).toBeNull()
    expect(ageLabel(null)).toBeNull()
  })
})

// ── Uch avlodlik oila ────────────────────────────────────────────
//  1: Bobo + Buvi
//  2: Ota (+ Ona kelin sifatida)
//  3: Uch nabira
const OILA = [
  { id: 1, full_name: 'Bobo',  families: [{ partner_id: 2 }] },
  { id: 2, full_name: 'Buvi',  families: [{ partner_id: 1 }] },
  { id: 3, full_name: 'Ota',   father_id: 1, mother_id: 2, families: [{ partner_id: 4 }] },
  { id: 4, full_name: 'Ona',   families: [{ partner_id: 3 }] },
  { id: 5, full_name: 'Katta', father_id: 3, mother_id: 4, child_number: 1 },
  { id: 6, full_name: 'O\'rta', father_id: 3, mother_id: 4, child_number: 2 },
  { id: 7, full_name: 'Kichik', father_id: 3, mother_id: 4, child_number: 3 },
]

describe('computeGenerations', () => {
  const g = computeGenerations(OILA)

  it('ota-onasi yo\'q odam birinchi avlodda', () => {
    expect(g[1]).toBe(1)
  })

  it('turmush o\'rtog\'i juftining avlodida turadi', () => {
    expect(g[2]).toBe(1)          // Buvi — Bobo bilan birga
    expect(g[4]).toBe(g[3])       // Ona — kelin, lekin Ota bilan bir qatorda
  })

  it('farzandlar bir avlod pastda', () => {
    expect(g[3]).toBe(2)
    expect(g[5]).toBe(3)
    expect(g[6]).toBe(3)
    expect(g[7]).toBe(3)
  })

  it('hech kimga bog\'lanmagan odam ham avlod oladi', () => {
    const yolgiz = computeGenerations([{ id: 99, full_name: 'Yolg\'iz' }])
    expect(yolgiz[99]).toBe(1)
  })

  it('bo\'sh ro\'yxatda yiqilmaydi', () => {
    expect(computeGenerations([])).toEqual({})
  })

  it('o\'z avlodi bilan xato nikoh kiritilsa ham to\'xtab qolmaydi', () => {
    const P = [
      { id: 1, families: [{ id: 1, partner_id: 3 }] },
      { id: 2, father_id: 1 },
      { id: 3, father_id: 2, families: [{ id: 1, partner_id: 1 }] },
    ]
    expect(computeGenerations(P)).toEqual({ 1: 1, 2: 2, 3: 3 })
  })
})

describe('orderByLineage', () => {
  const g = computeGenerations(OILA)
  const tartib = orderByLineage(OILA, g)
  const nomlar = (gen) => (tartib.get(gen) || []).map(p => p.full_name)

  it('aka-ukalar farzand raqami bo\'yicha ketma-ket', () => {
    expect(nomlar(3)).toEqual(['Katta', 'O\'rta', 'Kichik'])
  })

  it('turmush o\'rtog\'i darhol juftining ortidan', () => {
    const ikki = nomlar(2)
    expect(ikki.indexOf('Ona')).toBe(ikki.indexOf('Ota') + 1)
  })

  it('har bir shaxs aynan bir marta chiqadi', () => {
    const hammasi = [...tartib.values()].flat().map(p => p.id)
    expect(hammasi.length).toBe(OILA.length)
    expect(new Set(hammasi).size).toBe(OILA.length)
  })
})

describe('tug\'ilgan joy xaritada topiladi', () => {
  it('viloyat va tuman birga yoki tumanning o\'zi yozilsa ham', () => {
    for (const j of ['Samarqand viloyati', 'Samarqand viloyati, Qo‘shrabot tumani', 'Qoʻshrabot tumani', "Qo'shrabot"]) {
      expect(getPlaceLabel(j)).toBe('Samarqand')
    }
    expect(getPlaceLabel('Farg‘ona viloyati')).toBe("Farg'ona")
  })

  it('noma\'lum joy o\'zgarmaydi', () => {
    expect(getCoords('Parij')).toBe(null)
    expect(getPlaceLabel('Parij')).toBe('Parij')
  })
})
