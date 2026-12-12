/**
 * utils/duplicates.js — saqlashdan oldingi takror tekshiruvi.
 *
 * Eng muhim shart: BEKORGA ogohlantirmaslik. Shajarada bobo nomini
 * olgan nabira juda ko'p uchraydi; har safar "takror" deb chiqsa,
 * foydalanuvchi ogohlantirishni o'qimay bosib ketadi.
 */
import { describe, it, expect } from 'vitest'
import { nomNormal, masofa, oxshashlik, oxshashlarniTop } from '../utils/duplicates'

describe('nomNormal', () => {
  it('tutuq belgisining har xil shaklini bir xil qiladi', () => {
    const kutilgan = nomNormal("O'tkir")
    for (const yozilish of ['O`tkir', 'O’tkir', 'Oʻtkir', 'Otkir', 'ótkir']) {
      expect(nomNormal(yozilish)).toBe(kutilgan)
    }
  })

  it('x va h ni birlashtiradi (Xasan = Hasan)', () => {
    expect(nomNormal('Xasan')).toBe(nomNormal('Hasan'))
    expect(nomNormal('Xoliq')).toBe(nomNormal('Holiq'))
  })

  it('katta-kichik harf va ortiqcha bo\'shliqlar ahamiyatsiz', () => {
    expect(nomNormal('  MATAYEV   Elyor ')).toBe('matayev elyor')
  })

  it('bo\'sh qiymatlarda yiqilmaydi', () => {
    expect(nomNormal(null)).toBe('')
    expect(nomNormal(undefined)).toBe('')
    expect(nomNormal('')).toBe('')
  })
})

describe('masofa', () => {
  it('bir xil so\'zlar uchun nol', () => {
    expect(masofa('matayev', 'matayev')).toBe(0)
  })

  it('bitta harf farqi — bir', () => {
    expect(masofa('matayev', 'matoyev')).toBe(1)
  })

  it('chegaradan oshsa chegara+1 qaytaradi (tezlik uchun)', () => {
    expect(masofa('abdumannonov', 'qoraboyev', 3)).toBe(4)
  })

  it('uzunlik farqi katta bo\'lsa darhol to\'xtaydi', () => {
    expect(masofa('ali', 'abdurahmonjonov', 3)).toBe(4)
  })
})

const ODAM = (q) => ({ id: 1, last_name: 'Matayev', first_name: 'Elyor', ...q })

describe('oxshashlik — topishi kerak', () => {
  it('aynan bir xil ism-familiya va sana', () => {
    const n = oxshashlik(
      { last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' },
      ODAM({ birth_date: '1990-05-05' }),
    )
    expect(n).toBeTruthy()
    expect(n.ball).toBeGreaterThanOrEqual(80)
    expect(n.sabab).toMatch(/sana ham bir xil/)
  })

  it('yozilish farqi bilan (O\'tkir / Otkir)', () => {
    const n = oxshashlik(
      { last_name: 'Qoraboyev', first_name: "O'tkir", birth_date: '1975-01-01' },
      { id: 2, last_name: 'Qoraboyev', first_name: 'Otkir', birth_date: '1975-01-01' },
    )
    expect(n).toBeTruthy()
  })

  it('bitta harf xatosi bilan', () => {
    const n = oxshashlik(
      { last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' },
      ODAM({ last_name: 'Matoyev', birth_date: '1990-05-05' }),
    )
    expect(n).toBeTruthy()
  })

  it('familiya-ism tartibi almashtirilgan bo\'lsa ham', () => {
    const n = oxshashlik(
      { last_name: 'Elyor', first_name: 'Matayev', birth_date: '1990-05-05' },
      ODAM({ birth_date: '1990-05-05' }),
    )
    expect(n).toBeTruthy()
  })

  it('sana yo\'q bo\'lsa ham ism bir xil bo\'lsa ogohlantiradi', () => {
    expect(oxshashlik({ last_name: 'Matayev', first_name: 'Elyor' }, ODAM())).toBeTruthy()
  })
})

describe('oxshashlik — bekorga ogohlantirmasligi kerak', () => {
  it('bobo nomini olgan nabira (sana ochiq-oydin boshqa)', () => {
    const n = oxshashlik(
      { last_name: 'Matayev', first_name: 'Elyor', birth_date: '2015-03-10' },
      ODAM({ birth_date: '1940-03-10' }),
    )
    expect(n).toBeNull()
  })

  it('faqat familiyasi bir xil aka-ukalar', () => {
    expect(oxshashlik(
      { last_name: 'Matayev', first_name: 'Jahongir' },
      ODAM(),
    )).toBeNull()
  })

  it('faqat ismi bir xil, familiyasi boshqa', () => {
    expect(oxshashlik(
      { last_name: 'Qoraboyev', first_name: 'Elyor' },
      ODAM(),
    )).toBeNull()
  })

  it('butunlay boshqa odam', () => {
    expect(oxshashlik(
      { last_name: 'Abdumannonov', first_name: 'Jahongir', birth_date: '1960-01-01' },
      ODAM({ birth_date: '1990-05-05' }),
    )).toBeNull()
  })

  it('ism bo\'sh bo\'lsa hech narsa qaytmaydi', () => {
    expect(oxshashlik({ last_name: '', first_name: '' }, ODAM())).toBeNull()
    expect(oxshashlik({}, ODAM())).toBeNull()
  })
})

describe('oxshashlarniTop', () => {
  const ROYXAT = [
    { id: 1, last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' },
    { id: 2, last_name: 'Matoyev', first_name: 'Elyor', birth_date: '1990-05-05' },
    { id: 3, last_name: 'Matayev', first_name: 'Jahongir', birth_date: '1992-01-01' },
    { id: 4, last_name: 'Qoraboyev', first_name: 'Otkir', birth_date: '1975-01-01' },
  ]

  it('kuchlisidan boshlab qaytaradi', () => {
    const n = oxshashlarniTop(
      { last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' }, ROYXAT)
    expect(n.length).toBeGreaterThanOrEqual(2)
    expect(n[0].shaxs.id).toBe(1)                 // aynan mos
    expect(n[0].ball).toBeGreaterThanOrEqual(n[1].ball)
  })

  it('tahrirlashda shaxsning o\'zini takror deb ko\'rsatmaydi', () => {
    const n = oxshashlarniTop(
      { id: 1, last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' }, ROYXAT)
    expect(n.map(x => x.shaxs.id)).not.toContain(1)
  })

  it('o\'xshash bo\'lmasa bo\'sh ro\'yxat', () => {
    expect(oxshashlarniTop(
      { last_name: 'Yangiyev', first_name: 'Sardor', birth_date: '2000-01-01' }, ROYXAT))
      .toEqual([])
  })

  it('noto\'g\'ri kiritmada yiqilmaydi', () => {
    expect(oxshashlarniTop(null, ROYXAT)).toEqual([])
    expect(oxshashlarniTop({ first_name: 'A' }, null)).toEqual([])
    expect(oxshashlarniTop({ first_name: 'Elyor' }, [null, undefined])).toEqual([])
  })

  it('cheklovdan ko\'p qaytarmaydi', () => {
    const kop = Array.from({ length: 20 }, (_, i) => (
      { id: 100 + i, last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' }))
    expect(oxshashlarniTop(
      { last_name: 'Matayev', first_name: 'Elyor', birth_date: '1990-05-05' }, kop, 3))
      .toHaveLength(3)
  })
})

// Ro'yxat API alohida bo'laklarni bermaydi, faqat full_name beradi.
// Buni e2e test ochib berdi: avval mantiq faqat last_name/first_name
// ga qarardi, ya'ni haqiqiy ma'lumotda hech narsa topmasdi.
describe('full_name bilan kelgan yozuvlar', () => {
  const RO_YXAT_API = [
    { id: 1, full_name: 'Sinovov Bobo',   birth_date: '1940-03-15' },
    { id: 2, full_name: 'Sinovova Buvi',  birth_date: '1945-06-20' },
    { id: 3, full_name: 'Sinovov Ota',    birth_date: '1970-01-05' },
  ]

  it('forma bo\'laklari API full_name bilan solishtiriladi', () => {
    const n = oxshashlarniTop(
      { last_name: 'Sinovov', first_name: 'Bobo', birth_date: '1940-03-15' },
      RO_YXAT_API)
    expect(n).toHaveLength(1)
    expect(n[0].shaxs.id).toBe(1)
  })

  it('boshqa odam baribir topilmaydi', () => {
    expect(oxshashlarniTop(
      { last_name: 'Sinovov', first_name: 'Ota', birth_date: '1970-01-05' },
      RO_YXAT_API).map(x => x.shaxs.id)).toEqual([3])
    expect(oxshashlarniTop(
      { last_name: 'Yangiyev', first_name: 'Sardor', birth_date: '2000-01-01' },
      RO_YXAT_API)).toEqual([])
  })

  it('ikki tomon ham full_name bo\'lsa ham ishlaydi', () => {
    expect(oxshashlarniTop(
      { full_name: 'Sinovov Bobo', birth_date: '1940-03-15' },
      RO_YXAT_API).map(x => x.shaxs.id)).toEqual([1])
  })
})
