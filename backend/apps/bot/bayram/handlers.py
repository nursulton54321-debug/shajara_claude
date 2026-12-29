"""Tabrik tugmasi va bosh admin uchun oldindan ko'rish: /tabrik."""
from asgiref.sync import sync_to_async

from apps.bot.bayram.matn import tilak
from apps.bot.bayram.yubor import bitta_yubor, kimlarga, shajara_soni
from apps.bot.matn import esc


async def tilak_callback(update, context):
    q = update.callback_query
    await q.answer(tilak(q.from_user.id), show_alert=True)


async def tabrik_korish(update, context):
    """Tabrikni faqat so'ragan bosh adminga ko'rsatadi va kimlarga borishini aytadi."""
    from apps.bot.models import TelegramUser
    if update.effective_chat.type != 'private':
        return
    odam = await TelegramUser.objects.select_related('user').filter(
        telegram_id=update.effective_user.id, status=TelegramUser.STATUS_APPROVED).afirst()
    if not odam or not odam.user or not odam.user.is_superuser:
        return
    royxat = await sync_to_async(kimlarga)()
    avlod, soni = await sync_to_async(shajara_soni)()
    ism = next((i for cid, i, _ in royxat if cid == odam.telegram_id), odam.full_name)
    await bitta_yubor(context.bot, odam.telegram_id, ism, False, avlod, soni, {})
    guruhlar = [nom for _, nom, g in royxat if g]
    odamlar = [i or 'ismsiz' for _, i, g in royxat if not g]
    await update.message.reply_text(
        "👆 <b>Bu — namuna, faqat sizga ko'rindi.</b>\n"
        "Hammaga 1-yanvar 00:00 da o'zi ketadi.\n\n"
        f"👤 <b>Odamlar ({len(odamlar)}):</b> {esc(', '.join(odamlar)) or '—'}\n"
        f"👥 <b>Guruhlar ({len(guruhlar)}):</b> {esc(', '.join(guruhlar)) or '—'}"
        + ('' if guruhlar else "\n\n<i>Guruh ulanmagan. Guruhda shu buyruqni yozing:</i>\n"
                               f"<code>/guruh@{esc(context.bot.username)}</code>"),
        parse_mode='HTML')
