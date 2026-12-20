import logging
import os
import sys

from django.apps import AppConfig

logger = logging.getLogger(__name__)

# Scheduler faqat haqiqiy server jarayonida kerak. Bu buyruqlarda
# ishga tushishi kerak emas: migratsiya ham, test ham eslatma
# yubormasligi lozim.
TEGMASLIK = {
    'migrate', 'makemigrations', 'collectstatic', 'test', 'shell',
    'createsuperuser', 'dbshell', 'showmigrations', 'loaddata',
    'dumpdata', 'ci_seed', 'kunlik_eslatma', 'runbot', 'check',
}


class BotConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name               = 'apps.bot'
    verbose_name       = 'Telegram Bot'

    def ready(self):
        """
        Kunlik eslatma scheduler'ini shu yerda ishga tushiramiz.

        Ilgari u faqat `run_polling()` ichidan chaqirilardi, ya'ni
        LOKAL rejimda. Prod webhook orqali ishlaydi va o'sha yo'lga
        hech qachon kirmaydi — natijada kunlik tug'ilgan kun
        eslatmasi prodda bir marta ham yuborilmagan.

        `ready()` har server jarayonida bir marta chaqiriladi.
        gunicorn.conf.py da `workers = 1`, shuning uchun scheduler
        ham bitta bo'ladi. Agar kelajakda worker ko'paysa ham
        EslatmaYurishi.sana unique bo'lgani uchun xabar
        takrorlanmaydi.
        """
        if os.environ.get('SHAJARA_SCHEDULER') == '0':
            return
        buyruq = sys.argv[1] if len(sys.argv) > 1 else ''
        if buyruq in TEGMASLIK:
            return
        # runserver avtomatik qayta yuklaganda ikki jarayon bo'ladi:
        # ota jarayon faqat kuzatadi, xizmat ko'rsatadigani — bola,
        # unda RUN_MAIN='true'. Scheduler faqat bolada ishlasin.
        # `--noreload` bo'lsa ota jarayon yo'q, RUN_MAIN ham yo'q —
        # bu holatda to'xtatmaymiz.
        if (buyruq == 'runserver'
                and '--noreload' not in sys.argv
                and os.environ.get('RUN_MAIN') != 'true'):
            return

        try:
            from apps.bot.scheduler import start_scheduler
            start_scheduler()
        except Exception as e:
            # Scheduler ko'tarilmasa ham sayt ishlashi kerak
            logger.error("[Scheduler] ishga tushmadi: %s", e, exc_info=True)

        # Webhook endi sirli kalit bilan tekshiriladi. Telegramda
        # ro'yxatdan o'tgan eski webhook'da kalit yo'q, shuning uchun
        # server ko'tarilganda uni jimgina qayta ro'yxatdan o'tkazamiz —
        # aks holda bot hech qanday xabar qabul qilmay qolardi.
        try:
            from apps.bot.webhook_setup import (
                backend_manzili, fonda_royxatdan_otkaz,
            )
            if backend_manzili():
                fonda_royxatdan_otkaz()
        except Exception as e:
            logger.error("[Bot] webhook sozlanmadi: %s", e, exc_info=True)
