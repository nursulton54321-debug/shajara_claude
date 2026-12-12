/**
 * Takroriy shaxsni saqlashdan oldin aniqlash.
 *
 * Shajarada bir odam ikki marta kiritilishi oson: bir xil ism-familiya
 * turli yozilishda keladi ("O'tkir" / "Otkir" / "O`tkir"), yoki ikki
 * kishi bilmay bir odamni qo'shadi. Keyin uni birlashtirish qiyin,
 * chunki unga bog'lanishlar ham qo'shilib ketadi.
 *
 * Shu sababli saqlashdan OLDIN o'xshashlarni ko'rsatamiz. Qaror
 * foydalanuvchida qoladi: tizim hech narsani to'smaydi.
 */

/**
 * Yozilish farqlarini olib tashlaydi.
 *
 * O'zbek lotinida bir tovush bir necha xil yoziladi:
 *   o' / o` / o’ / ó / o,   g' / g` / g’ / ğ / g,   sh / ş,   ch / ç
 * Shuningdek x va h ko'p hollarda almashtiriladi (Xasan / Hasan).
 */
export function nomNormal(matn) {
  if (!matn) return ''
  return String(matn)
    .toLowerCase()
    .replace(/[''`’‘ʻʼ]/g, '')        // tutuq belgilari
    .replace(/[óòöô]/g, 'o')
    .replace(/[ğ]/g, 'g')
    .replace(/[şș]/g, 'sh')
    .replace(/[çć]/g, 'ch')
    .replace(/[ʼ’]/g, '')
    .replace(/x/g, 'h')               // Xasan = Hasan
    .replace(/[^a-z0-9\s]/g, ' ')     // qolgan belgilar — bo'shliq
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Ism bo'laklari — tartibsiz to'plam sifatida (familiya oldinmi,
 * keyinmi — farqi yo'q).
 *
 * Ro'yxat API (serializers.py) alohida `last_name`/`first_name`
 * bermaydi, faqat `full_name` ni beradi — formadagi ma'lumot esa
 * aksincha, bo'laklab turadi. Shuning uchun ikkisi ham qabul
 * qilinadi: yo'qsa tekshiruv hech qachon hech narsa topmaydi.
 */
function bolaklar(shaxs) {
  const qismlar = (shaxs.last_name || shaxs.first_name || shaxs.middle_name)
    ? [shaxs.last_name, shaxs.first_name, shaxs.middle_name]
    : [shaxs.full_name]
  return nomNormal(qismlar.filter(Boolean).join(' '))
    .split(' ')
    .filter(q => q.length > 1)        // bir harfli bosh harflar hisobga olinmaydi
}

/** Levenshtein masofasi — chegaradan oshsa darhol to'xtaydi. */
export function masofa(a, b, chegara = 3) {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > chegara) return chegara + 1

  let oldin = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const hozir = [i]
    let qatorMin = i
    for (let j = 1; j <= b.length; j++) {
      const narx = a[i - 1] === b[j - 1] ? 0 : 1
      hozir[j] = Math.min(oldin[j] + 1, hozir[j - 1] + 1, oldin[j - 1] + narx)
      if (hozir[j] < qatorMin) qatorMin = hozir[j]
    }
    if (qatorMin > chegara) return chegara + 1
    oldin = hozir
  }
  return oldin[b.length]
}

/**
 * Yangi shaxs mavjud shaxsga qanchalik o'xshash.
 * @returns {{ball: number, sabab: string} | null}
 */
export function oxshashlik(yangi, mavjud) {
  const a = bolaklar(yangi)
  const b = bolaklar(mavjud)
  if (!a.length || !b.length) return null

  // Qancha bo'lak umumiy (yozilish farqlari hisobga olingan)
  const ishlatilgan = new Set()
  let aynan = 0, yaqin = 0
  for (const q of a) {
    let topildi = -1, eng = 99
    b.forEach((r, i) => {
      if (ishlatilgan.has(i)) return
      const d = masofa(q, r, 2)
      if (d < eng) { eng = d; topildi = i }
    })
    if (topildi >= 0 && eng === 0) { ishlatilgan.add(topildi); aynan++ }
    else if (topildi >= 0 && eng <= 2 && Math.min(q.length, b[topildi].length) >= 4) {
      ishlatilgan.add(topildi); yaqin++
    }
  }

  const kerak = Math.min(a.length, b.length)
  if (aynan + yaqin < 2 || aynan + yaqin < kerak) return null

  let ball = aynan * 40 + yaqin * 25
  const sabablar = []
  if (yaqin === 0) sabablar.push('ism-familiya bir xil')
  else sabablar.push('ism-familiya juda yaqin')

  // Tug'ilgan sana — eng kuchli dalil
  if (yangi.birth_date && mavjud.birth_date) {
    if (yangi.birth_date === mavjud.birth_date) {
      ball += 45
      sabablar.push('tug\'ilgan sana ham bir xil')
    } else if (yangi.birth_date.slice(0, 4) === mavjud.birth_date.slice(0, 4)) {
      ball += 15
      sabablar.push('tug\'ilgan yili bir xil')
    } else {
      // Sanalar ochiq-oydin boshqa — ehtimol boboning nomini olgan nabira
      ball -= 35
      sabablar.push('lekin tug\'ilgan sanasi boshqa')
    }
  }

  // Bir xil ota-ona — deyarli aniq takror
  if (yangi.father_id && yangi.father_id === mavjud.father_id) {
    ball += 30
    sabablar.push('otasi ham bir xil')
  }

  if (ball < 60) return null
  return { ball: Math.min(100, ball), sabab: sabablar.join(', ') }
}

/**
 * O'xshash shaxslarni kuchlisidan boshlab qaytaradi.
 * @param yangi    forma ma'lumotlari
 * @param royxat   mavjud shaxslar
 * @param cheklov  nechtasini ko'rsatish
 */
export function oxshashlarniTop(yangi, royxat, cheklov = 5) {
  if (!yangi || !Array.isArray(royxat)) return []
  return royxat
    .filter(p => p && p.id !== yangi.id)        // tahrirlashda o'zini topmasin
    .map(p => {
      const n = oxshashlik(yangi, p)
      return n ? { ...n, shaxs: p } : null
    })
    .filter(Boolean)
    .sort((x, y) => y.ball - x.ball)
    .slice(0, cheklov)
}
