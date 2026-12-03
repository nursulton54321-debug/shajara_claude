// Shajara statistikasi uchun hisob-kitob yordamchilari (StatisticsPage, Dashboard)
// ── Helpers ──────────────────────────────────────────────────────
export const calcAge = (birth, death) => {
  if (!birth) return null
  const e = death ? new Date(death + 'T00:00:00') : new Date()
  return Math.floor((e - new Date(birth + 'T00:00:00')) / (365.25 * 86400000))
}

// O'zbek viloyatlari + tumanlar koordinatalari
export const PLACE_COORDS = [
  { keys: ['toshkent shahr', 'toshkent sh', 'chilonzor', 'yakkasaroy', 'shayxontohur', 'yunusobod', 'mirobod', 'mirzo ulug', 'olmaz', 'bektemir', 'uchtepa', 'sergeli'],
    coords: [41.2995, 69.2401], label: 'Toshkent shahri' },
  { keys: ['toshkent viloyat', 'toshkent v', 'chirchiq', 'angren', 'olmaliq', 'nurafshon', 'bo\'stonliq', 'bostanliq', 'ohangaron', 'yangiyo\'l', 'yangiyo`l'],
    coords: [41.1123, 69.8597], label: 'Toshkent viloyati' },
  { keys: ['toshkent'],                        coords: [41.2995, 69.2401], label: 'Toshkent' },
  { keys: ['andijon', 'asaka', 'xo\'jaobod', 'xojaobod', 'marhamat', 'ulug\'nor', 'jalaquduq', 'shahrixon', 'bo\'z', 'izboskan', 'buloqboshi', 'qo\'rg\'ontepa'],
    coords: [40.7821, 72.3442], label: 'Andijon' },
  { keys: ["farg'ona", 'fargona', 'fergana', 'marg\'ilon', 'margilon', 'qo\'qon', 'quva', 'rishton', 'bag\'dod', 'dang\'ara', 'yozyovon', 'oltiariq', 'furqat'],
    coords: [40.3864, 71.7864], label: "Farg'ona" },
  { keys: ['namangan', 'chust', 'pop', 'uychi', 'kosonsoy', 'to\'raqo\'rg\'on', 'norin', 'mingbuloq', 'yangiqo\'rg\'on', 'ulug\'nor'],
    coords: [41.0011, 71.6726], label: 'Namangan' },
  { keys: ['samarqand', 'urgut', 'kattaqo\'rg\'on', 'bulung\'ur', 'paxtachi', 'jomboy', 'narpay', 'ishtixon', 'pastdarg\'om', 'oqdaryo', 'toyloq', 'nurobod'],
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

export function getCoords(place) {
  if (!place) return null
  const lower = place.toLowerCase().trim()
  for (const entry of PLACE_COORDS) {
    if (entry.keys.some(k => lower.includes(k))) return entry.coords
  }
  return null
}

export function getPlaceLabel(place) {
  if (!place) return place
  const lower = place.toLowerCase().trim()
  for (const entry of PLACE_COORDS) {
    if (entry.keys.some(k => lower.includes(k))) return entry.label
  }
  return place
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

  // Shaxs → turmush o'rtoqlari xaritasi (families orqali)
  const spousesOf = {}
  persons.forEach(p => {
    ;(p.families || []).forEach(f => {
      if (!spousesOf[p.id]) spousesOf[p.id] = []
      spousesOf[p.id].push(f.partner_id)
    })
  })

  // Queue: ota-onasi yo'q barcha shaxslar gen=1 dan boshlanadi
  const queue = persons
    .filter(p => !p.father_id && !p.mother_id)
    .map(p => ({ id: p.id, gen: 1 }))

  while (queue.length) {
    const { id, gen } = queue.shift()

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
