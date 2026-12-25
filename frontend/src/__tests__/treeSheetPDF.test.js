/**
 * utils/treeSheetPDF.js — bir varaqli shajara.
 *
 * Asosiy va'da: butun oila bitta varaqqa sig'adi, hech kim tushib
 * qolmaydi va qutilar bir-birining ustiga chiqmaydi.
 */
import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import {
  surnameInitial, sheetName, sheetInfo, buildUnits, planSheet, drawTree, buildTreeSheet,
} from '../utils/treeSheetPDF'

// ── Sinov oilalari (o'ylab topilgan ismlar) ──────────────────────
function oila(soni, urug = 7) {
  const r = () => (urug = (urug * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  const P = []
  let f = 0
  const mk = (gender, o = {}) => {
    const p = { id: P.length + 1, first_name: ['Ali', 'Muhammadamin', 'Zuhra'][P.length % 3],
      last_name: ['Karimov', "O'rinov"][P.length % 2], gender, child_number: 1, families: [],
      birth_date: r() > 0.4 ? '1950-05-05' : null, death_date: null, deceased: r() > 0.6, ...o }
    P.push(p)
    return p
  }
  const navbat = [mk('male')]
  while (P.length < soni && navbat.length) {
    const er = navbat.shift()
    const xotin = mk('female')
    f += 1
    er.families.push({ id: f, partner_id: xotin.id })
    xotin.families.push({ id: f, partner_id: er.id })
    const n = 1 + Math.floor(r() * 6)
    for (let i = 0; i < n && P.length < soni; i++) {
      const g = i === 0 || r() > 0.5 ? 'male' : 'female'
      const b = mk(g, { father_id: er.id, mother_id: xotin.id, child_number: i + 1 })
      if (g === 'male') navbat.push(b)
    }
  }
  return P
}
const zanjir = n => Array.from({ length: n }, (_, i) => ({
  id: i + 1, first_name: 'Ali', last_name: 'Karimov', gender: 'male', deceased: true,
  father_id: i || null, families: [],
}))
const barcha = units => units.flatMap(u =>
  [...(u.ref ? [] : u.people.map(p => p.id)), ...barcha(u.children)])
const tartib = a => [...a].sort((x, y) => x - y)

describe('matn', () => {
  it('familiyaning bosh harfi, ism esa to\'liq', () => {
    expect(sheetName({ last_name: 'Karimov', first_name: 'Muhammadamin' })).toBe('K. Muhammadamin')
  })

  it('Sh, Ch, O\', G\' — bitta harf', () => {
    expect(surnameInitial('Shokirov')).toBe('Sh.')
    expect(surnameInitial('chorshanbiyev')).toBe('Ch.')
    expect(surnameInitial('Oʻrinov')).toBe("O'.")
    expect(surnameInitial('G‘aniyev')).toBe("G'.")
    expect(surnameInitial('')).toBe('')
  })

  it('server ismni alohida bermasa to\'liq ismdan ajratadi', () => {
    expect(sheetName({ full_name: 'Karimov Ali Valiyevich' })).toBe('K. Ali')
    expect(sheetName({ full_name: 'Ali' })).toBe('Ali')
  })

  it('sanalar va yosh', () => {
    expect(sheetInfo({ birth_date: '1930-02-01', death_date: '2000-03-01' }))
      .toEqual(['01.02.1930 - 01.03.2000', '70 yil yashagan'])
    expect(sheetInfo({ birth_date: '1990-01-01' })[0]).toMatch(/^01\.01\.1990 · \d+ yosh$/)
  })

  it('vafot sanasi noma\'lum bo\'lsa yosh yozilmaydi', () => {
    expect(sheetInfo({ birth_date: '1930-02-01', deceased: true })).toEqual(['01.02.1930', 'vafot etgan'])
    expect(sheetInfo({ deceased: true })).toEqual(['vafot etgan'])
  })
})

describe('buildUnits', () => {
  it('har bir shaxs roppa-rosa bir marta joylashadi', () => {
    for (const n of [1, 2, 9, 40, 150]) {
      const P = oila(n, n + 3)
      expect(tartib(barcha(buildUnits(P)))).toEqual(tartib(P.map(p => p.id)))
    }
  })

  it('qarindoshlar nikohida ayol erining yonida, o\'z shoxida ishora qoladi', () => {
    const P = [
      { id: 1, gender: 'male' },
      { id: 2, gender: 'female', father_id: 1, child_number: 1, families: [{ partner_id: 4 }] },
      { id: 3, gender: 'male', father_id: 1, child_number: 2 },
      { id: 4, gender: 'male', father_id: 3, families: [{ partner_id: 2 }] },
    ]
    const units = buildUnits(P)
    expect(tartib(barcha(units))).toEqual([1, 2, 3, 4])
    expect(units[0].children[0]).toMatchObject({ ref: true })
  })

  it('bog\'lanmagan shaxs va ma\'lumotdagi halqa tushib qolmaydi', () => {
    const P = [{ id: 1, gender: 'male', father_id: 2 }, { id: 2, gender: 'male', father_id: 1 },
      { id: 3, gender: 'female' }]
    expect(tartib(barcha(buildUnits(P)))).toEqual([1, 2, 3])
  })
})

describe('joylashuv', () => {
  // Qutilar aynan chizilgan joyidan olinadi: roundedRect har bir shaxsga bir marta
  const qutilar = (P, area) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a3' })
    const plan = planSheet(doc, P, [area])
    const out = []
    const asl = doc.roundedRect.bind(doc)
    doc.roundedRect = (x, y, w, h, ...q) => { out.push({ x, y, w, h }); return asl(x, y, w, h, ...q) }
    drawTree(doc, plan, 0, 0)
    return out
  }
  const area = { w: 270, h: 370 }

  it.each([['oddiy oila', oila(39)], ['katta oila', oila(140, 5)], ['yolg\'iz odam', oila(1)],
    ['ajdodlar zanjiri', zanjir(9)], ['bir necha oila', [...oila(20), ...zanjir(4).map(p => (
      { ...p, id: p.id + 500, father_id: p.father_id ? p.father_id + 500 : null }))]],
  ])('%s: hamma sig\'adi, hech kim ustma-ust tushmaydi', (_, P) => {
    const q = qutilar(P, area)
    expect(q).toHaveLength(P.length)
    q.forEach(b => {
      expect(b.x).toBeGreaterThanOrEqual(-0.01)
      expect(b.y).toBeGreaterThanOrEqual(-0.01)
      expect(b.x + b.w).toBeLessThanOrEqual(area.w + 0.01)
      expect(b.y + b.h).toBeLessThanOrEqual(area.h + 0.01)
    })
    for (let i = 0; i < q.length; i++) {
      for (let j = i + 1; j < q.length; j++) {
        const a = q[i], b = q[j]
        const ustida = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 &&
          a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
        expect(ustida, `${i} va ${j}`).toBe(false)
      }
    }
  })

  it('bitta sahifa chiqadi, A3 da yozuv yirikroq', () => {
    const P = oila(39)
    const a4 = buildTreeSheet({ persons: P, title: 'Sinov', format: 'a4' })
    const a3 = buildTreeSheet({ persons: P, title: 'Sinov', format: 'a3' })
    expect(a4.doc.getNumberOfPages()).toBe(1)
    expect(a3.doc.getNumberOfPages()).toBe(1)
    expect(a4.namePt).toBeGreaterThan(6)
    expect(a3.namePt).toBeGreaterThan(a4.namePt)
  })
})
