/** utils/lifeTimeline.js — hayot tarixi tartibi (profil, daraxt oynasi, kitob). */
import { describe, it, expect } from 'vitest'
import { buildLifeTimeline, lifeRows } from '../utils/lifeTimeline'

const ota = {
  birth_date: '1930-02-17', death_date: '2005-10-27',
  father_name: 'Sinov Ota', mother_name: 'Sinova Ona',
  children: [
    { id: 1, full_name: 'Birinchi', gender: 'male', birth_date: '1958-03-07' },
    { id: 2, full_name: 'Ikkinchi', gender: 'female', birth_date: null },
    { id: 3, full_name: 'Uchinchi', gender: 'male', birth_date: '1964-06-20' },
  ],
  families: [{ partner_name: 'Sinova Juft', wedding_date: null }],
  reminders: [],
}
const nomlar = p => buildLifeTimeline(p).map(e => e.label)

describe('buildLifeTimeline', () => {
  it("vafot doim oxirida, sanasi noma'lum nikoh farzanddan oldin", () => {
    expect(nomlar(ota)).toEqual([
      'Dunyoga keldi', 'Ota-onasi: Sinov Ota va Sinova Ona', 'Nikoh: Sinova Juft',
      'Farzand: Birinchi', 'Farzand: Ikkinchi', 'Farzand: Uchinchi', 'Vafot etdi',
    ])
  })

  it("ota-onasi qatorida shaxsning o'z tug'ilgan sanasi yozilmaydi", () => {
    expect(buildLifeTimeline(ota)[1].date).toBeNull()
  })

  it('yoshi va necha yil yashagani', () => {
    const t = buildLifeTimeline(ota)
    expect(t.find(e => e.label === 'Farzand: Birinchi').age).toBe(28)
    expect(t[t.length - 1]).toMatchObject({ lived: 75, age: null, date: '2005-10-27' })
  })

  it("hech qanday sana bo'lmasa ham tartib saqlanadi", () => {
    const p = { ...ota, birth_date: null, death_date: null, deceased: true,
      children: ota.children.map(c => ({ ...c, birth_date: null })) }
    expect(nomlar(p)).toEqual([
      'Ota-onasi: Sinov Ota va Sinova Ona', 'Nikoh: Sinova Juft',
      'Farzand: Birinchi', 'Farzand: Ikkinchi', 'Farzand: Uchinchi', "Vafot etgan, sanasi noma'lum",
    ])
  })

  it("nikoh ikki marta chiqmaydi, bir kunda tugagani oldin turadi", () => {
    const p = { birth_date: '1986-01-01',
      families: [{ partner_name: 'Juft', wedding_date: '2012-08-08' }],
      reminders: [
        { type: 'wedding', type_display: "To'y / Nikoh", date: '2012-08-08' },
        { type: 'birthday', type_display: "Tug'ilgan kun", date: '1986-01-01' },
        { type: 'uni_start', type_display: "O'qishga kirgan", date: '2005-09-01' },
        { type: 'school_end', type_display: 'Maktabni tugatgan', date: '2005-09-01' },
      ] }
    expect(nomlar(p)).toEqual(['Dunyoga keldi', 'Maktabni tugatgan', "O'qishga kirgan", 'Nikoh: Juft'])
  })
})

describe('lifeRows', () => {
  const ev = (type, date, note = '') => ({ type, date, note, type_display: type })

  it("boshlanishi va tugashi bitta qatorga yig'iladi", () => {
    // Bitta yilda bir maktab tugab, boshqasi boshlangan
    expect(lifeRows([
      ev('school_start', '1994-09-01'), ev('school_start', '2003-09-01'),
      ev('school_end', '2003-05-25'), ev('school_end', '2005-06-01'),
      ev('uni_start', '2005-09-01'), ev('uni_end', '2009-07-01'), ev('wedding', '2012-08-08'),
    ])).toEqual([
      { years: '1994-2003', text: "Maktabda o'qigan" },
      { years: '2003-2005', text: "Maktabda o'qigan" },
      { years: '2005-2009', text: 'Tahsil olgan' },
      { years: '2012', text: 'wedding' },
    ])
  })

  it("jufti yo'q voqea o'z nomi bilan qoladi, hech biri yo'qolmaydi", () => {
    expect(lifeRows([ev('school_end', '2003-05-25'), ev('work_start', '2010-01-01'), ev('hajj', '2015-01-01')]))
      .toEqual([
        { years: '2003', text: 'school_end' }, { years: '2010', text: 'work_start' }, { years: '2015', text: 'hajj' },
      ])
  })

  it('izoh joyning nomini aytadi, kasallik izohi kitobga chiqmaydi', () => {
    expect(lifeRows([
      ev('school_start', '1994-09-01', '5-maktab'), ev('school_end', '2003-05-25', '5-maktab'),
      ev('illness', '2010-01-01', 'maxfiy'),
    ])).toEqual([
      { years: '1994-2003', text: "Maktabda o'qigan: 5-maktab" }, { years: '2010', text: 'illness' },
    ])
  })

  it("ikki tomonda takror yozilgan joy nomi bir marta chiqadi", () => {
    expect(lifeRows([
      ev('school_start', '1994-09-01', '10-maktab'), ev('school_end', '2003-05-25', '10-maktab // 9-sinf'),
      ev('school_start', '2003-09-01', '13-maktab // 10-sinf'), ev('school_end', '2005-05-25', '13-maktab // 11-sinf'),
    ]).map(r => r.text)).toEqual([
      "Maktabda o'qigan: 10-maktab, 9-sinf", "Maktabda o'qigan: 13-maktab, 10-sinf, 11-sinf",
    ])
  })

  it("birinchi va ikkinchi ish bir vaqtda bo'lsa izoh bo'yicha juftlanadi", () => {
    expect(lifeRows([
      ev('work_start', '2000-01-01', 'A'), ev('work_start', '2002-01-01', 'B'),
      ev('work_end', '2005-01-01', 'A'), ev('work_end', '2008-01-01', 'B'),
    ]).map(r => `${r.years} ${r.text}`)).toEqual(['2000-2005 Ishlagan: A', '2002-2008 Ishlagan: B'])
  })
})
