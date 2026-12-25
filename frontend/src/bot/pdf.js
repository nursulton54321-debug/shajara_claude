/**
 * Telegram bot uchun PDF: saytdagi kitob va bir varaqli shajaraning
 * aynan o'zi, faqat brauzersiz (Node) ishlaydi.
 *
 * Kirish: stdin'da JSON { kind, persons, events, photos }.
 * Chiqish: argv[2] fayliga PDF, stdout'ga { fileName, namePt, pages }.
 *
 * Bot tomoni: backend/apps/bot/pdf_yasa.py. O'zgartirgandan keyin
 * `npm run build:bot` bilan backend/apps/bot/pdf/shajara.cjs yangilanadi.
 */
import fs from 'node:fs'
import { buildFamilyPDF } from '../utils/exportPDF'
import { buildTreeSheet } from '../utils/treeSheetPDF'
import { bookData, groupEvents } from '../utils/familyReport'
import { safeName } from '../utils/pdfBase'
import { FAMILY_TITLE as title } from '../utils/family'

async function make({ kind, persons, events = [], photos = {} }) {
  if (kind === 'kitob') {
    return buildFamilyPDF({
      ...bookData(persons), events: groupEvents(events), title,
      photos: new Map(Object.entries(photos).map(([id, p]) => [Number(id), p])),
    })
  }
  const { doc, namePt } = buildTreeSheet({ persons, title, format: kind })
  return { doc, namePt, fileName: `${safeName(title)}-shajarasi-${kind.toUpperCase()}.pdf` }
}

async function main() {
  const { doc, namePt, fileName } = await make(JSON.parse(fs.readFileSync(0, 'utf8')))
  fs.writeFileSync(process.argv[2], Buffer.from(doc.output('arraybuffer')))
  process.stdout.write(JSON.stringify({ fileName, namePt, pages: doc.getNumberOfPages() }))
}

main().catch(e => {
  process.stderr.write(String(e?.stack || e))
  process.exitCode = 1
})
