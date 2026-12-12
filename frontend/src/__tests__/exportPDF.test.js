/**
 * utils/exportPDF.js — shajara kitobining ikki eng nozik joyi.
 *
 * Ikkisi ham haqiqatan buzilgan edi:
 *   - kidLayout: uzun ismlar kartadan chiqib, o'rtasidan kesilgan
 *     ("Abdumannotov Muhammadjon..." kabi);
 *   - packPages: yozuv balandligi qat'iy bo'lgani uchun farzandlar
 *     ro'yxati sahifaga sig'may, "va yana 3 nafar" deb qisqargan.
 */
import { describe, it, expect } from 'vitest'
import { kidLayout, packPages } from '../utils/exportPDF'

// jsPDF o'rniga: harf kengligi shriftga emas, belgilar soniga bog'liq.
// Bu kidLayout ichidagi qarorlar uchun yetarli — u faqat
// getTextWidth natijasiga qaraydi.
function soxtaDoc(bittaHarfKengligi = 2) {
  let oLcham = 10
  return {
    setFont() {},
    setFontSize(x) { oLcham = x },
    getTextWidth(matn) { return matn.length * bittaHarfKengligi * (oLcham / 10) },
  }
}

const ism = (n) => 'A'.repeat(n)

describe('kidLayout', () => {
  it('farzand yo\'q bo\'lsa hech narsa chizilmaydi', () => {
    expect(kidLayout(soxtaDoc(), [], 160)).toEqual({ cols: 0, rows: 0, size: 0 })
  })

  it('bir-ikki farzand bitta ustunda', () => {
    expect(kidLayout(soxtaDoc(), [ism(10)], 160).cols).toBe(1)
    expect(kidLayout(soxtaDoc(), [ism(10), ism(10)], 160).cols).toBe(1)
  })

  it('qisqa ismlar ko\'p bo\'lsa uch ustunga bo\'linadi', () => {
    const kop = Array.from({ length: 12 }, () => ism(8))
    expect(kidLayout(soxtaDoc(1), kop, 180).cols).toBe(3)
  })

  it('uzun ismlar sig\'masa ustun soni kamayadi — ism kesilmaydi', () => {
    const uzun = Array.from({ length: 12 }, () => ism(60))
    const j = kidLayout(soxtaDoc(2), uzun, 180)
    expect(j.cols).toBe(1)
  })

  it('har qanday son va uzunlikda ishonchli natija qaytadi', () => {
    // Oxirgi tanlov har doim 1 ustun bo'lishi kerak — aks holda
    // hech bir variant mos kelmasa undefined qaytib ketadi
    for (const son of [1, 2, 3, 6, 7, 16, 40]) {
      for (const uzunlik of [3, 20, 100, 400]) {
        const j = kidLayout(soxtaDoc(3), Array.from({ length: son }, () => ism(uzunlik)), 120)
        expect(j, `${son} ta ism, ${uzunlik} harf`).toBeTruthy()
        expect(j.cols).toBeGreaterThanOrEqual(1)
        expect(j.rows).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it('qatorlar soni chegaradan oshmaydi', () => {
    const juda = Array.from({ length: 200 }, () => ism(5))
    expect(kidLayout(soxtaDoc(1), juda, 180).rows).toBeLessThanOrEqual(12)
  })

  it('ustun soni ko\'paysa shrift kichrayadi', () => {
    const bir = kidLayout(soxtaDoc(2), [ism(10), ism(10)], 180)
    const uch = kidLayout(soxtaDoc(1), Array.from({ length: 12 }, () => ism(6)), 180)
    expect(uch.size).toBeLessThan(bir.size)
  })
})

// packPages dagi chegaralar (exportPDF.js bilan bir xil)
const YUQORI_BIRINCHI = 68
const YUQORI_KEYINGI  = 36
const PAST            = 272
const ORALIQ          = 8

const yozuv = (h, id) => ({ id, plan: { h } })

describe('packPages', () => {
  it('bo\'sh ro\'yxatda bo\'sh natija', () => {
    expect(packPages([])).toEqual([])
  })

  // Oddiy ketma-ketlikda xato yashirinib qolishi mumkin: bir marta
  // qat'iy balandlik bilan buzib sinadim va test o'tib ketdi.
  // Shuning uchun bo'ylar tasodifiy — lekin urug'i qat'iy, ya'ni
  // test har safar bir xil ishlaydi.
  const tasodif = (urug) => () => {
    urug = (urug * 1103515245 + 12345) & 0x7fffffff
    return urug / 0x7fffffff
  }

  it('hech bir yozuv sahifa chegarasidan chiqmaydi', () => {
    for (const urug of [1, 7, 42, 99, 12345]) {
      const r = tasodif(urug)
      const yozuvlar = Array.from({ length: 60 },
        (_, i) => yozuv(Math.round(40 + r() * 180), `${urug}-${i}`))

      packPages(yozuvlar).forEach((sahifa, n) => {
        sahifa.forEach(it => {
          expect(it.y, `urug ${urug}, sahifa ${n + 1}`)
            .toBeGreaterThanOrEqual(n === 0 ? YUQORI_BIRINCHI : YUQORI_KEYINGI)
          // Yolg'iz ulkan yozuv sahifaga sig'masligi mumkin — u alohida
          // holat; qolgan hamma yozuv chegara ichida bo'lishi kerak
          if (sahifa.length > 1 || it.plan.h <= PAST - YUQORI_BIRINCHI) {
            expect(it.y + it.plan.h, `urug ${urug}, sahifa ${n + 1}, yozuv ${it.id}`)
              .toBeLessThanOrEqual(PAST)
          }
        })
      })
    }
  })

  it('bitta yozuv ham yo\'qolmaydi va tartib saqlanadi', () => {
    const asl = Array.from({ length: 37 }, (_, i) => yozuv(50 + i * 3, i))
    const chiqqan = packPages(asl).flat().map(it => it.id)
    expect(chiqqan).toEqual(asl.map(it => it.id))
  })

  it('sahifaga sig\'maydigan ulkan yozuv ham tashlab ketilmaydi', () => {
    // Bir sahifaga sig'masligi aniq — lekin kitobdan tushib qolmasligi kerak
    const sahifalar = packPages([yozuv(60, 'a'), yozuv(500, 'ulkan'), yozuv(60, 'b')])
    expect(sahifalar.flat().map(it => it.id)).toEqual(['a', 'ulkan', 'b'])
  })

  it('yozuvlar bir-birining ustiga chiqmaydi', () => {
    packPages(Array.from({ length: 30 }, (_, i) => yozuv(70 + (i % 5) * 30, i)))
      .forEach(sahifa => {
        for (let i = 1; i < sahifa.length; i++) {
          const oldin = sahifa[i - 1]
          expect(sahifa[i].y).toBeGreaterThanOrEqual(oldin.y + oldin.plan.h)
          expect(sahifa[i].y - (oldin.y + oldin.plan.h)).toBeCloseTo(ORALIQ, 6)
        }
      })
  })

  it('baland yozuvlar ko\'p sahifa talab qiladi', () => {
    const past  = packPages(Array.from({ length: 12 }, (_, i) => yozuv(60, i))).length
    const baland = packPages(Array.from({ length: 12 }, (_, i) => yozuv(180, i))).length
    expect(baland).toBeGreaterThan(past)
  })
})
