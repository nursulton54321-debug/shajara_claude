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
  // chegarali ('FD'), "7-avlod" yozuvining foni esa chegarasiz ('F')
  const qutilar = (P, area) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a3' })
    const plan = planSheet(doc, P, [area])
    const out = []
    const asl = doc.roundedRect.bind(doc)
    doc.roundedRect = (x, y, w, h, ...q) => { if (q[2] !== 'F') out.push({ x, y, w, h }); return asl(x, y, w, h, ...q) }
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
    // Kichik oila ikkalasida qatorli, kattasi ikkalasida zich joylashadi
    for (const n of [20, 100]) {
      const P = oila(n)
      const a4 = buildTreeSheet({ persons: P, title: 'Sinov', format: 'a4' })
      const a3 = buildTreeSheet({ persons: P, title: 'Sinov', format: 'a3' })
      expect(a4.doc.getNumberOfPages()).toBe(1)
      expect(a3.doc.getNumberOfPages()).toBe(1)
      expect(a3.namePt).toBeGreaterThan(a4.namePt)
      expect(a3.namePt).toBeGreaterThan(6)
    }
    expect(buildTreeSheet({ persons: oila(39), title: 'Sinov', format: 'a4' }).namePt).toBeGreaterThan(6)
  })
})

// ── Oila o'zgarganda bog'lanish buzilmasin ───────────────────────
// Chiziq bo'laklari va qutilarni drawTree chizganidek yig'ib beradi
function chizilgani(P) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  const plan = planSheet(doc, P, [{ w: 277, h: 170 }])
  const chiziq = []
  const quti = []
  const line = doc.line.bind(doc)
  const rect = doc.roundedRect.bind(doc)
  doc.line = (x1, y1, x2, y2, ...q) => {
    chiziq.push({ x1, y1, x2, y2, w: doc.getLineWidth() })
    return line(x1, y1, x2, y2, ...q)
  }
  doc.roundedRect = (x, y, w, h, ...q) => {
    quti.push({ x, y, w, h })
    return rect(x, y, w, h, ...q)
  }
  drawTree(doc, plan, 0, 0)
  return { chiziq, quti }
}

describe('nikohlar', () => {
  // Aynan shu joylashuvlarda chiziq ilgari kelinning qutisi ortidan o'tardi
  it.each([[5, 14, 2], [7, 14, 3], [9, 4, 6], [11, 8, 8]])(
    '%i ajdod, %i farzand: %i-ajdodga juft qo\'shilsa, chiziq qutini kesmaydi', (n, bolalar, i) => {
      const k = (id, gender, o = {}) =>
        ({ id, first_name: 'Ali', last_name: 'Karimov', gender, families: [], ...o })
      const P = Array.from({ length: n }, (_, j) => k(j + 1, 'male', { father_id: j || null }))
      for (let j = 0; j < bolalar; j++) {
        P.push(k(50 + j, 'male', { father_id: n, birth_date: '1950-05-05' }))
        P.push(k(80 + j, 'male', { father_id: 50 + j }))
      }
      P[i].families = [{ id: 1, partner_id: 100 }]
      P.push(k(100, 'female', { families: [{ id: 1, partner_id: P[i].id }],
        birth_date: '1950-05-05', death_date: '1990-01-01', deceased: true }))
      const { chiziq, quti } = chizilgani(P)
      const e = 0.05
      const kesadi = chiziq.filter(c => c.w > 0.3 && Math.hypot(c.x2 - c.x1, c.y2 - c.y1) > 5 &&
        quti.some(b => b.h > 2 &&
          Math.max(c.x1, c.x2) > b.x + e && Math.min(c.x1, c.x2) < b.x + b.w - e &&
          Math.max(c.y1, c.y2) > b.y + e && Math.min(c.y1, c.y2) < b.y + b.h - e))
      expect(chiziq.length).toBeGreaterThan(0)
      expect(kesadi).toEqual([])
    })

  it('qayta turmush: ikkala eridan farzandlar ham ona bilan ko\'rinadi, hech kim ikki marta sanalmaydi', () => {
    const k = (id, gender, o = {}) => ({ id, first_name: 'Ali', last_name: 'Karimov', gender, families: [], ...o })
    const P = [
      k(1, 'male', { families: [{ id: 1, partner_id: 2 }] }),
      k(2, 'female', { families: [{ id: 1, partner_id: 1 }, { id: 2, partner_id: 3 }] }),
      k(3, 'male', { families: [{ id: 2, partner_id: 2 }] }),
      k(4, 'male', { father_id: 1, mother_id: 2 }),
      k(5, 'male', { father_id: 3, mother_id: 2 }),
    ]
    const units = buildUnits(P)
    const hamma = []
    const yur = u => { hamma.push(u); u.children.forEach(yur) }
    units.forEach(yur)
    for (const [otasi, bola] of [[1, 4], [3, 5]]) {
      const u = hamma.find(x => x.children.some(c => c.people.some(p => p.id === bola)))
      expect(u.people.map(p => p.id)).toEqual(expect.arrayContaining([otasi, 2]))
    }
  })
})

describe('avlodma-avlod qatorlar', () => {
  const reja = P => planSheet(new jsPDF({ unit: 'mm', format: 'a4' }), P, [{ w: 277, h: 170 }])

  it('oddiy oila qatorlarda chiqadi: bir avlod bitta balandlikda, farzand ota-onasidan pastda', () => {
    const P = oila(30)
    const plan = reja(P)
    expect(plan.rows).toBe(true)
    const y = Object.fromEntries(plan.o.boxes.map(b => [b.p.id, b.y]))
    P.forEach(p => {
      if (p.father_id) expect(y[p.id]).toBeGreaterThan(y[p.father_id])
      p.families.forEach(f => expect(y[p.id]).toBe(y[f.partner_id]))
    })
  })

  it('aka-uka farzand raqami tartibida chapdan o\'ngga', () => {
    const P = oila(30)
    const x = Object.fromEntries(reja(P).o.boxes.map(b => [b.p.id, b.x]))
    P.filter(p => p.child_number > 1 && p.father_id).forEach(p => {
      const katta = P.find(q => q.father_id === p.father_id && q.child_number === p.child_number - 1)
      expect(x[p.id]).toBeGreaterThan(x[katta.id])
    })
  })

  it('turli avlodlar nikohida pastga cho\'zilgan chiziq aka-ukaning qutisini kesmaydi', () => {
    // 3 — uch avlod pastdagi odamning xotini: uning qatoriga tushadi,
    // aka-ukalari va ularning farzandlari esa o'z joyida qoladi
    const k = (id, gender, o = {}) => ({ id, first_name: 'Ali', last_name: 'Karimov', gender, families: [], ...o })
    const P = [k(1, 'male'),
      ...[2, 3, 4, 5].map((id, i) => k(id, id === 3 ? 'female' : 'male', { father_id: 1, child_number: i + 1 })),
      k(6, 'male', { father_id: 2, child_number: 1 }), k(7, 'male', { father_id: 2, child_number: 2 }),
      k(8, 'male', { father_id: 6, child_number: 1 }), k(9, 'male', { father_id: 4, child_number: 1 }),
      k(10, 'male'), k(11, 'male', { father_id: 10 }), k(12, 'male', { father_id: 11 }), k(13, 'male', { father_id: 12 })]
    P[2].families.push({ partner_id: 13 })
    P[12].families.push({ partner_id: 3 })
    const plan = reja(P)
    expect(plan.rows).toBe(true)
    const { boxes, links } = plan.o
    links.forEach(l => l.to.forEach(({ x, y }) => boxes.forEach(b => {
      const kesadi = x > b.x + 0.01 && x < b.x + plan.M.bw - 0.01 && b.y < y - 0.01 && b.y + b.h > l.busY + 0.01
      expect(kesadi).toBe(false)
    })))
  })

  it('burchakda farzand raqami yoziladi, raqami yo\'q odamda nishon yo\'q', () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const yozuv = []
    const asl = doc.text.bind(doc)
    doc.text = (s, ...q) => { yozuv.push(s); return asl(s, ...q) }
    const P = [{ id: 1, first_name: 'Ali', gender: 'male' },
      { id: 2, first_name: 'Vali', gender: 'male', father_id: 1, child_number: 14 }]
    drawTree(doc, planSheet(doc, P, [{ w: 277, h: 170 }]), 0, 0)
    expect(yozuv.filter(s => /^\d+$/.test(s))).toEqual(['14'])
  })
})
