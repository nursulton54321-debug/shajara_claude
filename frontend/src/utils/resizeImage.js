/**
 * Rasmni yuborishdan oldin brauzerda kichraytirish.
 *
 * Backend rasmni baribir 800×800 WebP ga keltiradi
 * (apps/persons/models.py::_optimize_photo) — lekin buni fayl
 * TO'LIQ yuklangandan keyin qiladi. Ya'ni telefondagi 5 MB lik
 * surat avval butunlay serverga chiqadi. Mobil internetda bu
 * ko'pincha eng uzoq kutish.
 *
 * Shu yerda o'sha o'lchamga oldindan keltiramiz: sifat o'zgarmaydi,
 * lekin yuboriladigan hajm o'nlab marta kichrayadi. Backend
 * ikkinchi himoya bo'lib qolaveradi — bu yerda nimadir ishlamasa,
 * asl fayl yuboriladi va eski yo'l bilan qayta ishlanadi.
 */

// Backend bilan bir xil bo'lsin — ikki marta kichraytirish shart emas
const MAX_TOMON = 800
const SIFAT = 0.85

/** Shu hajmdan kichik fayllarni umuman qayta ishlamaymiz. */
const TEGMASLIK_CHEGARASI = 200 * 1024   // 200 KB

const kutish = (img) => new Promise((hal, rad) => {
  img.onload = () => hal(img)
  img.onerror = () => rad(new Error('rasm o\'qilmadi'))
})

/**
 * @param {File} file — foydalanuvchi tanlagan fayl
 * @returns {Promise<File>} kichraytirilgan WebP, yoki imkoni bo'lmasa asl fayl
 */
export async function kichraytir(file) {
  if (!file || !file.type?.startsWith('image/')) return file
  // GIF animatsiyasi canvas'da birinchi kadrga aylanib qoladi
  if (file.type === 'image/gif') return file
  if (file.size <= TEGMASLIK_CHEGARASI) return file

  let url
  try {
    url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    await kutish(img)

    const nisbat = Math.min(1, MAX_TOMON / Math.max(img.width, img.height))
    // Allaqachon kichik bo'lsa — faqat formatni almashtirish foyda bermaydi
    if (nisbat === 1 && file.type === 'image/webp') return file

    const w = Math.round(img.width * nisbat)
    const h = Math.round(img.height * nisbat)

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, w, h)

    const blob = await new Promise(hal => canvas.toBlob(hal, 'image/webp', SIFAT))
    if (!blob || blob.size >= file.size) return file   // foyda bo'lmasa — tegmaymiz

    const nom = file.name.replace(/\.[^.]+$/, '') + '.webp'
    return new File([blob], nom, { type: 'image/webp', lastModified: Date.now() })
  } catch {
    return file     // har qanday nosozlikda eski yo'l ishlayveradi
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}
