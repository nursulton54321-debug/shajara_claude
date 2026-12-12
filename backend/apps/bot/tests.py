"""
Bot testlari.

Bu papkada ilgari bitta ham test yo'q edi — shuning uchun kunlik
eslatmaning prodda umuman ishlamayotgani uzoq vaqt sezilmagan.
Avvalo eng qimmatga tushgan joydan boshlanadi: kunlik eslatma.
"""
from datetime import date, timedelta
from unittest.mock import AsyncMock, patch

from django.test import TestCase, override_settings
from django.utils import timezone


def _soxta_yuborish(side_effect=None):
    """
    Telegram'ga haqiqatan xabar ketmasligi uchun.

    `patch('telegram.Bot')` ishlamaydi: ExtBot undan meros oladi,
    MagicMock'dan meros olish esa metaclass to'qnashuvi beradi.
    Shuning uchun faqat send_message almashtiriladi — Bot
    obyektini tuzish tarmoqqa chiqmaydi.
    """
    import telegram
    return patch.object(telegram.Bot, 'send_message',
                        new_callable=AsyncMock, side_effect=side_effect)


# Token testning o'zidan beriladi: CI muhitida TELEGRAM_BOT_TOKEN yo'q,
# test esa qaysi mashinada ishlashidan qat'i nazar bir xil natija
# berishi kerak. send_message baribir almashtirilgan — tarmoqqa chiqmaydi.
@override_settings(TELEGRAM_BOT_TOKEN='sinov-token')
class EslatmaYurishiTests(TestCase):
    """Bir kunda bir marta — server qayta ishga tushsa ham."""

    def _odam(self, **q):
        from apps.persons.models import Person
        asos = dict(first_name='Sinov', last_name='Odamov', gender='male')
        asos.update(q)
        return Person.objects.create(**asos)

    def _foydalanuvchi(self, tg_id=111, status=None):
        from apps.bot.models import TelegramUser
        return TelegramUser.objects.create(
            telegram_id=tg_id,
            status=status or TelegramUser.STATUS_APPROVED,
        )

    def test_takror_yuborilmaydi(self):
        from apps.bot.eslatma import kunlik_eslatma_yubor
        from apps.bot.models import EslatmaYurishi

        bugun = date(2026, 6, 15)
        self._odam(birth_date=date(1990, 6, 15))
        self._foydalanuvchi()

        with _soxta_yuborish():
            birinchi = kunlik_eslatma_yubor(bugun=bugun)
            ikkinchi = kunlik_eslatma_yubor(bugun=bugun)

        self.assertIsNotNone(birinchi, "birinchi yurish o'tishi kerak")
        self.assertIsNone(ikkinchi, "ikkinchi yurish o'tkazib yuborilishi kerak")
        self.assertEqual(EslatmaYurishi.objects.filter(sana=bugun).count(), 1)

    def test_majburan_qayta_yuborish_mumkin(self):
        from apps.bot.eslatma import kunlik_eslatma_yubor

        bugun = date(2026, 6, 15)
        self._odam(birth_date=date(1990, 6, 15))
        self._foydalanuvchi()

        with _soxta_yuborish():
            kunlik_eslatma_yubor(bugun=bugun)
            qayta = kunlik_eslatma_yubor(bugun=bugun, majburan=True)

        self.assertIsNotNone(qayta)

    def test_yiqilsa_yozuv_qolmaydi(self):
        """Ertaga yoki qayta urinishda yana urinib ko'rishi kerak."""
        from apps.bot.eslatma import kunlik_eslatma_yubor
        from apps.bot.models import EslatmaYurishi

        bugun = date(2026, 6, 15)
        self._odam(birth_date=date(1990, 6, 15))
        self._foydalanuvchi()

        with patch('apps.bot.eslatma._yubor', side_effect=RuntimeError('tarmoq yo\'q')):
            with self.assertRaises(RuntimeError):
                kunlik_eslatma_yubor(bugun=bugun)

        self.assertFalse(EslatmaYurishi.objects.filter(sana=bugun).exists(),
                         "yiqilgan yurish yozuv qoldirmasligi kerak")

    def test_bugun_yuborilganmi(self):
        from apps.bot.eslatma import bugun_yuborilganmi
        from apps.bot.models import EslatmaYurishi

        bugun = timezone.localdate()
        self.assertFalse(bugun_yuborilganmi(bugun))
        EslatmaYurishi.objects.create(sana=bugun)
        self.assertTrue(bugun_yuborilganmi(bugun))
        self.assertFalse(bugun_yuborilganmi(bugun + timedelta(days=1)))


@override_settings(TELEGRAM_BOT_TOKEN='sinov-token')
class EslatmaYuborishTests(TestCase):
    """Kimga yuboriladi va matnda nima yoziladi."""

    def setUp(self):
        from apps.persons.models import Person
        from apps.bot.models import TelegramUser
        self.Person = Person
        self.TelegramUser = TelegramUser
        self.bugun = date(2026, 6, 15)

    def _yubor(self):
        """_yubor() ni chaqiradi va Bot.send_message chaqiruvlarini qaytaradi."""
        from asgiref.sync import async_to_sync
        from apps.bot.eslatma import _yubor

        with _soxta_yuborish() as yubor:
            natija = async_to_sync(_yubor)(self.bugun)
        return natija, yubor

    def test_faqat_tasdiqlanganlarga_yuboriladi(self):
        """
        Ilgari filtri `is_active=True` edi — TelegramUser da bunday
        maydon yo'q, ya'ni ishga tushsa darhol FieldError bergan
        bo'lardi. Shu sababli bu test eng kerakli.
        """
        self.Person.objects.create(first_name='Tug', last_name='Kunlik',
                                   gender='male', birth_date=date(1990, 6, 15))
        self.TelegramUser.objects.create(
            telegram_id=1, status=self.TelegramUser.STATUS_APPROVED)
        self.TelegramUser.objects.create(
            telegram_id=2, status=self.TelegramUser.STATUS_PENDING)
        self.TelegramUser.objects.create(
            telegram_id=3, status=self.TelegramUser.STATUS_REJECTED)

        (soni, yuborilgan, xatolar), yubor = self._yubor()

        self.assertEqual(yuborilgan, 1, 'faqat tasdiqlanganga ketishi kerak')
        self.assertEqual(xatolar, 0)
        kimga = [c.kwargs['chat_id'] for c in yubor.call_args_list]
        self.assertEqual(kimga, [1])

    def test_eslatma_yoq_bolsa_xabar_ketmaydi(self):
        self.Person.objects.create(first_name='Boshqa', last_name='Kun',
                                   gender='male', birth_date=date(1990, 1, 1))
        self.TelegramUser.objects.create(
            telegram_id=1, status=self.TelegramUser.STATUS_APPROVED)

        (soni, yuborilgan, xatolar), yubor = self._yubor()

        self.assertEqual(soni, 0)
        self.assertEqual(yuborilgan, 0)
        yubor.assert_not_called()

    def test_vafot_etgan_tirikdek_yozilmaydi(self):
        """
        Eski scheduler Reminder modelini chetlab o'tib, o'z SQL
        so'rovi bilan "N yosh!" deb yozardi. Vafot etgan odam
        haqida bu jumla uni tirikdek ko'rsatadi.
        """
        from apps.persons.models import Person, Reminder
        p = Person.objects.create(
            first_name='Vafot', last_name='Etgan', gender='male',
            birth_date=date(1930, 6, 15), death_date=date(2000, 1, 1),
        )
        Reminder.objects.create(person=p, type='birthday',
                                date=p.birth_date, is_active=True)
        self.TelegramUser.objects.create(
            telegram_id=1, status=self.TelegramUser.STATUS_APPROVED)

        (soni, yuborilgan, _), yubor = self._yubor()

        self.assertEqual(yuborilgan, 1)
        matn = yubor.call_args_list[0].kwargs['text']
        self.assertIn('yosh bo\'lar edi', matn)
        self.assertNotIn('yosh bo\'ladi', matn)

    def test_bitta_odam_bloklagani_qolganini_to_xtatmaydi(self):
        from asgiref.sync import async_to_sync
        from apps.bot.eslatma import _yubor

        self.Person.objects.create(first_name='Tug', last_name='Kunlik',
                                   gender='male', birth_date=date(1990, 6, 15))
        for i in (1, 2, 3):
            self.TelegramUser.objects.create(
                telegram_id=i, status=self.TelegramUser.STATUS_APPROVED)

        async def yarim(chat_id=None, **q):
            if chat_id == 2:
                raise RuntimeError('bot bloklangan')

        with _soxta_yuborish(side_effect=yarim):
            soni, yuborilgan, xatolar = async_to_sync(_yubor)(self.bugun)

        self.assertEqual(yuborilgan, 2)
        self.assertEqual(xatolar, 1)

    def test_token_yoq_bolsa_yiqilmaydi(self):
        self.Person.objects.create(first_name='Tug', last_name='Kunlik',
                                   gender='male', birth_date=date(1990, 6, 15))
        self.TelegramUser.objects.create(
            telegram_id=1, status=self.TelegramUser.STATUS_APPROVED)

        from asgiref.sync import async_to_sync
        from apps.bot.eslatma import _yubor
        with self.settings(TELEGRAM_BOT_TOKEN=''):
            soni, yuborilgan, xatolar = async_to_sync(_yubor)(self.bugun)
        self.assertEqual(yuborilgan, 0)


class SchedulerTests(TestCase):
    """Jadval to'g'ri vaqtda va to'g'ri mintaqada qurilganmi."""

    def test_toshkent_vaqti_bilan_quriladi(self):
        """
        Ilgari `CronTrigger(hour=9)` mintaqasiz yozilgan edi. Render
        UTC da ishlaydi, ya'ni xabar Toshkent vaqti bilan 14:00 da
        ketgan bo'lardi.

        Tizim mintaqasi ataylab UTC ga o'zgartiriladi: mening
        kompyuterim ham Toshkent vaqtida, shuning uchun mintaqasiz
        kod ham lokalda 'to'g'ri' chiqib, test xatoni o'tkazib
        yuborgan edi. Endi test Render sharoitini taqlid qiladi.
        """
        import zoneinfo
        import apps.bot.scheduler as sch

        sch._scheduler = None
        try:
            with patch('apscheduler.schedulers.base.get_localzone',
                       return_value=zoneinfo.ZoneInfo('UTC')):
                s = sch.start_scheduler(qoplash=False)
            ish = s.get_job('kunlik_eslatma')
            self.assertIsNotNone(ish, 'kunlik_eslatma ishi qo\'shilishi kerak')
            self.assertEqual(str(ish.trigger.timezone), 'Asia/Tashkent',
                             'mintaqa aniq ko\'rsatilishi kerak')
            self.assertEqual(str(s.timezone), 'Asia/Tashkent')
            maydon = {f.name: str(f) for f in ish.trigger.fields}
            self.assertEqual(maydon['hour'], '9')
            self.assertEqual(maydon['minute'], '0')
        finally:
            if sch._scheduler:
                sch._scheduler.shutdown(wait=False)
            sch._scheduler = None

    def test_ikki_marta_chaqirilsa_bitta_scheduler(self):
        import apps.bot.scheduler as sch
        sch._scheduler = None
        try:
            a = sch.start_scheduler(qoplash=False)
            b = sch.start_scheduler(qoplash=False)
            self.assertIs(a, b)
        finally:
            if sch._scheduler:
                sch._scheduler.shutdown(wait=False)
            sch._scheduler = None
