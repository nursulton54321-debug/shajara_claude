import { describe, it, expect } from 'vitest'
import { parolKuchi } from '../utils/passwordStrength'

const daraja = (p, s) => parolKuchi(p, s).daraja

describe('parol kuchi', () => {
  it("bo'sh parolga baho berilmaydi", () => expect(parolKuchi('')).toBeNull())

  it.each([
    ['12345678', 0], ['9071538264', 0], ['Ab1-', 0], ['aaaaaaaaaaaa', 0], ['abcdefgh', 0],
    ['password', 0], ['Parol123', 0], ['qwerty12', 0],
    ['daryolar', 1], ['Daryolar7', 2], ['Daryo-tog7', 3], ['Daryo-tog7-Olmazor', 4],
  ])('%s → %i', (p, n) => expect(daraja(p)).toBe(n))

  it("login yoki ism ishonch qo'shmaydi", () => {
    expect(daraja('Anvarjon7', ['Anvarjon'])).toBeLessThan(daraja('Anvarjon7'))
    expect(parolKuchi('Anvarjon7', ['anvarjon']).maslahat).toMatch(/ism yoki login/)
  })

  it('maslahat nima yetishmasligini aytadi', () => {
    expect(parolKuchi('Ab1').maslahat).toBe('Yana 5 ta belgi kerak')
    expect(parolKuchi('daryolar').maslahat).toBe("Katta harf qo'shing")
    expect(parolKuchi('Daryo-tog7-Olmazor').maslahat).toBe('')
  })
})
