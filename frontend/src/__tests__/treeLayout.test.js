/**
 * pages/user/tree/treeLayout.js — daraxtni chizishdan oldingi
 * sof hisoblar. React yo'q, shuning uchun to'g'ridan-to'g'ri
 * tekshirish mumkin.
 */
import { describe, it, expect } from 'vitest'
import { focusFilter, computeGenerations, centerRows } from '../pages/user/tree/treeLayout'
import { PW } from '../pages/user/tree/treeConstants'

// Besh avlodlik tik chiziq + bir chetdagi odam
const ZANJIR = [
  { id: 1, full_name: 'Avlod1' },
  { id: 2, full_name: 'Avlod2', father_id: 1 },
  { id: 3, full_name: 'Avlod3', father_id: 2, families: [{ partner_id: 30 }] },
  // API `families` ni ikki tomonga ham beradi (serializers.py::get_families)
  { id: 30, full_name: 'Kelin3', families: [{ partner_id: 3 }] },
  { id: 4, full_name: 'Avlod4', father_id: 3, mother_id: 30 },
  { id: 5, full_name: 'Avlod5', father_id: 4 },
  { id: 99, full_name: 'Begona' },
]

describe('focusFilter', () => {
  it('focusId berilmasa hammani qaytaradi', () => {
    expect(focusFilter(ZANJIR, null)).toHaveLength(ZANJIR.length)
  })

  it('tanlangan odamning o\'zi albatta qoladi', () => {
    const q = focusFilter(ZANJIR, 3, 1).map(p => p.id)
    expect(q).toContain(3)
  })

  it('bir avlod chuqurlikda faqat yaqinlari qoladi', () => {
    const q = focusFilter(ZANJIR, 3, 1).map(p => p.id).sort((a, b) => a - b)
    // ota (2), o'zi (3), turmush o'rtog'i (30), farzandi (4)
    expect(q).toEqual([2, 3, 4, 30])
  })

  it('chuqurlik oshsa uzoqroq avlodlar qo\'shiladi', () => {
    const q = focusFilter(ZANJIR, 3, 2).map(p => p.id).sort((a, b) => a - b)
    expect(q).toEqual([1, 2, 3, 4, 5, 30])
  })

  it('bog\'liq bo\'lmagan odam hech qachon qo\'shilmaydi', () => {
    for (const chuqurlik of [1, 2, 5, 10]) {
      expect(focusFilter(ZANJIR, 3, chuqurlik).map(p => p.id)).not.toContain(99)
    }
  })

  it('mavjud bo\'lmagan id da yiqilmaydi', () => {
    expect(() => focusFilter(ZANJIR, 12345, 3)).not.toThrow()
  })
})

// Diqqat: daraxt varianti 0 dan, familyStats varianti 1 dan sanaydi.
// Ikkisi turli joyda ishlatiladi; bu test o'sha farqni qayd etib turadi.
describe('computeGenerations (daraxt varianti, 0 dan sanaydi)', () => {
  it('tik zanjirni ketma-ket raqamlaydi', () => {
    const g = computeGenerations(ZANJIR)
    expect(g[1]).toBe(0)
    expect(g[2]).toBe(1)
    expect(g[3]).toBe(2)
    expect(g[4]).toBe(3)
    expect(g[5]).toBe(4)
  })

  it('turmush o\'rtog\'i juftining avlodida', () => {
    const g = computeGenerations(ZANJIR)
    expect(g[30]).toBe(g[3])
  })

  it('halqa (o\'zi o\'ziga ota) cheksiz aylanmaydi', () => {
    // Ma'lumotda xato bo'lishi mumkin — tizim qotib qolmasligi kerak
    const halqa = [
      { id: 1, father_id: 2 },
      { id: 2, father_id: 1 },
    ]
    expect(() => computeGenerations(halqa)).not.toThrow()
  })
})

describe('centerRows', () => {
  const tugun = (id, x, gen) => ({
    id: `p-${id}`, type: 'personNode', position: { x, y: gen * 100 },
    data: { _gen: gen },
  })

  it('har qatorni nol atrofiga markazlashtiradi', () => {
    const n = centerRows([tugun(1, 0, 1), tugun(2, 400, 1), tugun(3, 800, 1)])
    const markazlar = n.map(nd => nd.position.x + PW / 2)
    const orta = (Math.min(...markazlar) + Math.max(...markazlar)) / 2
    expect(Math.abs(orta)).toBeLessThan(0.001)
  })

  it('qatorlar bir-biridan mustaqil markazlashadi', () => {
    const n = centerRows([
      tugun(1, 0, 1),
      tugun(2, 0, 2), tugun(3, 1000, 2),
    ])
    const q1 = n.filter(nd => nd.data._gen === 1).map(nd => nd.position.x + PW / 2)
    const q2 = n.filter(nd => nd.data._gen === 2).map(nd => nd.position.x + PW / 2)
    expect(Math.abs((Math.min(...q1) + Math.max(...q1)) / 2)).toBeLessThan(0.001)
    expect(Math.abs((Math.min(...q2) + Math.max(...q2)) / 2)).toBeLessThan(0.001)
  })

  it('bitta tugunli qator aynan markazda', () => {
    const n = centerRows([tugun(1, 777, 1)])
    expect(n[0].position.x + PW / 2).toBeCloseTo(0, 6)
  })

  it('juftlik tuguni ota va ona o\'rtasida turadi', () => {
    const n = centerRows([
      tugun(1, 0, 1), tugun(2, 400, 1),
      { id: 'c-1', type: 'coupleNode', position: { x: 0, y: 50 },
        data: { fatherId: 1, motherId: 2 } },
    ])
    const ota = n.find(nd => nd.id === 'p-1').position.x + PW / 2
    const ona = n.find(nd => nd.id === 'p-2').position.x + PW / 2
    const juft = n.find(nd => nd.id === 'c-1')
    // CW/2 siljish qo'shilgani uchun markazini qaytaramiz
    expect(juft.position.x).toBeLessThan(Math.max(ota, ona))
    expect(juft.position.x).toBeGreaterThan(Math.min(ota, ona) - 100)
  })

  it('y koordinatalariga tegmaydi', () => {
    const n = centerRows([tugun(1, 0, 1), tugun(2, 400, 2)])
    expect(n.map(nd => nd.position.y)).toEqual([100, 200])
  })
})
