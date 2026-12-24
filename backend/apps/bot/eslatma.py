"""
Kunlik eslatma — har kuni ertalab Telegram va brauzer orqali yuboriladi.

Nega alohida modul kerak bo'ldi: ilgari bu ish scheduler.py ichida
o'z SQL so'rovi bilan bajarilardi va ikki sabab bilan HECH QACHON
ishlamagan:

  1. `start_scheduler()` faqat `run_polling()` dan chaqirilardi,
     ya'ni lokal rejimda. Prod webhook orqali ishlaydi va
     scheduler'ga umuman tegmasdi.

  2. Ishga tushsa ham darhol yiqilardi: filtri
     `TelegramUser.objects.filter(is_active=True)` edi, bunday
     maydon esa modelda yo'q (status bor). `try/except` buni
     log qatoriga aylantirib yashirardi.

Bundan tashqari eslatmalar Reminder modelini chetlab o'tgani uchun
vafot etganlar ham "N yosh!" deb tirikdek chiqardi — bu veb va bot
menyusida allaqachon tuzatilgan edi.

Endi manba bitta: persons.services.collect_reminders. Veb, bot
menyusi va kunlik xabar — hammasi shu mantiqdan oziqlanadi.
"""
import asyncio
import logging
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)

# Soat necha da yuboriladi (Asia/Tashkent — settings.TIME_ZONE)
SOAT, DAQIQA = 8, 0

# Yurish shuncha vaqtda tugamasa, server o'rtada o'chgan deb hisoblanadi
YARIM_QOLGAN = timedelta(minutes=10)


def _soni(items) -> int:
    """Kunlik xabarga tushadigan eslatmalar soni."""
    from apps.bot.kunlik_matn import ajrat
    return sum(len(g) for g in ajrat(items))


async def _yubor(bugun) -> tuple[int, int, int]:
    """
    Bugungi eslatmalarni tasdiqlangan foydalanuvchilarga yuboradi.
    @returns (eslatma_soni, yuborilgan, xatolar)
    """
    from telegram import Bot
    from apps.bot.models import TelegramUser
    from apps.bot.kunlik_matn import kunlik_matn
    from apps.persons.services import collect_reminders

    items = await collect_reminders('today', today=bugun)

    # Matn menyudagi ro'yxatdan boshqa: kunlik xabarda faqat
    # tug'ilgan kun, vafot etgan kun va xotira kuni qoladi
    # (apps/bot/kunlik_matn.py). Bugun shulardan biri ham
    # bo'lmasa — hech narsa yuborilmaydi.
    matn = kunlik_matn(items, bugun)
    if not matn:
        logger.info("[Eslatma] %s — bugun tug'ilgan/vafot/xotira kuni yo'q", bugun)
        return 0, 0, 0

    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        logger.warning("[Eslatma] TELEGRAM_BOT_TOKEN yo'q — yuborilmadi")
        return _soni(items), 0, 0

    # Faqat tasdiqlangan foydalanuvchilar (modelda is_active yo'q)
    kimga = [
        t async for t in TelegramUser.objects
        .filter(status=TelegramUser.STATUS_APPROVED)
        .values_list('telegram_id', flat=True)
    ]
    if not kimga:
        logger.info("[Eslatma] tasdiqlangan foydalanuvchi yo'q")
        return _soni(items), 0, 0

    bot  = Bot(token)
    yuborilgan = xatolar = 0
    for tg_id in kimga:
        try:
            await bot.send_message(chat_id=tg_id, text=matn, parse_mode='HTML')
            yuborilgan += 1
        except Exception as e:
            # Botni bloklagan yoki chatni o'chirgan odam bo'lishi mumkin —
            # bu butun yurishni to'xtatmasligi kerak
            xatolar += 1
            logger.warning("[Eslatma] %s ga yuborilmadi: %s", tg_id, e)

    logger.info("[Eslatma] %s — %d eslatma, %d xabar, %d xato",
                bugun, _soni(items), yuborilgan, xatolar)
    return _soni(items), yuborilgan, xatolar


def _push_yubor(bugun) -> int:
    """
    O'sha eslatmalarni brauzer bildirishnomasi qilib yuboradi.

    Xatosi tashqariga chiqmaydi: Telegram xabari bu paytda ketib bo'lgan,
    yurish yiqilgan deb hisoblansa u ikkinchi marta yuborilardi.
    """
    try:
        from asgiref.sync import async_to_sync
        from apps.bot.kunlik_matn import push_xabarlari
        from apps.persons.push import hammaga_yubor
        from apps.persons.services import collect_reminders

        items = async_to_sync(collect_reminders)('today', today=bugun)
        yuborilgan, xatolar = hammaga_yubor(push_xabarlari(items, bugun))
        logger.info("[Push] %s — %d yuborildi, %d xato", bugun, yuborilgan, xatolar)
        return yuborilgan
    except Exception as e:
        logger.error("[Push] %s — yiqildi: %s", bugun, e, exc_info=True)
        return 0


def kunlik_eslatma_yubor(bugun=None, majburan=False):
    """
    Kunlik eslatmani yuboradi va yurishni yozib qo'yadi.

    Bir kunda faqat bir marta yuboriladi: `EslatmaYurishi.sana`
    unique, shuning uchun server bir necha marta qayta ishga
    tushsa ham xabar takrorlanmaydi.

    Istisno: server yuborish o'rtasida o'chgan bo'lsa (`tugagan=False`),
    yurish boshidan bajariladi. Kimgadir ikkinchi nusxa borishi mumkin,
    lekin bu eslatmaning umuman yo'qolishidan yaxshi.

    @param majburan  yozuvga qaramay yuborish (qo'lda sinash uchun)
    @returns yurish haqida dict, yoki None (bugun allaqachon yuborilgan)
    """
    from apps.bot.models import EslatmaYurishi

    bugun = bugun or timezone.localdate()

    if not majburan:
        yurish, yangi = EslatmaYurishi.objects.get_or_create(sana=bugun)
        if not yangi:
            # Shartli UPDATE: bir vaqtda ikki jarayon urinsa, bittasi oladi
            hozir = timezone.now()
            yangi = EslatmaYurishi.objects.filter(
                pk=yurish.pk, tugagan=False, vaqt__lt=hozir - YARIM_QOLGAN,
            ).update(vaqt=hozir) == 1
            if yangi:
                logger.warning("[Eslatma] %s — yarmida uzilgan, qayta yuboriladi", bugun)
        if not yangi:
            logger.info("[Eslatma] %s — allaqachon yuborilgan, o'tkazib yuborildi", bugun)
            return None
    else:
        yurish, _ = EslatmaYurishi.objects.get_or_create(sana=bugun)

    try:
        soni, yuborilgan, xatolar = asyncio.run(_yubor(bugun))
    except Exception as e:
        # Yozuv qoldirmaymiz — ertaga (yoki qayta urinishda) yana urinib ko'rsin
        logger.error("[Eslatma] %s — yiqildi: %s", bugun, e, exc_info=True)
        EslatmaYurishi.objects.filter(pk=yurish.pk).delete()
        raise

    yurish.eslatma_soni = soni
    yurish.yuborilgan   = yuborilgan
    yurish.xatolar      = xatolar
    yurish.push_yuborilgan = _push_yubor(bugun)
    yurish.tugagan = True
    yurish.save(update_fields=['eslatma_soni', 'yuborilgan', 'xatolar', 'push_yuborilgan', 'tugagan'])
    return {'sana': bugun, 'eslatma_soni': soni,
            'yuborilgan': yuborilgan, 'xatolar': xatolar,
            'push': yurish.push_yuborilgan}


def bugun_yuborilganmi(bugun=None) -> bool:
    from apps.bot.models import EslatmaYurishi
    bugun = bugun or timezone.localdate()
    return EslatmaYurishi.objects.filter(sana=bugun, tugagan=True).exists()
