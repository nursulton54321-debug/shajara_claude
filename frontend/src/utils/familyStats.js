// Shajara statistikasi uchun hisob-kitob yordamchilari (StatisticsPage, Dashboard)
// ── Helpers ──────────────────────────────────────────────────────
/**
 * Yoshni kalendar bo'yicha hisoblaydi.
 *
 * Ilgari o'rtacha yil uzunligi (365.25 kun) bilan bo'linardi. Bu
 * aynan tug'ilgan kunida yoshni bir yil kam ko'rsatardi: 1930-01-01
 * da tug'ilgan odam 2000-01-01 da 70 emas, 69 yoshda chiqardi.
 * Tekshirdim: tug'ilgan kunining o'zida holatlarning yarmidan
 * ko'pida xato bo'lgan — ya'ni bot tug'ilgan kun tabrigida ham.
 *
 * To'g'ri usul — yillar ayirmasi, so'ng tug'ilgan kun shu yilda
 * kelgan-kelmaganiga qarab bir yil olib tashlash.
 */
export const calcAge = (birth, death) => {
  if (!birth) return null
  const t = new Date(birth + 'T00:00:00')
  const o = death ? new Date(death + 'T00:00:00') : new Date()
  if (isNaN(t) || isNaN(o)) return null

  let yosh = o.getFullYear() - t.getFullYear()
  // Oy teng bo'lsa kunga o'tadi; manfiy bo'lsa tug'ilgan kun kelmagan
  const kelganmi = (o.getMonth() - t.getMonth()) || (o.getDate() - t.getDate())
  if (kelganmi < 0) yosh--
  return yosh
}

/** Vafot etganmi — sana bo'lmasa ham bayroq bo'yicha aniqlanadi. */
export const isDead = p => !!(p?.death_date || p?.deceased || p?.is_deceased)

/**
 * Yoshni matn qilib qaytaradi.
 *
 * Vafot etgan odam yonida "67 yosh" deb yozish uni tirikdek ko'rsatadi.
 * Shuning uchun o'tgan zamon ishlatiladi: "67 yil yashagan".
 * Yoshi noma'lum bo'lsa null qaytadi — chaqiruvchi hech narsa chizmaydi.
 * Vafot etgan, lekin sanasi kiritilmagan odamning yoshi ham noma'lum:
 * bugungi kungacha hisoblansa "126 yil yashagan" kabi yolg'on son chiqadi.
 */
export const ageLabel = (p) => {
  if (isDead(p) && !p.death_date) return null
  const age = calcAge(p?.birth_date, p?.death_date)
  if (age == null) return null
  return isDead(p) ? `${age} yil yashagan` : `${age} yosh`
}

// O'zbek viloyatlari + tumanlar koordinatalari
export const PLACE_COORDS = [
  { keys: ['toshkent shahr', 'toshkent sh', 'chilonzor', 'yakkasaroy', 'shayxontohur', 'yunusobod', 'mirobod', 'mirzo ulug', 'olmaz', 'bektemir', 'uchtepa', 'sergeli'],
    coords: [41.2995, 69.2401], label: 'Toshkent shahri' },
  { keys: ['toshkent viloyat', 'toshkent v', 'chirchiq', 'angren', 'olmaliq', 'nurafshon', 'bo\'stonliq', 'bostanliq', 'ohangaron', 'yangiyo\'l'],
    coords: [41.1123, 69.8597], label: 'Toshkent viloyati' },
  { keys: ['toshkent'],                        coords: [41.2995, 69.2401], label: 'Toshkent' },
  { keys: ['andijon', 'asaka', 'xo\'jaobod', 'xojaobod', 'marhamat', 'ulug\'nor', 'jalaquduq', 'shahrixon', 'bo\'z', 'izboskan', 'buloqboshi', 'qo\'rg\'ontepa'],
    coords: [40.7821, 72.3442], label: 'Andijon' },
  { keys: ["farg'ona", 'fargona', 'fergana', 'marg\'ilon', 'margilon', 'qo\'qon', 'quva', 'rishton', 'bag\'dod', 'dang\'ara', 'yozyovon', 'oltiariq', 'furqat'],
    coords: [40.3864, 71.7864], label: "Farg'ona" },
  { keys: ['namangan', 'chust', 'pop', 'uychi', 'kosonsoy', 'to\'raqo\'rg\'on', 'norin', 'mingbuloq', 'yangiqo\'rg\'on', 'ulug\'nor'],
    coords: [41.0011, 71.6726], label: 'Namangan' },
  { keys: ['samarqand', 'urgut', 'qo\'shrabot', 'payariq', 'kattaqo\'rg\'on', 'bulung\'ur', 'paxtachi', 'jomboy', 'narpay', 'ishtixon', 'pastdarg\'om', 'oqdaryo', 'toyloq', 'nurobod'],
    coords: [39.6542, 66.9597], label: 'Samarqand' },
  { keys: ['buxoro', 'bukhara', 'g\'ijduvon', 'kogon', 'qorovulbozor', 'romitan', 'shofirkon', 'vobkent', 'jondor', 'olot', 'peshku'],
    coords: [39.7747, 64.4286], label: 'Buxoro' },
  { keys: ['qashqadaryo', 'kashkadarya', 'qarshi', 'shahrisabz', 'kitob', 'g\'uzor', 'koson', 'muborak', 'kamashi', 'chiroqchi', 'yakkabog\'', 'dehqonobod'],
    coords: [38.8610, 65.7880], label: 'Qashqadaryo' },
  { keys: ['surxondaryo', 'surkhandarya', 'termiz', 'denov', 'sho\'rchi', 'uzun', 'sherobod', 'jarqo\'rg\'on', 'qumqo\'rg\'on', 'baysun', 'boysun'],
    coords: [37.9400, 67.5680], label: 'Surxondaryo' },
  { keys: ['navoiy', 'navoi', 'zarafshon', 'uchquduq', 'karmana', 'konimex', 'nurota', 'tomdi', 'xatirchi'],
    coords: [40.0841, 65.3792], label: 'Navoiy' },
  { keys: ['xorazm', 'khorezm', 'urganch', 'urgench', 'xiva', 'khiva', 'tuproqqal\'a', 'gurlan', 'bog\'ot', 'shovot', 'yangibozor', 'qo\'shko\'pir'],
    coords: [41.5522, 60.6247], label: 'Xorazm' },
  { keys: ["qoraqalpog'iston", 'karakalpak', 'nukus', 'qo\'ng\'irot', 'moynoq', 'xo\'jayli', 'to\'rtko\'l', 'beruniy', 'qanlikol'],
    coords: [43.7304, 59.6166], label: "Qoraqalpog'iston" },
  { keys: ['jizzax', 'do\'stlik', 'dustlik', 'g\'allaorol', 'zomin', 'paxtakor', 'arnasoy', 'forish', 'sharof rashidov', 'yangiobod'],
    coords: [40.1158, 67.8422], label: 'Jizzax' },
  { keys: ['sirdaryo', 'syrdarya', 'guliston', 'yangiyer', 'shirin', 'xovos', 'boyovut', 'sardoba', 'mirzaobod', 'oqoltin'],
    coords: [40.8484, 68.6614], label: 'Sirdaryo' },
]

// Telefon klaviaturasi o‘ ni turlicha yozadi (‘ ’ ʻ ʼ `), kalitlarda esa '
const joyniTop = (place) => {
  if (!place) return undefined
  const lower = place.toLowerCase().replace(/[‘’ʻʼ`´]/g, "'")
  return PLACE_COORDS.find(e => e.keys.some(k => lower.includes(k)))
}

export function getCoords(place) {
  return joyniTop(place)?.coords ?? null
}

export function getPlaceLabel(place) {
  return joyniTop(place)?.label ?? place
}

// Avlodlarni hisoblash — "katta gen ustun" BFS
// Qoida: biror shaxsga yuqoriroq gen tayinlansa, u QAYTA ishlanadi va
//   → farzandlari ham yangilanadi (gen+1)
//   → turmush o'rtog'i ham yangilanadi (xuddi shu gen)
// Shu tufayli Nargizabonu kabi tashqaridan kelganlar dastlab gen=1 olsa ham,
// keyinchalik juft (Elyor gen=3) uni gen=3 ga ko'taradi va
// ularning farzandlari ham gen=4 bo'ladi.
export function computeGenerations(persons) {
  const pm = {}
  persons.forEach(p => { pm[p.id] = p })
  const genMap = {}

  // Ota → farzandlar xaritasi
  const childrenOf = {}
  persons.forEach(p => {
    ;[p.father_id, p.mother_id].filter(Boolean).forEach(pid => {
      if (!childrenOf[pid]) childrenOf[pid] = []
      childrenOf[pid].push(p.id)
    })
  })

  // a — b ning ajdodimi (halqa bo'lsa ham to'xtaydi)
  const ancestorOf = (a, b) => {
    const seen = new Set(), stack = [b]
    while (stack.length) {
      const p = pm[stack.pop()]
      if (!p || seen.has(p.id)) continue
      seen.add(p.id)
      if (p.father_id === a || p.mother_id === a) return true
      stack.push(p.father_id, p.mother_id)
    }
    return false
  }

  // Shaxs → turmush o'rtoqlari xaritasi (families orqali)
  const spousesOf = {}
  persons.forEach(p => {
    ;(p.families || []).forEach(f => {
      if (!spousesOf[p.id]) spousesOf[p.id] = []
      if (!ancestorOf(f.partner_id, p.id) && !ancestorOf(p.id, f.partner_id)) spousesOf[p.id].push(f.partner_id)
    })
  })

  // Queue: ota-onasi yo'q barcha shaxslar gen=1 dan boshlanadi
  const queue = persons
    .filter(p => !p.father_id && !p.mother_id)
    .map(p => ({ id: p.id, gen: 1 }))

  while (queue.length) {
    const { id, gen } = queue.shift()

    // Xato yozuv (masalan, odam o'z avlodiga turmush o'rtog'i qilib kiritilgan)
    // halqa hosil qiladi: avlod raqami cheksiz o'sib, sahifa qotib qolardi.
    // Eng uzun zanjir ham shaxslar sonidan uzun bo'la olmaydi.
    if (gen > persons.length) continue

    // Faqat yangi gen KATTAROQ bo'lsa yangilash (eski kichik gen o'chiriladi)
    if (genMap[id] != null && genMap[id] >= gen) continue
    genMap[id] = gen

    // Farzandlari → gen + 1
    ;(childrenOf[id] || []).forEach(childId => {
      queue.push({ id: childId, gen: gen + 1 })
    })

    // Turmush o'rtog'i → xuddi shu gen
    ;(spousesOf[id] || []).forEach(spouseId => {
      if (genMap[spouseId] == null || genMap[spouseId] < gen) {
        queue.push({ id: spouseId, gen })
      }
    })
  }

  // Hech qaysi bog'liqlikka kirmagan shaxslar → gen 1
  persons.forEach(p => { if (!genMap[p.id]) genMap[p.id] = 1 })
  return genMap
}

/**
 * Shaxslarni shajara daraxtidagi kabi mantiqiy tartibga soladi.
 *
 * Avlod ichida faqat farzand raqami bo'yicha saralash yetarli emas:
 * turli oilalarning birinchi farzandlari yonma-yon tushib, aka-uka
 * bir-biridan ajralib ketadi. Shuning uchun tartib daraxt bo'ylab
 * quriladi:
 *   - oldingi avlod qanday tartibda tursa, farzandlar ham shu tartibda;
 *   - bir ota-onaning farzandlari farzand raqami bo'yicha ketma-ket;
 *   - turmush o'rtog'i darhol juftining ortidan qo'yiladi.
 *
 * @param persons  barcha shaxslar
 * @param genMap   computeGenerations() natijasi
 * @returns Map(avlod raqami -> tartiblangan shaxslar)
 */
export function orderByLineage(persons, genMap = {}) {
  const gen = p => genMap[p.id] || 1
  const byId = new Map(persons.map(p => [p.id, p]))

  // Ota-ona → farzandlar (farzand raqami bo'yicha)
  const childrenOf = new Map()
  persons.forEach(p => {
    for (const pid of [p.father_id, p.mother_id]) {
      if (!pid) continue
      if (!childrenOf.has(pid)) childrenOf.set(pid, [])
      childrenOf.get(pid).push(p)
    }
  })
  childrenOf.forEach(list => list.sort(
    (a, b) => (a.child_number || 99) - (b.child_number || 99) ||
              (a.birth_date || '').localeCompare(b.birth_date || '')))

  const spousesOf = new Map(persons.map(p =>
    [p.id, (p.families || []).map(f => f.partner_id).filter(Boolean)]))

  // Avlodlarga ajratish
  const groups = new Map()
  persons.forEach(p => {
    const g = gen(p)
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g).push(p)
  })
  const levels = [...groups.keys()].sort((a, b) => a - b)

  // Hech kimga bog'lanmaganlar uchun zaxira tartib:
  // daraxtda er chapda turadi, shuning uchun avval erkak, keyin tug'ilgan sana
  const fallback = (a, b) =>
    (a.gender === 'male' ? 0 : 1) - (b.gender === 'male' ? 0 : 1) ||
    (a.birth_date || '9999').localeCompare(b.birth_date || '9999') ||
    (a.child_number || 99) - (b.child_number || 99)

  const placed = new Set()
  const result = new Map()

  levels.forEach((level, i) => {
    const out = []

    const add = person => {
      if (!person || placed.has(person.id) || gen(person) !== level) return
      placed.add(person.id)
      out.push(person)
      // Juftini darhol yoniga qo'yamiz
      for (const sid of spousesOf.get(person.id) || []) {
        const sp = byId.get(sid)
        if (sp && !placed.has(sp.id) && gen(sp) === level) {
          placed.add(sp.id)
          out.push(sp)
        }
      }
    }

    // Oldingi avlod tartibida yurib, farzandlarini joylaymiz
    if (i > 0) {
      ;(result.get(levels[i - 1]) || []).forEach(parent => {
        ;(childrenOf.get(parent.id) || []).forEach(add)
      })
    }
    // Qolganlar (ota-onasi bazada yo'qlar, yolg'iz yozuvlar)
    groups.get(level).slice().sort(fallback).forEach(add)

    result.set(level, out)
  })

  return result
}
