import { describe, it, expect } from 'vitest'
import { QADAM, burchak, chegaralar, supur, sur, tushir, yoyil } from '../utils/qor'

const hajm = h => h.reduce((a, b) => a + b, 0) * QADAM

describe('qor uyumi', () => {
  it("tushgan qor yo'qolmaydi va chegaradan oshmaydi", () => {
    const cheg = chegaralar(300, 12)
    const h = new Float32Array(cheg.length)
    expect(tushir(h, cheg, 150, 40)).toBeCloseTo(0, 3)
    expect(hajm(h)).toBeCloseTo(40, 2)

    let qaytdi = 0
    for (let i = 0; i < 200; i++) qaytdi += tushir(h, cheg, 150, 40)
    expect(qaytdi).toBeGreaterThan(0)
    h.forEach((v, i) => expect(v).toBeLessThanOrEqual(cheg[i] + 1e-4))
  })

  it("chetlarda uyum yo'q, o'rtada to'liq", () => {
    const cheg = chegaralar(200, 10)
    expect(cheg[0]).toBe(0)
    expect(cheg.at(-1)).toBe(0)
    expect(Math.max(...cheg)).toBeCloseTo(10, 3)
  })

  it("tik uyum yoyiladi, umumiy qor o'zgarmaydi", () => {
    const cheg = chegaralar(200, 10)
    const h = new Float32Array(cheg.length)
    h[25] = 9
    for (let i = 0; i < 60; i++) yoyil(h, cheg)
    expect(h[25]).toBeLessThan(5)
    expect(hajm(h)).toBeCloseTo(9 * QADAM, 1)
  })

  it("supurilgan joy pasayadi, uzoqdagi qor turadi", () => {
    const h = new Float32Array(51).fill(8)
    expect(supur(h, 100, 20, 1)).toBeGreaterThan(0)
    expect(h[25]).toBe(0)
    expect(h[0]).toBe(8)
  })

  it("kursor qorni oldinga suradi: orqasi toza, oldida uyum, hajm yo'qolmaydi", () => {
    const h = new Float32Array(101).fill(8), avval = hajm(h)
    const n = sur(h, 100, 160, 14, 20)
    expect(h[32]).toBe(0)
    expect(h[45]).toBeGreaterThan(8)
    expect(h[10]).toBe(8)
    expect(hajm(h) + n.tokildi + n.chetdan).toBeCloseTo(avval, 1)
  })

  it('yuza chetigacha surilgan qor chetdan tushadi, chapga ham', () => {
    for (const [xa, xb] of [[200, 398], [200, 2]]) {
      const h = new Float32Array(101).fill(8)
      const n = sur(h, xa, xb, 14, 20)
      expect(n.chetdan).toBeGreaterThan(100)
    }
  })

  it("tik urilganda qor surilmay, shu joydan to'kiladi", () => {
    const h = new Float32Array(101).fill(8), avval = hajm(h)
    const n = sur(h, 200, 200, 14, 20, 0)
    expect(n.tokildi).toBeCloseTo(avval - hajm(h), 1)
    expect(n.chetdan).toBe(0)
  })

  it('yumaloq burchak: chetda radiusga teng, ichkarida nol', () => {
    expect(burchak(0, 100, 16)).toBeCloseTo(16)
    expect(burchak(16, 100, 16)).toBe(0)
    expect(burchak(100, 100, 16)).toBeCloseTo(16)
  })
})
