// Bot uchun PDF kodini bitta faylga yig'adi (backend/apps/bot/pdf/shajara.cjs).
// Fayl repoda turadi: Render faqat backend papkasini o'rnatadi, u yerda npm yo'q.
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const p = rel => fileURLToPath(new URL(rel, import.meta.url))

await build({
  entryPoints: [p('../src/bot/pdf.js')],
  outfile: p('../../backend/apps/bot/pdf/shajara.cjs'),
  bundle: true, minify: true, platform: 'node', format: 'cjs', target: 'node20',
  charset: 'utf8', legalComments: 'none', logLevel: 'info',
  banner: { js: '/* npm run build:bot — qo\'lda o\'zgartirilmasin. Manba: frontend/src/bot/pdf.js. Ichida jsPDF (MIT). */' },
  alias: { jspdf: p('../node_modules/jspdf/dist/jspdf.node.js') },
  // jsPDF ning HTML/SVG qismi uchun — bizda ishlatilmaydi
  external: ['canvg', 'html2canvas', 'dompurify'],
})
