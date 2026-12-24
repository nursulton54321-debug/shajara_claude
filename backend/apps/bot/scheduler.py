"""
Kunlik eslatma jadvali.

Nima o'zgardi va nega:

  - Ilgari `AsyncIOScheduler` ishlatilgan va `start_scheduler(bot)`
    faqat `run_polling()` ichidan chaqirilgan. Prod webhook orqali
    ishlaydi, ya'ni o'sha yo'lga kirmaydi — kunlik eslatma prodda
    bir marta ham yuborilmagan. Endi scheduler Django
    `AppConfig.ready()` dan ko'tariladi, demak har server
    jarayonida ishlaydi.

  - `BackgroundScheduler` (thread) tanlandi, `AsyncIOScheduler`
    emas: gunicorn jarayonida doimiy ishlaydigan event loop yo'q,
    bor bo'lgani esa webhook'ga tegishli.

  - Vaqt mintaqasi aniq ko'rsatiladi. Ilgari mintaqasiz yozilgan
    edi — Render UTC da ishlaydi, ya'ni belgilangan soat Toshkent
    vaqti bilan besh soat keyin tushardi.

  - Server uxlab qolsa ham eslatma yetadi. Render bepul tarifida
    kechasi hech kim turmaydi va 08:00 o'tib ketadi; cron o'tgan
    vaqt uchun qayta ishlamaydi. Shuning uchun ko'tarilishda
    tekshiramiz: bugun 08:00 o'tgan va yozuv yo'q bo'lsa — darhol
    yuboriladi.

  - Jadvalning o'ziga ham ishonib qolmaymiz. Prodda jarayon tirik,
    scheduler "ishlayapti" deb turgan holda keyingi yurish vaqti
    o'tib ketgani kuzatilgan. Shuning uchun monitoring so'rovi
    (`/api/health/`) har safar `nazorat()` ni chaqiradi.
"""
import logging
import threading
import time
from datetime import timedelta

from django.conf import settings

from apps.bot.eslatma import SOAT, DAQIQA, kunlik_eslatma_yubor, bugun_yuborilganmi

logger = logging.getLogger(__name__)

_scheduler = None
_lock = threading.Lock()

# Yurish vaqti shuncha o'tib ketsa, jadval to'xtagan hisoblanadi
KECHIKISH = timedelta(minutes=10)
# Yuborish yiqilsa, qayta urinish oralig'i (soniya)
QAYTA_URINISH = 900

# Bugungi yurish bazada borligi aniqlangan sana va oxirgi urinish vaqti:
# monitoring tez-tez chaqiradi, har safar bazaga borilmasin.
_nazorat = {'sana': None, 'urinish': None}
_nazorat_lock = threading.Lock()


def _ishla():
    """Scheduler chaqiradigan ish — xatosi butun jarayonni buzmasin."""
    try:
        kunlik_eslatma_yubor()
    except Exception as e:
        logger.error("[Scheduler] kunlik eslatma xatosi: %s", e, exc_info=True)


def _otgan_kunni_qoplash():
    """
    Server 08:00 da uxlab qolgan bo'lsa, uyg'onganda yuboradi.

    Fon threadda: `ready()` ni ushlab turmasligi kerak, aks holda
    sayt ko'tarilishi kechikadi.
    """
    def ish():
        try:
            from django.utils import timezone
            hozir = timezone.localtime()
            if (hozir.hour, hozir.minute) < (SOAT, DAQIQA):
                return                      # vaqti hali kelmagan
            if bugun_yuborilganmi():
                _nazorat['sana'] = hozir.date()
                return
            logger.info("[Scheduler] %s uchun eslatma yuborilmagan — hozir yuboriladi",
                        hozir.date())
            _ishla()
        except Exception as e:
            logger.error("[Scheduler] qoplash xatosi: %s", e, exc_info=True)

    threading.Thread(target=ish, daemon=True, name='eslatma-qoplash').start()


def nazorat():
    """
    Monitoring so'rovidan chaqiriladi: jadval to'xtagan bo'lsa turtadi,
    bugungi eslatma ketmagan bo'lsa yuboradi.

    Takror yuborilmaydi: `EslatmaYurishi.sana` unique.

    @returns (holat, keyingi_yurish_vaqti)
    """
    from django.utils import timezone

    sch = _scheduler
    if sch is None:
        return "yo'q", None

    hozir = timezone.localtime()
    ish = sch.get_job('kunlik_eslatma')
    keyingi = ish.next_run_time if ish else None
    holat = 'ishlayapti'
    if not sch.running or keyingi is None or keyingi < hozir - KECHIKISH:
        holat = "to'xtagan"
        logger.error("[Scheduler] jadval to'xtagan: keyingi yurish %s", keyingi)
        if sch.running:
            sch.wakeup()

    if (hozir.hour, hozir.minute) >= (SOAT, DAQIQA):
        with _nazorat_lock:
            oxirgi = _nazorat['urinish']
            kerak = (_nazorat['sana'] != hozir.date()
                     and (oxirgi is None or time.monotonic() - oxirgi > QAYTA_URINISH))
            if kerak:
                _nazorat['urinish'] = time.monotonic()
        if kerak:
            _otgan_kunni_qoplash()
    return holat, keyingi


def start_scheduler(bot=None, qoplash=True):
    """
    Kunlik eslatma jadvalini ishga tushiradi.

    `bot` argumenti endi ishlatilmaydi — xabar yuborishda Telegram
    klienti eslatma.py ichida tuziladi. Argument eski chaqiruv
    (bot.py::_scheduler_post_init) buzilmasligi uchun qoldirilgan.

    `qoplash=False` — o'tgan kunni qoplash threadini ishga
    tushirmaydi. Testlarda shu kerak: thread test bazasiga tegib,
    uni o'chirishga xalaqit beradi.
    """
    global _scheduler
    with _lock:
        if _scheduler is not None:
            return _scheduler

        from apscheduler.schedulers.background import BackgroundScheduler
        from apscheduler.triggers.cron import CronTrigger

        _scheduler = BackgroundScheduler(timezone=settings.TIME_ZONE)
        _scheduler.add_job(
            _ishla,
            trigger=CronTrigger(hour=SOAT, minute=DAQIQA, timezone=settings.TIME_ZONE),
            id='kunlik_eslatma',
            replace_existing=True,
            coalesce=True,            # bir necha o'tkazib yuborilgani bitta bo'lsin
            max_instances=1,
            misfire_grace_time=3600,  # bir soat kechikkani ham yuborilsin
        )
        _scheduler.start()
        logger.info("[Scheduler] kunlik eslatma: har kuni %02d:%02d (%s)",
                    SOAT, DAQIQA, settings.TIME_ZONE)

    if qoplash:
        _otgan_kunni_qoplash()
    return _scheduler
