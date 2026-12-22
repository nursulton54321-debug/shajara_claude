"""Bot xabarlari uchun umumiy matn yordamchisi."""
import html


def esc(matn) -> str:
    """
    Foydalanuvchi yozgan matnni HTML xabarga xavfsiz qo'yadi.

    Ismda `<` yoki `&` bo'lsa Telegram butun xabarni rad etadi va
    odam hech narsa ko'rmaydi. Tugma yozuvi va oyna matniga kerak emas.
    """
    return html.escape(str(matn or ''), quote=False)
