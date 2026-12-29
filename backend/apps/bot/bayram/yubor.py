"""
Yangi yil tabrigini yuborish: 1-yanvar 00:00 (Toshkent).

Har chatga bir marta: yuborishdan OLDIN `TabrikXabari` yozuvi olinadi
(yil + chat_id unique). Server o'rtada o'chsa yoki tarmoq uzilsa, qolganlari
keyingi daqiqada davom etadi.
"""
import asyncio
import logging
import threading
from datetime import timedelta
from pathlib import Path

import httpx
from django.conf import settings
from django.utils import timezone

from apps.bot.bayram.matn import YIL, tabrik_matni

logger = logging.getLogger(__name__)

RASM = Path(__file__).with_name('yangi_yil.gif')
SAYT = 'https://shajara-frontend.onrender.com'
SALYUT = '5046509860389126442'          # Telegram xabar effekti: 🎉 (faqat shaxsiy chatda)
YARIM_QOLGAN = timedelta(minutes=10)

_lock = threading.Lock()
_bajar = asyncio.run
_tugadi = False


def vaqtimi(hozir=None) -> bool:
    """1-yanvar kuni: yarim tunda server uxlab qolsa ham tabrik shu kuni yetadi."""
    hozir = hozir or timezone.localtime()
    return not _tugadi and (hozir.year, hozir.month, hozir.day) == (YIL, 1, 1)


def tugmalar():
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("🎁 Menga atalgan tilak", callback_data='tilak')],
        [InlineKeyboardButton("🌳 Shajaraga kirish", url=f'{SAYT}/tree')],
    ])


def kimlarga() -> list[tuple[int, str, bool]]:
    """(chat_id, ism, guruhmi): tasdiqlangan bot a'zolari, saytda bog'langanlar, guruhlar."""
    from apps.bot.models import BotGuruh, TelegramUser
    from apps.users.models import User

    odamlar = {}
    for u in User.objects.filter(is_active=True, telegram_id__isnull=False):
        odamlar[u.telegram_id] = u.first_name or u.telegram_ism
    for t in TelegramUser.objects.select_related('user'):
        if t.status == TelegramUser.STATUS_APPROVED:
            ism = (t.user.first_name if t.user else '') or t.full_name or t.telegram_name
            odamlar[t.telegram_id] = odamlar.get(t.telegram_id) or ism
        elif t.status == TelegramUser.STATUS_REJECTED:
            odamlar.pop(t.telegram_id, None)
    return ([(i, ism, False) for i, ism in odamlar.items()]
            + [(g.chat_id, g.nomi, True) for g in BotGuruh.objects.filter(faol=True)])


def shajara_soni() -> tuple[int, int]:
    """(avlodlar, shaxslar) — hisoblab bo'lmasa tabrik bu qatorsiz ketadi."""
    try:
        from apps.bot.stat_hisob import hisobla
        st = hisobla(timezone.localdate())
        return len(st['avlodlar']), st['jami']
    except Exception as e:
        logger.warning("[Tabrik] shajara soni olinmadi: %s", e)
        return 0, 0


async def bitta_yubor(bot, chat_id, ism, guruh, avlod, soni, fayl):
    """Animatsiya + matn. Fayl bir marta yuklanadi, keyin file_id ishlatiladi."""
    from telegram.error import BadRequest
    kw = dict(chat_id=chat_id, caption=tabrik_matni(ism, avlod, soni, guruh),
              parse_mode='HTML', reply_markup=tugmalar(), read_timeout=60, write_timeout=60)

    def yukla():
        return fayl.get('id') or RASM.read_bytes()

    try:
        x = await bot.send_animation(animation=yukla(), filename='yangi_yil.gif',
                                     message_effect_id=None if guruh else SALYUT, **kw)
    except BadRequest as e:
        if guruh or 'effect' not in str(e).lower():
            raise
        x = await bot.send_animation(animation=yukla(), filename='yangi_yil.gif', **kw)
    hujjat = getattr(x, 'animation', None) or getattr(x, 'document', None)
    if hujjat:
        fayl['id'] = hujjat.file_id


def _ol(chat_id) -> bool:
    """Shu chatga yuborish huquqini oladi: bir vaqtda faqat bitta jarayon oladi."""
    from apps.bot.models import TabrikXabari
    hozir = timezone.now()
    yozuv, yangi = TabrikXabari.objects.get_or_create(yil=YIL, chat_id=chat_id)
    return yangi or TabrikXabari.objects.filter(
        pk=yozuv.pk, holat=TabrikXabari.OLINDI, vaqt__lt=hozir - YARIM_QOLGAN,
    ).update(vaqt=hozir) == 1


async def _hammaga(royxat, avlod, soni) -> tuple[int, int, int]:
    from asgiref.sync import sync_to_async
    from telegram import Bot
    from telegram.error import BadRequest, ChatMigrated, Forbidden, RetryAfter, TimedOut
    from apps.bot.models import BotGuruh, TabrikXabari

    ketdi = xato = qoldi = 0
    fayl = {}
    async with Bot(settings.TELEGRAM_BOT_TOKEN) as bot:
        for chat_id, ism, guruh in royxat:
            if not await sync_to_async(_ol)(chat_id):
                continue
            yozuv = TabrikXabari.objects.filter(yil=YIL, chat_id=chat_id)
            manzil = chat_id
            holat = None
            for _ in range(3):
                try:
                    await bitta_yubor(bot, manzil, ism, guruh, avlod, soni, fayl)
                    holat = TabrikXabari.KETDI
                except RetryAfter as e:
                    kut = e.retry_after
                    await asyncio.sleep((kut.total_seconds() if hasattr(kut, 'total_seconds') else kut) + 1)
                    holat = None
                    continue
                except ChatMigrated as e:
                    # Guruh superguruhga aylangan: Telegram yangi manzilni aytadi
                    manzil, holat = e.new_chat_id, None
                    eski = BotGuruh.objects.filter(chat_id=chat_id)
                    if await BotGuruh.objects.filter(chat_id=manzil).aexists():
                        await eski.aupdate(faol=False)      # yangisi ro'yxatda alohida turibdi
                        holat = TabrikXabari.KETDI
                        break
                    await eski.aupdate(chat_id=manzil)
                    await TabrikXabari.objects.aget_or_create(
                        yil=YIL, chat_id=manzil, defaults={'holat': TabrikXabari.KETDI})
                    continue
                except (Forbidden, BadRequest) as e:
                    logger.warning("[Tabrik] %s ga yuborilmadi: %s", chat_id, e)
                    holat = TabrikXabari.XATO
                except Exception as e:
                    if isinstance(e, TimedOut) and isinstance(e.__cause__, httpx.ReadTimeout):
                        # So'rov ketgan, javob kechikdi: ikkinchi nusxadan ko'ra shunisi yaxshi
                        holat = TabrikXabari.KETDI
                        break
                    logger.warning("[Tabrik] %s — tarmoq xatosi, qayta uriniladi: %s", chat_id, e)
                    holat = None
                break
            if holat is None:
                qoldi += 1
                await TabrikXabari.objects.filter(yil=YIL, chat_id__in=(chat_id, manzil)).adelete()
                continue
            await yozuv.aupdate(holat=holat)
            ketdi += holat == TabrikXabari.KETDI
            xato += holat == TabrikXabari.XATO
            await asyncio.sleep(0.06)
    return ketdi, xato, qoldi


def tabrik_yubor():
    """Hali olmaganlarning hammasiga yuboradi. @returns (ketdi, xato, qoldi) yoki None (boshqa thread band)."""
    global _tugadi
    if not getattr(settings, 'TELEGRAM_BOT_TOKEN', ''):
        return None
    if not _lock.acquire(blocking=False):
        return None
    try:
        from django.db import close_old_connections
        from apps.bot.models import TabrikXabari
        close_old_connections()
        natija = _bajar(_hammaga(kimlarga(), *shajara_soni()))
        logger.info("[Tabrik] ketdi %d, xato %d, qoldi %d", *natija)
        _tugadi = not natija[2] and not TabrikXabari.objects.filter(
            yil=YIL, holat=TabrikXabari.OLINDI).exists()
        return natija
    finally:
        _lock.release()
