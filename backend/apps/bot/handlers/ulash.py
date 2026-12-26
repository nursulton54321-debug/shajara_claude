"""
Saytdagi hisobga Telegram akkauntini bog'lash.

Telegram bot raqam yoki ism bo'yicha akkaunt topa olmaydi. Shuning uchun
odam profilidagi havola orqali botga kiradi (/start ulash_<kalit>) va
tasdiqlaydi — ID va username'ni Telegramning o'zi beradi, soxta yozib
bo'lmaydi.
"""
from asgiref.sync import sync_to_async
from telegram import InlineKeyboardButton, InlineKeyboardMarkup

from apps.bot.matn import esc
from apps.users.telegram_ulash import BOSHI, hisobni_top, ulash

_ESKIRGAN = ("⌛ Havola eskirgan yoki ishlatib bo'lingan.\n"
             "Saytda «Mening profilim» sahifasini yangilab, tugmani qayta bosing.")


async def ulash_sora(update, context, kalit):
    """Kimning hisobi ekanini ko'rsatib so'raydi: havolani boshqa odam yuborgan bo'lishi mumkin."""
    user = await sync_to_async(hisobni_top)(kalit)
    if not user:
        await update.message.reply_text(_ESKIRGAN)
        return
    ism = user.get_full_name().strip() or user.username
    await update.message.reply_text(
        "🔗 <b>Telegram akkauntingizni saytga bog'laysizmi?</b>\n\n"
        f"Saytdagi hisob: <b>{esc(ism)}</b>\n"
        f"Login: <code>{esc(user.username)}</code>\n\n"
        "<i>Bu sizning hisobingiz bo'lmasa, «Yo'q» ni bosing.</i>",
        parse_mode='HTML',
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("✅ Ha, bog'lash", callback_data=BOSHI + kalit),
            InlineKeyboardButton("❌ Yo'q", callback_data=BOSHI + 'yoq'),
        ]]),
    )


async def ulash_callback(update, context):
    query = update.callback_query
    await query.answer()
    kalit = query.data[len(BOSHI):]
    if kalit == 'yoq':
        await query.edit_message_text("Bekor qilindi. Hech narsa bog'lanmadi.")
        return
    tg = query.from_user
    natija = await sync_to_async(ulash)(kalit, tg.id, tg.username or '', tg.full_name or '')
    await query.edit_message_text({
        'ok':   "✅ Telegram akkauntingiz saytdagi hisobga bog'landi.\nSaytga qaytishingiz mumkin.",
        'band': "⚠️ Bu Telegram akkaunti saytdagi boshqa hisobga bog'langan.\n"
                "Avval o'sha hisob profilidan uzing.",
    }.get(natija, _ESKIRGAN))
