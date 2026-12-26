/**
 * Parol qanchalik ishonchli — yozilayotganda ko'rsatish uchun taxminiy baho.
 * Yakuniy qarorni server chiqaradi (kamida 8 belgi, ko'p uchraydigan parol emas).
 */
export const DARAJALAR = [
  { nom: 'Juda oddiy',  rang: '#ef4444' },
  { nom: 'Oddiy',       rang: '#f97316' },
  { nom: "O'rta",       rang: '#eab308' },
  { nom: 'Kuchli',      rang: '#22c55e' },
  { nom: 'Juda kuchli', rang: '#059669' },
]

const KOP_UCHRAYDI = ['password', 'parol', 'qwerty', 'asdf', 'zxcv', 'admin', 'shajara',
  'salom', 'iloveyou', 'welcome', 'letmein', 'uzbekistan', 'toshkent']

/** Ketma-ket (abc, 321) va takror (aaa) belgilar deyarli ishonch qo'shmaydi */
function samaraliUzunlik(s) {
  let n = 0
  for (let i = 0; i < s.length; i++)
    n += i && Math.abs(s.charCodeAt(i) - s.charCodeAt(i - 1)) <= 1 ? 0.25 : 1
  return n
}

/**
 * @param parol
 * @param shaxsiy  login, ism, familiya — parol ichida bo'lsa hisobga olinmaydi
 * @returns { daraja: 0..4, nom, rang, maslahat } yoki null (parol bo'sh)
 */
export function parolKuchi(parol, shaxsiy = []) {
  if (!parol) return null
  let qoldiq = parol.toLowerCase()
  const ozimniki = shaxsiy.map(x => (x || '').trim().toLowerCase()).filter(x => x.length >= 3)
  const shaxsiyBor = ozimniki.some(x => qoldiq.includes(x))
  for (const x of [...ozimniki, ...KOP_UCHRAYDI]) qoldiq = qoldiq.split(x).join('*')

  const turlar = [[/[a-z]/, 26], [/[A-Z]/, 26], [/\d/, 10], [/[^A-Za-z\d]/, 20]]
  const alifbo = turlar.reduce((j, [re, n]) => j + (re.test(parol) ? n : 0), 0)
  const bit = samaraliUzunlik(qoldiq) * Math.log2(alifbo)

  let daraja = bit < 28 ? 0 : bit < 42 ? 1 : bit < 56 ? 2 : bit < 72 ? 3 : 4
  if (parol.length < 8 || /^\d+$/.test(parol)) daraja = 0

  const maslahat =
    parol.length < 8 ? `Yana ${8 - parol.length} ta belgi kerak`
    : shaxsiyBor ? "Parolda ism yoki login bo'lmasin"
    : /^\d+$/.test(parol) ? "Faqat raqam bo'lmasin, harf qo'shing"
    : daraja >= 3 ? ''
    : !/[A-Z]/.test(parol) ? "Katta harf qo'shing"
    : !/\d/.test(parol) ? "Raqam qo'shing"
    : !/[^A-Za-z\d]/.test(parol) ? "Belgi qo'shing: - _ ! ?"
    : "Uzunroq yozing"
  return { daraja, ...DARAJALAR[daraja], maslahat }
}
