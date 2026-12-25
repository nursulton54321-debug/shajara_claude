"""
Bot — statistika: bitta xabarda to'rtta chizma, ostidagi tugmalar bilan almashadi.
"""
import hashlib
import io
import json
import logging

from asgiref.sync import sync_to_async
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, InputFile, InputMediaPhoto, Update
from telegram.error import BadRequest
from telegram.ext import ContextTypes

from apps.bot.handlers.utils import check_approved

logger = logging.getLogger(__name__)

BOLIMLAR = {
    'umumiy':    ('👥 Umumiy',   "👥 <b>Umumiy</b>: har bir barg — oilaning bir a'zosi"),
    'oylar':     ('🎂 Oylar',    "🎂 <b>Oylar</b>: gulbarg qancha uzun bo'lsa, shu oyda shuncha ko'p kishi tug'ilgan"),
    'avlodlar':  ('🌳 Avlodlar', '🌳 <b>Avlodlar</b> va hayotdagilarning yosh guruhlari'),
    'rekordlar': ('🏆 Rekord',   '🏆 <b>Oila rekordlari</b>'),
}

# (bo'lim, raqamlar xeshi) -> Telegram file_id: raqam o'zgarmasa qayta chizilmaydi
_chizilgan: dict[tuple[str, str], str] = {}


def _kb(faol: str) -> InlineKeyboardMarkup:
    t = [InlineKeyboardButton(('• ' if k == faol else '') + nom, callback_data=f'st_{k}')
         for k, (nom, _) in BOLIMLAR.items()]
    return InlineKeyboardMarkup([t[:2], t[2:]])


@sync_to_async
def _chizma(bolim: str):
    """@returns (kalit, file_id yoki JPEG baytlari)"""
    from django.utils import timezone
    from apps.bot.stat_hisob import hisobla
    from apps.bot.stats_renderer import CHIZMALAR
    st = hisobla(timezone.localdate())
    kalit = (bolim, hashlib.sha256(json.dumps(st).encode()).hexdigest())
    return kalit, _chizilgan.get(kalit) or CHIZMALAR[bolim](st)


def _eslab_qol(kalit, xabar):
    if getattr(xabar, 'photo', None):
        for eski in [k for k in _chizilgan if k[0] == kalit[0]]:
            del _chizilgan[eski]
        _chizilgan[kalit] = xabar.photo[-1].file_id


def _fayl(rasm):
    return rasm if isinstance(rasm, str) else InputFile(io.BytesIO(rasm), filename='statistika.jpg')


async def handle_stats(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if not await check_approved(update):
        return
    await context.bot.send_chat_action(update.effective_chat.id, 'upload_photo')
    try:
        kalit, rasm = await _chizma('umumiy')
        xabar = await update.message.reply_photo(
            photo=_fayl(rasm), caption=BOLIMLAR['umumiy'][1], parse_mode='HTML', reply_markup=_kb('umumiy'))
        _eslab_qol(kalit, xabar)
    except Exception as e:
        logger.error('handle_stats xato: %s', e, exc_info=True)
        await update.message.reply_text("❌ Statistika chizilmadi. Birozdan keyin qayta urinib ko'ring.")


async def stat_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    q = update.callback_query
    bolim = q.data.removeprefix('st_')
    if bolim not in BOLIMLAR or not await check_approved(update):
        await q.answer()
        return
    await q.answer()
    try:
        kalit, rasm = await _chizma(bolim)
        xabar = await q.edit_message_media(
            InputMediaPhoto(_fayl(rasm) if isinstance(rasm, str) else rasm,
                            caption=BOLIMLAR[bolim][1], parse_mode='HTML', filename='statistika.jpg'),
            reply_markup=_kb(bolim))
        _eslab_qol(kalit, xabar)
    except BadRequest as e:
        # Ochiq turgan bo'lim yana bosildi
        if 'not modified' not in str(e).lower():
            raise
