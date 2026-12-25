/**
 * Hayot tarixi — profil, daraxtdagi shaxs oynasi va shajara kitobi uchun
 * yagona manba.
 *
 * Ilgari profil va oyna tasmani alohida qurardi: birida yil ikki marta
 * chiqar ("2005 · 27.10.2005"), ikkinchisida sanasi noma'lum nikoh
 * "Vafot etdi" dan keyinga tushib qolardi.
 */
import { calcAge, isDead } from './familyStats'

// Bir kunda tugagan va boshlangan bosqichlardan tugagani oldin turadi
const ENDS = new Set(['school_end', 'uni_end', 'work_end'])
const byDate = (a, b) => (a.date || '').localeCompare(b.date || '') ||
  ENDS.has(b.type) - ENDS.has(a.type)

/** Izoh bo'laklari: "10-maktab // 9-sinf" -> ['10-maktab', '9-sinf']. */
const noteParts = note => (note || '').split('//').map(x => x.trim()).filter(Boolean)

/**
 * @returns [{ icon, label, date, color, sub, age, lived }]
 *   date  — null bo'lsa sana ko'rsatilmaydi
 *   age   — voqea paytidagi yoshi
 *   lived — vafot etgan paytdagi yoshi
 */
export function buildLifeTimeline(p) {
  if (!p) return []
  const born = p.birth_date || null
  const ageAt = d => {
    const a = born && d ? calcAge(born, d) : null
    return a != null && a >= 0 ? a : null
  }
  const out = []
  // at — tartib sanasi, order — bir kunga tushganlar orasidagi tartib
  const add = (ev, at, order) => out.push({ sub: false, age: null, ...ev, at, order })

  if (born) add({ icon: '🐣', label: 'Dunyoga keldi', date: born, color: '#10b981' }, born, 0)

  const parents = [p.father_name, p.mother_name].filter(Boolean).join(' va ')
  if (parents) {
    // Sanasi yozilmaydi: o'zining tug'ilgan kuni ota-onasiniki bo'lib ko'rinardi
    add({ icon: '👨‍👩‍👦', label: `Ota-onasi: ${parents}`, date: null, color: '#6366f1', sub: true }, born || '', 1)
  }

  const families = p.families || []
  const events = (p.reminders || []).filter(r => r.type !== 'birthday' && r.type !== 'death' &&
    // Nikoh oila yozuvidan chiziladi (juftining ismi bilan)
    !(r.type === 'wedding' && families.length))
  ;[...events].sort(byDate).forEach((r, i) => add({
    icon: r.icon, label: [r.type_display, noteParts(r.note).join(', ')].filter(Boolean).join(': '),
    date: r.date, color: r.color || '#a855f7', age: ageAt(r.date),
  }, r.date, 2 + i / 1000))

  // Sanasi noma'lum farzand o'zidan oldingi aka-opasining yonida turadi
  const kids = p.children || []
  const firstKid = kids.find(c => c.birth_date)?.birth_date || null
  let near = firstKid
  kids.forEach((c, i) => {
    if (c.birth_date) near = c.birth_date
    add({ icon: c.gender === 'male' ? '👦' : '👧', label: `Farzand: ${c.full_name}`,
      date: c.birth_date || null, color: '#f59e0b', sub: true, age: ageAt(c.birth_date) },
    near, 4 + i / 1000)
  })

  families.forEach((f, i) => {
    const nth = families.length > 1 ? `${i + 1}-nikoh` : 'Nikoh'
    add({ icon: '💍', label: `${nth}: ${f.partner_name}`, date: f.wedding_date || null,
      color: '#f43f5e', age: ageAt(f.wedding_date) },
    // Sanasi noma'lum nikoh birinchi farzanddan oldin turadi
    f.wedding_date || (i === 0 ? firstKid : null), 3)
    if (f.divorce_date) {
      add({ icon: '💔', label: `Ajralish: ${f.partner_name}`, date: f.divorce_date,
        color: '#94a3b8', age: ageAt(f.divorce_date) }, f.divorce_date, 5)
    }
  })

  // O'rni noma'lum voqealar vafotidan oldin turadi: u hayotning oxiri
  const death = p.death_date || null
  const rank = e => (e.at != null ? e.at : death || '9999')
  if (isDead(p)) {
    add({ icon: '🌿', label: death ? 'Vafot etdi' : "Vafot etgan, sanasi noma'lum",
      date: death, color: '#6b7280', lived: ageAt(death) }, death || '9999', 99)
  }
  return out
    .sort((a, b) => rank(a).localeCompare(rank(b)) || a.order - b.order)
    .map(({ at, order, ...ev }) => ev)
}

// Boshlanishi va tugashi alohida kiritiladigan bosqichlar
const STAGES = {
  school: "Maktabda o'qigan",
  uni: 'Tahsil olgan',
  work: 'Ishlagan',
}

/**
 * Voqealar ro'yxatini kitob uchun qatorlarga yig'adi.
 *
 * "1994 Maktabga borgan, 2003 Maktabni tugatgan" o'rniga
 * "1994-2003 Maktabda o'qigan" — bir bosqich bitta qatorda.
 *
 * @returns [{ years, text }]
 */
export function lifeRows(events) {
  const rows = []
  const open = []
  ;(events || []).filter(e => e.type !== 'birthday' && e.type !== 'death').sort(byDate)
    .forEach(e => {
      const year = (e.date || '').slice(0, 4)
      const notes = noteParts(e.type === 'wedding' || e.type === 'illness' ? '' : e.note)
      const [, stage, edge] = /^(school|uni|work)_(start|end)$/.exec(e.type) || []
      if (edge === 'end') {
        const mine = open.filter(r => r.stage === stage)
        const row = mine.find(r => notes.some(n => r.notes.includes(n))) || mine[mine.length - 1]
        if (row) {
          open.splice(open.indexOf(row), 1)
          if (year !== row.years) row.years = `${row.years}-${year}`
          row.name = STAGES[stage]
          // Boshlanishi va tugashida bir xil yozilgan joy nomi takrorlanmasin
          row.notes.push(...notes.filter(n => !row.notes.includes(n)))
          return
        }
      }
      const row = { stage, years: year, name: e.type_display, notes }
      rows.push(row)
      if (edge === 'start') open.push(row)
    })
  return rows.map(r => ({ years: r.years, text: [r.name, r.notes.join(', ')].filter(Boolean).join(': ') }))
}
