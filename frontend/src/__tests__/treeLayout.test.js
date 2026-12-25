/**
 * pages/user/tree/treeLayout.js — daraxtni chizishdan oldingi
 * sof hisoblar. React yo'q, shuning uchun to'g'ridan-to'g'ri
 * tekshirish mumkin.
 */
import { describe, it, expect } from 'vitest'
import { focusFilter, computeGenerations, centerRows, buildLayout } from '../pages/user/tree/treeLayout'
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

describe('buildLayout — er-xotin yonma-yon', () => {
  const k = (id, gender, o = {}) => ({ id, full_name: `K${id}`, gender, families: [], ...o })
  const nikoh = (P, a, b) => {
    P.find(p => p.id === a).families.push({ partner_id: b })
    P.find(p => p.id === b).families.push({ partner_id: a })
  }
  const joy = (P, focusId = null) => {
    const { nodes } = buildLayout(P, new Set(), () => {}, false, () => {}, focusId, () => {})
    return Object.fromEntries(centerRows(nodes).filter(n => n.type === 'personNode')
      .map(n => [n.data.id, n.position]))
  }
  // Ustma-ust tushmagan va orasiga hech kim kirmagan
  const yonma = (J, a, b) => {
    expect(J[a].y).toBe(J[b].y)
    const [l, r] = [J[a].x, J[b].x].sort((x, y) => x - y)
    expect(r - l).toBeGreaterThanOrEqual(PW)
    Object.entries(J).forEach(([id, p]) => {
      if (+id !== a && +id !== b && p.y === J[a].y) expect(p.x > l && p.x < r).toBe(false)
    })
  }
  const oila = () => [k(1, 'male'), k(2, 'female'),
    ...[3, 4, 5, 6].map((id, i) => k(id, i === 2 ? 'female' : 'male', { father_id: 1, mother_id: 2, child_number: i + 1 }))]

  it('farzandsiz kelin erining yonida, avlodining oxirida emas', () => {
    const P = [...oila(), k(20, 'female')]
    nikoh(P, 3, 20)
    const J = joy(P)
    yonma(J, 3, 20)
    expect(J[3].x).toBeLessThan(J[20].x)
  })

  it('farzandsiz kuyov xotinining chap tomonida', () => {
    const P = [...oila(), k(20, 'male')]
    nikoh(P, 5, 20)
    const J = joy(P)
    yonma(J, 5, 20)
    expect(J[20].x).toBeLessThan(J[5].x)
  })

  it.each([[false], [true]])('ikki xotin erining ikki yonida, birinchi avlodga chiqib ketmaydi (farzandli: %s)', farzandli => {
    const P = [...oila(), k(20, 'female'), k(21, 'female')]
    nikoh(P, 4, 20)
    nikoh(P, 4, 21)
    if (farzandli) P.push(k(30, 'male', { father_id: 4, mother_id: 20 }), k(31, 'male', { father_id: 4, mother_id: 21 }))
    const J = joy(P)
    yonma(J, 4, 20)
    yonma(J, 4, 21)
    expect(J[20].y).toBeGreaterThan(J[1].y)
  })

  it('aka-uka farzand raqami bo\'yicha turadi, hech kim ustma-ust tushmaydi', () => {
    const P = [...oila(), k(20, 'female'), k(21, 'female')]
    nikoh(P, 3, 20)
    nikoh(P, 6, 21)
    const J = joy(P)
    expect([3, 4, 5, 6].map(id => J[id].x)).toEqual([3, 4, 5, 6].map(id => J[id].x).sort((a, b) => a - b))
    const qator = Object.values(J).filter(p => p.y === J[3].y).map(p => p.x).sort((a, b) => a - b)
    qator.slice(1).forEach((x, i) => expect(x - qator[i]).toBeGreaterThanOrEqual(PW))
  })

  it('ota-onasi ko\'rinmayotgan odam ham o\'z farzandidan yuqorida', () => {
    const g = computeGenerations([{ id: 3, father_id: 1 }, { id: 4, father_id: 3 }])
    expect(g).toEqual({ 3: 0, 4: 1 })
  })
})
