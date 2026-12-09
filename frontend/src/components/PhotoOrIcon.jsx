/**
 * Shaxs rasmi, bo'lmasa (yoki rasm yuklanmasa) — ikonka.
 *
 * Nega kerak: bazada `photo` yozuvi turgani holda faylning o'zi yo'q bo'lib
 * qolishi mumkin (eski serverdan ko'chirish, tiklanmagan ZIP va hokazo).
 * Shunda <img> buzilgan rasm belgisini chizadi. Bu komponent yuklanish
 * xatosini ushlab, o'rniga jins va yoshga mos ikonkani ko'rsatadi.
 *
 * Faqat ichki qismini chizadi — tashqi doira/kvadrat uslubi chaqiruvchida
 * qoladi, shuning uchun mavjud kartalarga o'zgarishsiz qo'yiladi.
 */
import { useEffect, useState } from 'react'
import { personIcon } from '../utils/avatar'

export default function PhotoOrIcon({ person, src, fallback, style }) {
  const url = src !== undefined ? src : person?.photo_url
  const [broken, setBroken] = useState(false)

  // Rasm manzili o'zgarsa, xato bayrog'ini tozalaymiz
  useEffect(() => { setBroken(false) }, [url])

  if (url && !broken) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', ...style }}
      />
    )
  }
  return <span style={style}>{fallback ?? personIcon(person)}</span>
}
