import { describe, it, expect } from 'vitest'
import { buildGraph, munosabat, qisqaIsmlar } from '../utils/kinship'

// Uydirma oila. [id, jins, ota, ona, tug'ilgan yil, juftlar, farzand raqami]
const oila = [
  [1, 'male', null, null, null, [2]], [2, 'female', null, null, null, [1]],
  // 1+2 farzandlari: 3 o'g'il, 4 o'g'il, 5 qiz
  [3, 'male', 1, 2, 1950, [6]], [4, 'male', 1, 2, 1955, [40]], [5, 'female', 1, 2, 1960, [41]],
  [6, 'female', 7, 8, null, [3]], [7, 'male', null, null, null, [8]], [8, 'female', null, null, null, [7]],
  // 6 ning ukasi va singlisi — yili noma'lum, raqami bor
  [9, 'male', 7, 8, null, [], 2], [10, 'female', 7, 8, null, [], 3],
  [11, 'male', 3, 6, 1975, [30]], [12, 'female', 3, 6, 1978, [31]], [13, 'male', 4, 40, 1980, []],
  [14, 'male', 41, 5, 1985, []], [15, 'male', 9, null, 1985, []], [16, 'female', null, 10, 1986, []],
  [20, 'male', 11, 30, 2000, []], [21, 'female', 13, null, 2005, []],
  [22, 'male', 20, null, 2025, []], [23, 'male', 22, null, null, []],
  [30, 'female', null, null, null, [11]], [31, 'male', null, null, null, [12]],
  [40, 'female', null, null, null, [4]], [41, 'male', null, null, null, [5]],
  [99, 'male', null, null, null, []],
]
const graf = buildGraph(oila.map(([id, gender, father_id, mother_id, yil, juft, child_number = 0]) => ({
  id, gender, father_id, mother_id, child_number, first_name: `Ism${id}`, full_name: `Fam Ism${id}`,
  birth_date: yil ? `${yil}-01-01` : null, families: juft.map(partner_id => ({ partner_id })),
})))
/** x y ga kim */
const kim = (x, y) => munosabat(x, y, graf).ab

describe('qarindoshlik nomi', () => {
  it.each([
    [1, 3, 'otasi'], [2, 3, 'onasi'], [3, 1, "o'g'li"], [5, 1, 'qizi'],
    [1, 11, 'bobosi'], [8, 11, 'buvisi'], [1, 20, 'katta bobosi'], [1, 22, '4-avlod ajdodi'],
    [11, 1, 'nabirasi'], [20, 1, 'evarasi'], [22, 1, 'chevarasi'], [23, 1, 'duvarasi'],
  ])('%i → %i: to\'g\'ri chiziq — %s', (x, y, nom) => expect(kim(x, y)).toBe(nom))

  it.each([
    [3, 4, 'akasi'], [4, 3, 'ukasi'],
    [3, 5, 'akasi'], [5, 3, 'singlisi'],   // ilgari "Opasining akasi" chiqardi
    [9, 10, 'akasi'], [10, 9, 'singlisi'], // yili yo'q — raqamdan
    [6, 9, 'opa-singlisi'], [9, 6, 'aka-ukasi'], // qaysi biri kattaligi noma'lum
  ])('%i → %i: tug\'ishganlar — %s', (x, y, nom) => expect(kim(x, y)).toBe(nom))

  it.each([
    [4, 11, 'amakisi'], [5, 11, 'ammasi'], [9, 11, "tog'asi"], [10, 11, 'xolasi'],
    [11, 4, 'jiyani'], [4, 20, 'otasining amakisi'], [20, 4, 'akasining nabirasi'],
    [9, 20, "otasining tog'asi"], [4, 23, 'katta bobosining amakisi'], [23, 4, 'akasining chevarasi'],
  ])('%i → %i: amaki va jiyan — %s', (x, y, nom) => expect(kim(x, y)).toBe(nom))

  it.each([
    [13, 11, 'amakivachchasi'], [14, 11, 'ammavachchasi'],
    [15, 11, "tog'avachchasi"], [16, 11, 'xolavachchasi'],
    [11, 14, "tog'avachchasi"], [11, 16, 'xolavachchasi'],
    [13, 20, 'otasining amakivachchasi'], [21, 11, 'amakivachchasining qizi'],
    [21, 20, 'otasining amakivachchasining qizi'],
  ])('%i → %i: vachchalar — %s', (x, y, nom) => expect(kim(x, y)).toBe(nom))

  it.each([
    [1, 2, 'eri'], [2, 1, 'xotini'],       // ilgari teskari edi
    [6, 1, 'kelini'], [31, 3, 'kuyovi'],
    [1, 6, 'qaynotasi'], [2, 6, 'qaynonasi'],
    [6, 4, 'akasining xotini'], [4, 6, 'erining ukasi'],
    [41, 11, 'ammasining eri'], [7, 1, 'kelinining otasi'],
  ])('%i → %i: nikoh orqali — %s', (x, y, nom) => expect(kim(x, y)).toBe(nom))

  it('ikki tomon nomi va yo\'l bir-biriga mos', () => {
    const m = munosabat(23, 4, graf)
    expect(m.ab).toBe('akasining chevarasi')
    expect(m.ba).toBe('katta bobosining amakisi')
    expect(m.lca).toMatchObject({ id: 1, depthA: 5, depthB: 1 })
    expect(m.path.map(n => n.id)).toEqual([23, 22, 20, 11, 3, 1, 4])
    expect(m.rel.label).toBe('Akasining chevarasi')
  })

  it("oila yozuvi yo'q er-xotin umumiy farzand orqali topiladi", () => {
    const g = buildGraph([
      { id: 1, gender: 'male' }, { id: 2, gender: 'female' },
      { id: 3, gender: 'male', father_id: 1, mother_id: 2 },
    ])
    expect(munosabat(2, 1, g).ab).toBe("o'g'lining onasi")
  })

  it("bog'lanish yo'q yoki bitta shaxs bo'lsa null", () => {
    expect(munosabat(1, 99, graf)).toBeNull()
    expect(munosabat(1, 1, graf)).toBeNull()
  })

  it('bir xil ismlar familiya bilan ajratiladi', () => {
    expect(qisqaIsmlar([
      { first_name: 'Ali', full_name: 'Bir Ali' }, { first_name: 'Vali', full_name: 'Bir Vali' },
      { first_name: 'Ali', full_name: 'Ikki Ali' },
    ])).toEqual(['Bir Ali', 'Vali', 'Ikki Ali'])
  })
})
