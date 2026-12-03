// backend/apps/persons/services.py guess_gender() bilan bir xil qoidalar
const FEMALE_PATRONYMIC = ['ovna', 'evna', 'yevna', 'qizi']
const MALE_PATRONYMIC   = ['ovich', 'evich', 'yevich', "o'g'li", 'o‘g‘li', 'o`g`li', 'ogli', "ug'li", 'ugli']
const FEMALE_SURNAME    = ['ova', 'eva', 'yeva', 'aya']
const MALE_SURNAME      = ['ov', 'ev', 'yev', 'iy']

const endsWithAny = (s, list) => list.some(x => s.endsWith(x))

export function guessGender(lastName = '', middleName = '') {
  const mid  = String(middleName || '').trim().toLowerCase()
  const last = String(lastName || '').trim().toLowerCase()
  if (endsWithAny(mid, FEMALE_PATRONYMIC)) return 'female'
  if (endsWithAny(mid, MALE_PATRONYMIC))   return 'male'
  if (endsWithAny(last, FEMALE_SURNAME))   return 'female'
  if (endsWithAny(last, MALE_SURNAME))     return 'male'
  return null
}

export const genderLabel = (g) => (g === 'male' ? 'Erkak' : 'Ayol')
