"""
Bot xatolarini ushlab, adminga xabar beradi.

Buncha vaqt handler ichidagi har qanday xato jim logga tushib,
yo'qolardi: foydalanuvchi tugmani bosardi, bot javob bermasdi va
buni hech kim bilmasdi. Endi xato adminga yetib boradi.
"""
import html
import logging
import time
import traceback

logger = logging.getLogger(__name__)

# Bir xil xato takrorlanaversa Telegramni to'ldirmaslik uchun:
# har bir xato turi uchun shuncha soniyada bir marta xabar yuboriladi.
JIM_DAVR = 15 * 60

# {xato_kaliti: oxirgi yuborilgan vaqt}
_oxirgi_yuborilgan: dict[str, float] = {}

# Bitta xabarga sig'adigan traceback uzunligi (Telegram chegarasi 4096)
MAX_TRACEBACK = 2500


def _throttle(kalit: str) -> bool:
    """True qaytarsa — bu xato haqida hozir xabar yubormaymiz."""
    hozir = time.time()
    oxirgi = _oxirgi_yuborilgan.get(kalit, 0)
    if hozir - oxirgi < JIM_DAVR:
        return True
    _oxirgi_yuborilgan[kalit] = hozir
    # Lug'at cheksiz o'smasin
    if len(_oxirgi_yuborilgan) > 200:
        eskilar = sorted(_oxirgi_yuborilgan.items(), key=lambda x: x[1])[:100]
        for k, _ in eskilar:
            _oxirgi_yuborilgan.pop(k, None)
    return False


async def error_handler(update, context):
    """python-telegram-bot chaqiradigan umumiy xato ishlovchisi."""
    xato = context.error
    logger.error('[Bot] handler xatosi', exc_info=xato)

    try:
        kalit = f'{type(xato).__name__}:{xato}'[:200]
        if _throttle(kalit):
            return

        iz = ''.join(
            traceback.format_exception(type(xato), xato, xato.__traceback__)
        )[-MAX_TRACEBACK:]

        kim = ''
        nima = ''
        if update is not None and getattr(update, 'effective_user', None):
            u = update.effective_user
            kim = f'\n👤 Kim: {html.escape(str(u.full_name or u.id))} (<code>{u.id}</code>)'
        if update is not None and getattr(update, 'effective_message', None):
            matn = (update.effective_message.text or '')[:80]
            if matn:
                nima = f'\n💬 Yozgani: {html.escape(matn)}'
        if update is not None and getattr(update, 'callback_query', None):
            nima = f'\n🔘 Tugma: {html.escape(str(update.callback_query.data))[:80]}'

        xabar = (
            '🛑 <b>Botda xato</b>\n'
            '━━━━━━━━━━━━━━━\n'
            f'<b>{html.escape(type(xato).__name__)}</b>: '
            f'{html.escape(str(xato))[:300]}'
            f'{kim}{nima}\n\n'
            f'<pre>{html.escape(iz)}</pre>\n'
            f'<i>Keyingi {JIM_DAVR // 60} daqiqada shu xato haqida '
            f'qayta xabar kelmaydi.</i>'
        )

        from asgiref.sync import sync_to_async
        from apps.persons.backup import _admin_chat_ids

        chat_ids = await sync_to_async(_admin_chat_ids)()
        for chat_id in chat_ids:
            try:
                await context.bot.send_message(
                    chat_id=chat_id, text=xabar, parse_mode='HTML',
                )
            except Exception as e:
                logger.warning(f'[Bot] xato xabarini {chat_id} ga yuborib bo\'lmadi: {e}')

    except Exception:
        # Xato ishlovchisining o'zi yiqilmasin — aks holda cheksiz halqa
        logger.exception('[Bot] error_handler ichida xato')


def register(app):
    """Error handler'ni ilovaga ulaydi."""
    app.add_error_handler(error_handler)
