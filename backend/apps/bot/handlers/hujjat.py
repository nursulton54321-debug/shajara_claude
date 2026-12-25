"""
Bot — shajara kitobi va bir varaqli shajarani yuklab berish.
"""
import asyncio
import io
import logging

from asgiref.sync import sync_to_async
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, InputFile, Update
from telegram.ext import ContextTypes

from apps.bot import pdf_yasa
from apps.bot.handlers.utils import check_approved

logger = logging.getLogger(__name__)

NOMI = {
    'kitob': ('📖', 'Shajara kitobi'),
    'a4':    ('📄', 'Bir varaqda shajara (A4)'),
    'a3':    ('🗺️', 'Bir varaqda shajara (A3)'),
}

_navbat: asyncio.Lock | None = None        # serverda bir vaqtda bitta PDF
_band: set[tuple[int, str]] = set()        # (chat, tur) — ikki marta bosilganda
_ishlar: set[asyncio.Task] = set()         # Task yig'ishtirib olinmasin
_tayyor: dict[str, tuple[str, str, str]] = {}   # tur -> (kalit, file_id, izoh)


def hujjat_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([[
        InlineKeyboardButton('📖 Kitob', callback_data='pdf_kitob'),
        InlineKeyboardButton('📄 A4', callback_data='pdf_a4'),
        InlineKeyboardButton('🗺️ A3', callback_data='pdf_a3'),
    ]])


def _tayyorla(turi: str):
    """Ma'lumotni o'qib, kerak bo'lsa PDF tuzadi (alohida oqimda)."""
    from django.db import connection
    from django.utils import timezone
    try:
        data = pdf_yasa.malumot(turi)
        k = pdf_yasa.kalit(data, timezone.localdate())
    finally:
        # PDF tuzilguncha baza ulanishi band turmasin
        connection.close()
    eski = _tayyor.get(turi)
    if eski and eski[0] == k:
        return k, None, None, len(data['persons'])
    pdf, info = pdf_yasa.yasa(data)
    return k, pdf, info, len(data['persons'])


def _izoh(turi: str, info: dict, soni: int) -> str:
    belgi, nomi = NOMI[turi]
    izoh = f"{belgi} <b>{nomi}</b>\n👥 {soni} kishi · {info['pages']} bet"
    if turi == 'a4' and (info.get('namePt') or 9) < 6:
        izoh += "\n\n<i>Yozuv mayda chiqdi, chop etish uchun A3 qulayroq.</i>"
    return izoh


async def _yubor(xabar, chat_id: int, turi: str):
    global _navbat
    if _navbat is None:
        _navbat = asyncio.Lock()
    belgi, nomi = NOMI[turi]
    holat = await xabar.reply_text(
        f"{belgi} <b>{nomi}</b> tayyorlanmoqda…\n<i>Bir daqiqagacha vaqt olishi mumkin.</i>",
        parse_mode='HTML')
    try:
        async with _navbat:
            k, pdf, info, soni = await sync_to_async(_tayyorla, thread_sensitive=False)(turi)
            if pdf is None:
                _, fayl, izoh = _tayyor[turi]
            else:
                fayl = InputFile(io.BytesIO(pdf), filename=info['fileName'])
                izoh = _izoh(turi, info, soni)
            yuborilgan = await xabar.reply_document(document=fayl, caption=izoh, parse_mode='HTML')
            if yuborilgan.document:
                _tayyor[turi] = (k, yuborilgan.document.file_id, izoh)
        await holat.delete()
    except pdf_yasa.PdfXatosi as e:
        await holat.edit_text(f'❌ {e}')
    except Exception as e:
        logger.error('[PDF] %s yuborilmadi: %s', turi, e, exc_info=True)
        await holat.edit_text("❌ Hujjat yuborilmadi. Birozdan keyin qayta urinib ko'ring.")
    finally:
        _band.discard((chat_id, turi))


async def _boshla(update: Update, turi: str):
    if not await check_approved(update):
        return
    xabar, chat_id = update.effective_message, update.effective_chat.id
    if (chat_id, turi) in _band:
        await xabar.reply_text('⏳ Bu hujjat allaqachon tayyorlanmoqda.')
        return
    _band.add((chat_id, turi))
    # Fonda: webhook xabarlarni navbat bilan ishlaydi, kutib tursak
    # PDF tuzilguncha bot hammaga javob bermay qolardi.
    ish = asyncio.get_running_loop().create_task(_yubor(xabar, chat_id, turi))
    _ishlar.add(ish)
    ish.add_done_callback(_ishlar.discard)


async def handle_kitob(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await _boshla(update, 'kitob')


async def handle_a4(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await _boshla(update, 'a4')


async def handle_a3(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await _boshla(update, 'a3')


async def pdf_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.callback_query.answer()
    turi = update.callback_query.data.removeprefix('pdf_')
    if turi in NOMI:
        await _boshla(update, turi)
