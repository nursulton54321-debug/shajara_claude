/**
 * Bir ota-onaning ikki farzandiga bir xil raqam yozilganini topadi.
 *
 * Qoida serverdagi `services.farzand_raqami_egasi` bilan bir xil: ota yoki
 * onasi umumiy bo'lsa aka-uka, lekin ikkinchi ota-onasi boshqa ekani ma'lum
 * bo'lsa (ikki nikoh) hisoblanmaydi — har nikohda sanoq qaytadan boshlanishi
 * mumkin.
 *
 * @param form     { child_number, father, mother } — id lar matn ham bo'lishi mumkin
 * @param persons  ro'yxat API si qaytargan shaxslar (father_id, mother_id)
 * @param selfId   tahrirlanayotgan shaxs — o'zi bilan solishtirilmaydi
 * @returns null yoki { egasi: shaxs, bosh: birinchi bo'sh raqam }
 */
export function farzandRaqamiEgasi(form, persons, selfId = null) {
  const n = Number(form.child_number) || 0
  const father = Number(form.father) || 0, mother = Number(form.mother) || 0
  if (!n || (!father && !mother)) return null
  const farqli = (a, b) => !!a && !!b && a !== b
  const akaUka = persons.filter(p => p.id !== Number(selfId) &&
    ((father && p.father_id === father) || (mother && p.mother_id === mother)) &&
    !farqli(father, p.father_id) && !farqli(mother, p.mother_id))
  const egasi = akaUka.find(p => p.child_number === n)
  if (!egasi) return null
  const band = new Set(akaUka.map(p => p.child_number))
  let bosh = 1
  while (band.has(bosh)) bosh += 1
  return { egasi, bosh }
}
