/**
 * Rasmi yo'q shaxslar uchun ikonka.
 *
 * Foydalanuvchi tahrirlash oynasidan ikonka tanlashi mumkin; tanlanmagan
 * bo'lsa jins va yoshga qarab o'ziga mos ikonka avtomatik qo'yiladi.
 */
import { calcAge } from './familyStats'

export const AVATARS = [
  { id: 'man',     icon: '👨', label: 'Erkak',        gender: 'male' },
  { id: 'elder_m', icon: '👴', label: 'Keksa erkak',  gender: 'male' },
  { id: 'beard',   icon: '🧔', label: 'Soqolli',      gender: 'male' },
  { id: 'boy',     icon: '👦', label: "O'g'il bola",  gender: 'male' },
  { id: 'turban',  icon: '👳', label: "Salla kiygan", gender: 'male' },
  { id: 'woman',   icon: '👩', label: 'Ayol',         gender: 'female' },
  { id: 'elder_f', icon: '👵', label: 'Keksa ayol',   gender: 'female' },
  { id: 'scarf',   icon: '🧕', label: "Ro'mol o'ragan", gender: 'female' },
  { id: 'girl',    icon: '👧', label: 'Qiz bola',     gender: 'female' },
  { id: 'baby',    icon: '👶', label: 'Chaqaloq',     gender: null },
  { id: 'star',    icon: '⭐', label: 'Yulduz',       gender: null },
  { id: 'flower',  icon: '🌸', label: 'Gul',          gender: null },
]

const BY_ID = Object.fromEntries(AVATARS.map(a => [a.id, a.icon]))

/** Yoshni hisoblaydi (tug'ilgan sanadan). */
function ageOf(person) {
  const d = person?.birth_date
  if (!d) return null
  const end = person.death_date ? new Date(person.death_date) : new Date()
  const born = new Date(d)
  if (isNaN(born) || isNaN(end)) return null
  // Yosh hisobi bitta joyda — familyStats.js (kalendar bo'yicha)
  return calcAge(d, person.death_date)
}

/**
 * Shaxs uchun ko'rsatiladigan emoji.
 * Tanlangan ikonka ustuvor; bo'lmasa jins va yoshga qarab tanlanadi.
 */
export function personIcon(person) {
  if (!person) return '👤'
  if (person.avatar && BY_ID[person.avatar]) return BY_ID[person.avatar]

  const male = person.gender === 'male'
  const age = ageOf(person)
  if (age != null) {
    if (age < 3) return '👶'
    if (age < 16) return male ? '👦' : '👧'
    if (age >= 65) return male ? '👴' : '👵'
  }
  return male ? '👨' : '👩'
}

/** Jinsga mos tavsiya etiladigan ikonkalar (tanlash ro'yxati uchun). */
export function avatarChoices(gender) {
  if (!gender) return AVATARS
  return [
    ...AVATARS.filter(a => a.gender === gender),
    ...AVATARS.filter(a => a.gender === null),
  ]
}
