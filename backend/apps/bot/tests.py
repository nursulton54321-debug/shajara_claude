"""
Bot testlari.

Bu papkada ilgari bitta ham test yo'q edi — shuning uchun kunlik
eslatmaning prodda umuman ishlamayotgani uzoq vaqt sezilmagan.
Avvalo eng qimmatga tushgan joydan boshlanadi: kunlik eslatma.
"""
import asyncio
import threading
import time
from datetime import date, timedelta
from unittest.mock import AsyncMock, patch

from django.contrib.auth.models import AnonymousUser
from django.test import TestCase, override_settings
from django.utils import timezone


def _soxta_get_me():
    """
    `Application.initialize()` ichida `Bot.initialize()` chaqiriladi,
    u esa `get_me()` bilan Telegram'ga chiqadi. Testda tarmoq yo'q,
    shuning uchun javobni o'zimiz beramiz.
    """
    from telegram import User
    men = User(id=123456, first_name='SinovBot', is_bot=True, username='sinov_bot')

    async def get_me(self, *a, **k):
        self._bot_user = men
        return men

    return patch('telegram.Bot.get_me', get_me)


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
        yurish = EslatmaYurishi.objects.create(sana=bugun)
        self.assertFalse(bugun_yuborilganmi(bugun), 'yarmida qolgan yurish yuborilgan emas')
        yurish.tugagan = True
        yurish.save()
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
        # Jumla shart maylda: "to'lar edi", "to'ldi" emas
        self.assertIn("to'lar edi", matn)
        self.assertNotIn("to'ldi", matn)
        self.assertNotIn('tabriklaymiz', matn,
                         'vafot etgan odamni tabriklab bo\'lmaydi')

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
            self.assertEqual(maydon['hour'], '8')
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


@override_settings(TELEGRAM_BOT_TOKEN='sinov-token')
class WebhookBloklamaydiTests(TestCase):
    """
    Webhook yagona gunicorn worker'ini bloklamasligi kerak.

    Ilgari u `future.result(timeout=30)` bilan natijani kutardi.
    gunicorn.conf.py da `workers = 1`, ya'ni bot bitta xabarni
    ishlagancha butun sayt javob bermasdi.
    """

    # Patchlar setUp/tearDown da: fon ishlovi webhook qaytgandan KEYIN
    # ishlaydi, shuning uchun `with` bloki ichida qoldirish yaramaydi —
    # patch o'chib, haqiqiy Update.de_json chaqirilib ketadi.
    def setUp(self):
        import apps.bot.views as v
        self.v = v
        v._navbat = 0
        self._ishlov = None          # har test o'zini qo'yadi

        sinov = self

        class SoxtaBot:
            id = 1

        class SoxtaApp:
            bot = SoxtaBot()

            @staticmethod
            async def process_update(update):
                await sinov._ishlov(update)

        self._p1 = patch.object(v, '_ensure_app', return_value=SoxtaApp())
        self._p2 = patch('telegram.Update.de_json', return_value=object())
        self._p1.start()
        self._p2.start()

    def tearDown(self):
        self._p1.stop()
        self._p2.stop()

    def _yubor(self, ishlov, data=None):
        """Webhook'ni chaqiradi va ketgan vaqtni qaytaradi."""
        import json as _json
        from django.test import RequestFactory

        self._ishlov = ishlov
        data = data or {'update_id': 1, 'message': {'text': 'salom'}}
        from django.conf import settings as _s
        so_rov = RequestFactory().post(
            '/bot/webhook/', data=_json.dumps(data), content_type='application/json',
            # Telegram har so'rovda sirli kalitni shu sarlavhada qaytaradi
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN=getattr(
                _s, 'TELEGRAM_WEBHOOK_SECRET', ''))

        boshi = time.monotonic()
        javob = self.v.telegram_webhook(so_rov)
        ketgan = time.monotonic() - boshi
        return javob, ketgan

    def test_sekin_ishlov_webhookni_ushlab_turmaydi(self):
        tugadi = threading.Event()

        async def sekin(update):
            await asyncio.sleep(2)
            tugadi.set()

        javob, ketgan = self._yubor(sekin)

        self.assertEqual(javob.status_code, 200)
        self.assertLess(ketgan, 0.5,
                        f"webhook {ketgan:.2f}s ushlab turdi — bloklamasligi kerak")
        # Ishlov haqiqatan fonda davom etayotganini tasdiqlaymiz
        self.assertTrue(tugadi.wait(timeout=10), 'ishlov fonda tugashi kerak')

    def test_ishlovdagi_xato_webhookni_yiqitmaydi(self):
        """
        Xato logga tushadi, lekin Telegram'ga 200 ketadi: aks holda
        u xabarni qaytadan yuboradi va ishlov takrorlanadi.
        """
        bo_ldi = threading.Event()

        async def yiqiladi(update):
            bo_ldi.set()
            raise RuntimeError('ishlovda xato')

        javob, _ = self._yubor(yiqiladi)
        self.assertEqual(javob.status_code, 200)
        self.assertTrue(bo_ldi.wait(timeout=10))

    def test_navbat_tolsa_429(self):
        """Cheksiz o'sib ketmasligi uchun chegara bor."""
        self.v._navbat = self.v.NAVBAT_CHEGARASI

        async def hech_narsa(update):
            pass

        javob, _ = self._yubor(hech_narsa)
        self.assertEqual(javob.status_code, 429)

    def test_navbat_hisoblagichi_tiklanadi(self):
        tugadi = threading.Event()

        async def tez(update):
            tugadi.set()

        self.assertEqual(self.v._navbat, 0)
        self._yubor(tez)
        self.assertTrue(tugadi.wait(timeout=10))
        # done_callback hisoblagichni qaytarishi kerak
        for _ in range(50):
            if self.v._navbat == 0:
                break
            time.sleep(0.05)
        self.assertEqual(self.v._navbat, 0, 'hisoblagich qaytarilmasa webhook to\'siladi')

    def test_xabarlar_kelgan_tartibda_ishlanadi(self):
        """
        Suhbat holati tartibga bog'liq ("ismni kiriting" -> javob).
        Ilgari tartib worker'ni bloklash hisobiga saqlanardi.
        """
        tartib = []
        hammasi = threading.Event()

        async def ishlov(update):
            n = len(tartib) + 1
            # Birinchisi ataylab sekin: lock bo'lmasa ikkinchisi oldinga o'tadi
            await asyncio.sleep(0.3 if n == 1 else 0)
            tartib.append(n)
            if len(tartib) == 3:
                hammasi.set()

        for i in (1, 2, 3):
            javob, _ = self._yubor(ishlov, {'update_id': i, 'message': {'text': str(i)}})
            self.assertEqual(javob.status_code, 200)

        self.assertTrue(hammasi.wait(timeout=15), 'uchtasi ham ishlanishi kerak')
        self.assertEqual(tartib, [1, 2, 3], 'tartib saqlanishi kerak')


class EnsureAppSovishTests(TestCase):
    """
    Init yiqilsa darhol qayta urinmaslik.

    Noto'g'ri token yoki Telegram javob bermayotgan holatda har
    webhook 15 sekund kutib, yagona worker'ni band qilib turardi.
    """

    def test_yiqilgandan_keyin_darhol_urinmaydi(self):
        import apps.bot.views as v
        eski_app, eski_vaqt = v._bot_app, v._init_xato_vaqti
        try:
            v._bot_app = None
            v._init_xato_vaqti = time.monotonic()      # hozir yiqilgan deb
            urinish = {'soni': 0}

            def soxta_loop():
                urinish['soni'] += 1
                raise AssertionError('loop ochilmasligi kerak')

            with patch.object(v, '_get_bot_loop', side_effect=soxta_loop):
                self.assertIsNone(v._ensure_app())
            self.assertEqual(urinish['soni'], 0, 'sovish muddatida urinmasligi kerak')
        finally:
            v._bot_app, v._init_xato_vaqti = eski_app, eski_vaqt

    def test_sovish_tugagach_qayta_urinadi(self):
        import apps.bot.views as v
        eski_app, eski_vaqt = v._bot_app, v._init_xato_vaqti
        try:
            v._bot_app = None
            v._init_xato_vaqti = time.monotonic() - v.INIT_KUTISH - 1
            with patch.object(v, '_get_bot_loop', side_effect=RuntimeError('urinildi')):
                with self.assertRaises(RuntimeError):
                    v._ensure_app()
        finally:
            v._bot_app, v._init_xato_vaqti = eski_app, eski_vaqt


class HolatSaqlanishiTests(TestCase):
    """
    Bot holati bazada saqlanadimi.

    Ilgari `context.user_data` va `bot_data` faqat RAM da edi. Render
    bepul tarifida server uxlab qoladi; uyg'onganda odam to'ldirgan
    o'n qadam yo'qolib, javoblari menyuga tushib ketardi.
    """

    def _holat(self):
        from apps.bot.holat import BazaHolati
        return BazaHolati()

    def test_user_data_saqlanadi_va_oqiladi(self):
        from asgiref.sync import async_to_sync
        h = self._holat()
        async_to_sync(h.update_user_data)(555, {'np': {'ism': 'Ali'}, 'qadam': 7})

        # "Server qayta ishga tushdi" — yangi obyekt, eski RAM yo'q
        yangi = self._holat()
        hammasi = async_to_sync(yangi.get_user_data)()
        self.assertEqual(hammasi[555]['np']['ism'], 'Ali')
        self.assertEqual(hammasi[555]['qadam'], 7)
        self.assertIsInstance(list(hammasi.keys())[0], int, 'kalit int bo\'lishi kerak')

    def test_bot_data_saqlanadi(self):
        from asgiref.sync import async_to_sync
        h = self._holat()
        async_to_sync(h.update_bot_data)({'drafts': {'42': {'step_n': 9}}})
        o_qilgan = async_to_sync(self._holat().get_bot_data)()
        self.assertEqual(o_qilgan['drafts']['42']['step_n'], 9)

    def test_suhbat_holati_tuple_kalit_bilan_qaytadi(self):
        """PTB kalitni aynan tuple deb izlaydi — ro'yxat bo'lsa topmaydi."""
        from asgiref.sync import async_to_sync
        h = self._holat()
        async_to_sync(h.update_conversation)('add_person', (111, 222), 5)

        qaytgan = async_to_sync(self._holat().get_conversations)('add_person')
        self.assertEqual(qaytgan, {(111, 222): 5})
        self.assertIsInstance(list(qaytgan.keys())[0], tuple)

    def test_suhbat_tugasa_kalit_ochadi(self):
        from asgiref.sync import async_to_sync
        h = self._holat()
        async_to_sync(h.update_conversation)('add_person', (1, 2), 3)
        async_to_sync(h.update_conversation)('add_person', (1, 2), None)
        self.assertEqual(async_to_sync(self._holat().get_conversations)('add_person'), {})

    def test_kesh_va_zip_saqlanmaydi(self):
        """
        persons_cache — eskirgan ma'lumotni ko'rsatib qo'yadi.
        backup_raw — ZIP baytlari, JSON ga sig'maydi va o'nlab
        megabayt bo'lishi mumkin.
        """
        from asgiref.sync import async_to_sync
        h = self._holat()
        async_to_sync(h.update_user_data)(7, {
            'np': {'ism': 'Vali'},
            'persons_cache': [{'id': 1}] * 100,
            'backup_raw': b'PK\x03\x04',
        })
        d = async_to_sync(self._holat().get_user_data)()[7]
        self.assertIn('np', d)
        self.assertNotIn('persons_cache', d)
        self.assertNotIn('backup_raw', d)

    def test_json_ga_sigmagan_qiymat_qolganini_yoqotmaydi(self):
        from asgiref.sync import async_to_sync

        class Nojins:
            pass

        h = self._holat()
        async_to_sync(h.update_user_data)(8, {'np': {'ism': 'Hasan'}, 'xato': Nojins()})
        d = async_to_sync(self._holat().get_user_data)()[8]
        self.assertEqual(d['np']['ism'], 'Hasan', 'bir kalit tufayli hammasi yo\'qolmasligi kerak')
        self.assertNotIn('xato', d)

    def test_foydalanuvchi_ochirilsa_holati_ham_ochadi(self):
        from asgiref.sync import async_to_sync
        h = self._holat()
        async_to_sync(h.update_user_data)(9, {'np': {}})
        async_to_sync(h.drop_user_data)(9)
        self.assertNotIn(9, async_to_sync(self._holat().get_user_data)())


@override_settings(TELEGRAM_BOT_TOKEN='123456:SINOV')
class SuhbatQaytaIshgaTushishTests(TestCase):
    """
    Eng muhim test: server qayta ishga tushganda odam qoldirgan
    qadamidan davom etadimi.

    Shuning uchun bu yerda soxta Application emas, haqiqiy
    telegram.ext.Application quriladi: holat zanjiri (handler ->
    Application -> persistence -> baza) butunligicha sinaladi.
    """

    def _app(self):
        """Suhbat handleri ulangan haqiqiy Application."""
        from telegram.ext import (
            Application, ConversationHandler, MessageHandler, filters,
        )
        from apps.bot.holat import BazaHolati

        ISM, SANA = 1, 2

        async def boshla(update, context):
            context.user_data['np'] = {}
            return ISM

        async def ism_keldi(update, context):
            context.user_data['np']['ism'] = update.message.text
            return SANA

        async def sana_keldi(update, context):
            context.user_data['np']['sana'] = update.message.text
            return ConversationHandler.END

        suhbat = ConversationHandler(
            entry_points=[MessageHandler(filters.Regex(r'^boshla$'), boshla)],
            states={
                ISM:  [MessageHandler(filters.TEXT, ism_keldi)],
                SANA: [MessageHandler(filters.TEXT, sana_keldi)],
            },
            fallbacks=[],
            name='sinov_suhbat',
            persistent=True,
        )
        app = (Application.builder()
               .token('123456:SINOV')
               .updater(None)
               .job_queue(None)
               .persistence(BazaHolati())
               .build())
        app.add_handler(suhbat)
        return app, ISM, SANA

    def _xabar(self, app, matn, chat_id=10, user_id=20, n=1):
        from datetime import datetime, timezone as tz
        from telegram import Chat, Message, Update, User
        xabar = Message(
            message_id=n,
            date=datetime.now(tz.utc),
            chat=Chat(id=chat_id, type=Chat.PRIVATE),
            from_user=User(id=user_id, first_name='Sinov', is_bot=False),
            text=matn,
        )
        xabar.set_bot(app.bot)
        u = Update(update_id=n, message=xabar)
        u.set_bot(app.bot)
        return u

    def test_qoldirgan_qadamdan_davom_etadi(self):
        from asgiref.sync import async_to_sync
        from apps.bot.models import BotHolat

        # ── Birinchi "jarayon": suhbat boshlanib, ism kiritiladi ──
        async def birinchi():
            app, ISM, SANA = self._app()
            with _soxta_get_me():
                await app.initialize()
            await app.process_update(self._xabar(app, 'boshla', n=1))
            await app.process_update(self._xabar(app, 'Alisher', n=2))
            await app.update_persistence()
            return app

        app1 = async_to_sync(birinchi)()

        # Holat haqiqatan bazaga tushganini tekshiramiz
        self.assertTrue(BotHolat.objects.filter(tur='suhbat', kalit='sinov_suhbat').exists(),
                        'suhbat holati bazaga yozilishi kerak')
        self.assertTrue(BotHolat.objects.filter(tur='user', kalit='20').exists(),
                        'user_data bazaga yozilishi kerak')

        # ── Server o'ldi: app butunlay tashlanadi, RAM yo'q ──
        del app1

        # ── Ikkinchi "jarayon": noldan quriladi ──
        async def ikkinchi():
            app, ISM, SANA = self._app()
            with _soxta_get_me():
                await app.initialize()
            # Odam shu paytda sanani yuboradi — suhbat davom etishi kerak
            await app.process_update(self._xabar(app, '1990-01-01', n=3))
            await app.update_persistence()
            return dict(app.user_data[20])

        natija = async_to_sync(ikkinchi)()

        self.assertEqual(natija['np'].get('ism'), 'Alisher',
                         'kiritilgan ism qayta ishga tushgandan keyin ham qolishi kerak')
        self.assertEqual(natija['np'].get('sana'), '1990-01-01',
                         'suhbat SANA qadamidan davom etishi kerak — '
                         'holat yo\'qolsa bu xabar menyuga tushib ketardi')


@override_settings(TELEGRAM_BOT_TOKEN='123456:SINOV')
class HaqiqiyAppUlanishiTests(TestCase):
    """
    Prod da ishlatiladigan app haqiqatan quriladimi.

    PTB `persistent=True` bo'lgan suhbatni persistence'siz app'da
    ko'rsa xato beradi. Bu test shu nomuvofiqlikni tutadi — aks holda
    xato faqat birinchi haqiqiy xabarda ma'lum bo'lardi.
    """

    def test_webhook_app_persistence_bilan_quriladi(self):
        from asgiref.sync import async_to_sync
        from telegram.ext import Application
        import apps.bot.views as v
        from apps.bot.holat import BazaHolati

        async def qur():
            app = (Application.builder()
                   .token('123456:SINOV')
                   .updater(None)
                   .job_queue(None)
                   .persistence(BazaHolati())
                   .build())
            v._register_handlers(app)
            with _soxta_get_me():
                await app.initialize()
            return app

        app = async_to_sync(qur)()
        self.assertIsNotNone(app.persistence, 'persistence ulanishi kerak')

        # add_person suhbati doimiy bo'lishi kerak
        from telegram.ext import ConversationHandler
        suhbatlar = [h for guruh in app.handlers.values() for h in guruh
                     if isinstance(h, ConversationHandler)]
        doimiylar = [h.name for h in suhbatlar if h.persistent]
        self.assertIn('add_person', doimiylar,
                      "add_person suhbati persistent=True bo'lishi kerak")


class KunlikMatnTests(TestCase):
    """
    Kunlik xabar matni.

    To'rt holat bir-biriga aralashmasligi kerak: tirikka tabrik,
    vafot etganning tug'ilgan kuniga xotira, vafot etgan kuniga
    xotira, alohida belgilangan xotira kuniga esa o'z bo'limi.
    Vafot etgan odam haqida "35 yoshga to'ldi" deyish uni tirikdek
    ko'rsatadi.
    """

    def _it(self, **q):
        asos = {
            'days_until': 0, 'type': 'birthday', 'icon': '🎂',
            'person_id': 1, 'person_name': 'Sinovov Ali', 'gender': 'male',
            'label': "Tug'ilgan kun", 'note': '', 'vafot_etgan': False,
            'asl_sana': date(1991, 12, 13),
        }
        asos.update(q)
        return asos

    def test_tirikka_tabrik_va_yosh(self):
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it()], date(2026, 12, 13))
        self.assertIn('35 yoshga', m)
        self.assertIn("to'ldi", m)
        self.assertIn('tabriklaymiz', m)
        self.assertNotIn("to'lar edi", m)

    def test_vafot_etganning_tugilgan_kuni_shart_maylda(self):
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it(
            vafot_etgan=True, asl_sana=date(1932, 12, 13),
            person_name='Nurimov Bobojon')], date(2026, 12, 13))
        self.assertIn("94 yoshga", m)
        self.assertIn("to'lar edi", m)
        self.assertNotIn("to'ldi!", m)
        self.assertNotIn('tabriklaymiz', m,
                         'vafot etgan odamni tabriklab bo\'lmaydi')

    def test_vafot_etgan_kuni_yillar_bilan(self):
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it(
            type='death', vafot_etgan=True, asl_sana=date(2014, 12, 13),
            gender='female', person_name='Nurimova Xolida')], date(2026, 12, 13))
        self.assertIn('Vafotiga', m)
        self.assertIn('12 yil', m)
        self.assertNotIn('tabriklaymiz', m)

    def test_faqat_tugilgan_vafot_va_xotira_kuni_qoladi(self):
        """
        To'y, maktab, ish, sayohat — menyudagi ro'yxatda ko'rinadi,
        lekin har kuni ertalab hammaga yuborilmaydi.
        """
        from apps.bot.kunlik_matn import kunlik_matn, ajrat
        boshqalar = [
            self._it(type=t, person_name=f'Odam {t}')
            for t in ('wedding', 'school_start', 'work_start', 'travel',
                      'hajj', 'award', 'other')
        ]
        self.assertIsNone(kunlik_matn(boshqalar, date(2026, 12, 13)),
                          'bu turlar kunlik xabarga tushmasligi kerak')
        aralash = boshqalar + [self._it()]
        self.assertEqual(sum(len(g) for g in ajrat(aralash)), 1)

    def test_bugun_bolmagan_eslatma_tushmaydi(self):
        from apps.bot.kunlik_matn import kunlik_matn
        self.assertIsNone(kunlik_matn([self._it(days_until=3)], date(2026, 12, 13)))

    def test_hech_narsa_yoq_bolsa_xabar_yoq(self):
        """Har kuni "bugun hech kim yo'q" degan xabar bezdiradi."""
        from apps.bot.kunlik_matn import kunlik_matn
        self.assertIsNone(kunlik_matn([], date(2026, 12, 13)))

    def test_sana_va_hafta_kuni_togri(self):
        from apps.bot.kunlik_matn import sana_matni
        self.assertEqual(sana_matni(date(2026, 12, 13)), '13-dekabr, yakshanba')
        self.assertEqual(sana_matni(date(2026, 1, 1)), '1-yanvar, payshanba')
        self.assertEqual(sana_matni(date(2026, 6, 15)), '15-iyun, dushanba')

    def test_jins_belgisi(self):
        from apps.bot.kunlik_matn import kunlik_matn
        self.assertIn('👩', kunlik_matn([self._it(gender='female')], date(2026, 12, 13)))
        self.assertIn('👨', kunlik_matn([self._it(gender='male')], date(2026, 12, 13)))

    def test_asl_sana_yoq_bolsa_yiqilmaydi(self):
        """Eski eslatmada maydon bo'lmasligi mumkin."""
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it(asl_sana=None)], date(2026, 12, 13))
        self.assertIn('Sinovov Ali', m)
        self.assertNotIn('None', m)

    def test_html_teglari_yopiq(self):
        """Telegram yopilmagan tegdan butun xabarni rad etadi."""
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([
            self._it(),
            self._it(vafot_etgan=True, asl_sana=date(1932, 12, 13)),
            self._it(type='death', vafot_etgan=True, asl_sana=date(2014, 12, 13)),
            self._it(type='memorial', vafot_etgan=True, note='Yil oshi'),
        ], date(2026, 12, 13))
        self.assertEqual(m.count('<b>'), m.count('</b>'))
        self.assertEqual(m.count('<i>'), m.count('</i>'))

    def test_tortta_guruh_birga_chiqadi(self):
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([
            self._it(person_name='Tirik Odam'),
            self._it(person_name='Vafot Etgan', vafot_etgan=True,
                     asl_sana=date(1932, 12, 13)),
            self._it(person_name='Vafot Kuni', type='death', vafot_etgan=True,
                     asl_sana=date(2014, 12, 13)),
            self._it(person_name='Xotira Kuni', type='memorial',
                     vafot_etgan=True, asl_sana=date(2014, 12, 13)),
        ], date(2026, 12, 13))
        self.assertIn("BUGUN TUG'ILGAN KUN", m)
        self.assertIn("XOTIRA — tug'ilgan kuni", m)
        self.assertIn('XOTIRA — vafot etgan kuni', m)
        self.assertIn('XOTIRA KUNI', m)
        for ism in ('Tirik Odam', 'Vafot Etgan', 'Vafot Kuni', 'Xotira Kuni'):
            self.assertIn(ism, m)

    def test_xotira_kuni_oz_bolimida(self):
        """
        "Xotira kuni" — oilada belgilangan sana, vafot sanasi emas.
        Shuning uchun na tabrik, na "vafotiga N yil" bo'lishi kerak.
        """
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it(
            type='memorial', vafot_etgan=True, person_name='Nurimov Bobojon',
            note='Yil oshi', asl_sana=date(2014, 12, 13))], date(2026, 12, 13))
        self.assertIn('XOTIRA KUNI', m)
        self.assertIn('Nurimov Bobojon', m)
        self.assertIn('Yil oshi', m)
        self.assertIn('Xotirasi qalbimizda', m)
        self.assertNotIn('tabriklaymiz', m)
        self.assertNotIn('Vafotiga', m)
        self.assertNotIn("yoshga", m)

    def test_xotira_kuni_izohsiz_ham_ishlaydi(self):
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it(type='memorial', vafot_etgan=True,
                                  note='')], date(2026, 12, 13))
        self.assertIn('XOTIRA KUNI', m)
        self.assertNotIn('<i></i>', m)
        self.assertNotIn('None', m)

    def test_xotira_kuni_tirik_odamda_ham_xotira_bolimida(self):
        """Tur o'zi xotirani bildiradi — tirik/vafot belgisiga qarab bo'linmaydi."""
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([self._it(type='memorial', vafot_etgan=False)],
                        date(2026, 12, 13))
        self.assertIn('XOTIRA KUNI', m)
        self.assertNotIn("BUGUN TUG'ILGAN KUN", m)
        self.assertNotIn('tabriklaymiz', m)

    def test_html_belgilari_qochiriladi(self):
        """Ism yoki izohdagi `<` butun xabarni Telegramga rad ettiradi."""
        from apps.bot.kunlik_matn import kunlik_matn
        m = kunlik_matn([
            self._it(person_name='Ali <b>Vali</b> & Co'),
            self._it(type='memorial', vafot_etgan=True,
                     person_name='Hasan', note='5 < 7 & tinch'),
        ], date(2026, 12, 13))
        self.assertNotIn('<b>Vali</b>', m)
        self.assertIn('&lt;b&gt;Vali&lt;/b&gt;', m)
        self.assertIn('&amp; Co', m)
        self.assertIn('5 &lt; 7 &amp; tinch', m)
        self.assertEqual(m.count('<b>'), m.count('</b>'))


class EslatmaVaqtiTests(TestCase):
    """Xabar soat 08:00 da ketishi kerak."""

    def test_soat_sakkiz(self):
        from apps.bot.eslatma import SOAT, DAQIQA
        self.assertEqual((SOAT, DAQIQA), (8, 0))

    def test_jadval_sakkizga_qoyilgan(self):
        import zoneinfo
        import apps.bot.scheduler as sch
        sch._scheduler = None
        try:
            with patch('apscheduler.schedulers.base.get_localzone',
                       return_value=zoneinfo.ZoneInfo('UTC')):
                s = sch.start_scheduler(qoplash=False)
            ish = s.get_job('kunlik_eslatma')
            maydon = {f.name: str(f) for f in ish.trigger.fields}
            self.assertEqual(maydon['hour'], '8')
            self.assertEqual(maydon['minute'], '0')
            self.assertEqual(str(ish.trigger.timezone), 'Asia/Tashkent')
        finally:
            if sch._scheduler:
                sch._scheduler.shutdown(wait=False)
            sch._scheduler = None


class JadvalNazoratiTests(TestCase):
    """Jadval to'xtab qolsa ham monitoring so'rovi eslatmani yetkazsin."""

    def setUp(self):
        import apps.bot.scheduler as sch
        self.sch = sch
        sch._scheduler = None
        self.s = sch.start_scheduler(qoplash=False)
        self._tozala()
        # Health so'rovi PostgreSQL'da haqiqiy fon zahirasini boshlaydi: uning
        # yozuvi test tranzaksiyasidan tashqarida qolib, boshqa testni yiqitadi
        zahira = patch('apps.persons.backup.maybe_auto_backup')
        zahira.start()
        self.addCleanup(zahira.stop)
        self.addCleanup(self._tugat)

    def _tozala(self):
        self.sch._nazorat.update(sana=None, urinish=None)

    def _tugat(self):
        if self.s.running:
            self.s.shutdown(wait=False)
        self.sch._scheduler = None
        self._tozala()

    def _soat(self, soat, kun=16):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        return patch('django.utils.timezone.localtime', return_value=datetime(
            2026, 6, kun, soat, 0, tzinfo=ZoneInfo('Asia/Tashkent')))

    def test_sakkizdan_keyin_bir_marta_tekshiriladi(self):
        with patch.object(self.sch, '_otgan_kunni_qoplash') as q:
            with self._soat(7):
                self.sch.nazorat()
            q.assert_not_called()
            with self._soat(9):
                self.sch.nazorat()
                self.sch.nazorat()
            q.assert_called_once()

    def test_yiqilsa_keyinroq_qayta_urinadi(self):
        with patch.object(self.sch, '_otgan_kunni_qoplash') as q, self._soat(9):
            self.sch.nazorat()
            self.sch._nazorat['urinish'] -= self.sch.QAYTA_URINISH + 1
            self.sch.nazorat()
        self.assertEqual(q.call_count, 2)

    def test_yuborilgan_kunda_bazaga_borilmaydi_ertasiga_boriladi(self):
        with patch.object(self.sch, '_otgan_kunni_qoplash') as q:
            self.sch._nazorat['sana'] = date(2026, 6, 16)
            with self._soat(9):
                self.sch.nazorat()
            q.assert_not_called()
            with self._soat(9, kun=17):
                self.sch.nazorat()
            q.assert_called_once()

    def test_qoplash_yuboradi_va_yuborilganini_eslab_qoladi(self):
        class Darhol:
            def __init__(self, target, **k): self.start = target
        with patch.object(self.sch.threading, 'Thread', Darhol), self._soat(9), \
             patch.object(self.sch, '_ishla') as ishla, \
             patch.object(self.sch, 'bugun_yuborilganmi', side_effect=[False, True]):
            self.sch._otgan_kunni_qoplash()
            ishla.assert_called_once()
            self.sch._otgan_kunni_qoplash()
            ishla.assert_called_once()
        self.assertEqual(self.sch._nazorat['sana'], date(2026, 6, 16))

    def test_qotgan_jadval_yangisiga_almashadi(self):
        from datetime import timedelta
        from types import SimpleNamespace
        from django.utils import timezone
        eski = SimpleNamespace(next_run_time=timezone.now() - timedelta(days=1))
        with patch.object(self.s, 'get_job', return_value=eski), \
             patch.object(self.sch, '_otgan_kunni_qoplash'):
            javob = self.client.get('/api/health/').json()
            self.assertEqual(javob['eslatma']['jadval'], 'qayta tiklandi')
            self.assertIsNot(self.sch._scheduler, self.s)
            self.addCleanup(self.sch._scheduler.shutdown, wait=False)
            # Yangisi sog'lom: keyingi so'rovda yana almashtirilmaydi
            yangi = self.sch._scheduler
            javob = self.client.get('/api/health/').json()
            self.assertEqual(javob['eslatma']['jadval'], 'ishlayapti')
            self.assertIs(self.sch._scheduler, yangi)

    def test_soglom_jadval(self):
        with patch.object(self.sch, '_otgan_kunni_qoplash'):
            javob = self.client.get('/api/health/').json()
        self.assertEqual(javob['eslatma']['jadval'], 'ishlayapti')
        self.assertTrue(javob['eslatma']['keyingi'])


class WebhookSirliKalitTests(TestCase):
    """
    Webhook faqat Telegramdan kelgan so'rovni qabul qilsin.

    Ilgari tekshiruv umuman yo'q edi: manzilni bilgan odam bot nomidan
    soxta buyruq yuborib, ma'lumot so'rashi mumkin edi.
    """

    def _so_rov(self, sarlavha=None):
        import json as _json
        from django.test import RequestFactory
        qo_shimcha = {}
        if sarlavha is not None:
            qo_shimcha['HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN'] = sarlavha
        return RequestFactory().post(
            '/api/bot/webhook/',
            data=_json.dumps({'update_id': 1, 'message': {'text': 'salom'}}),
            content_type='application/json', **qo_shimcha)

    @override_settings(TELEGRAM_BOT_TOKEN='sinov-token',
                       TELEGRAM_WEBHOOK_SECRET='sinov-siri')
    def test_kalitsiz_sorov_rad_etiladi(self):
        import apps.bot.views as v
        self.assertEqual(v.telegram_webhook(self._so_rov()).status_code, 403)

    @override_settings(TELEGRAM_BOT_TOKEN='sinov-token',
                       TELEGRAM_WEBHOOK_SECRET='sinov-siri')
    def test_notogri_kalit_rad_etiladi(self):
        import apps.bot.views as v
        self.assertEqual(
            v.telegram_webhook(self._so_rov('boshqa-kalit')).status_code, 403)

    @override_settings(TELEGRAM_BOT_TOKEN='sinov-token',
                       TELEGRAM_WEBHOOK_SECRET='sinov-siri')
    def test_togri_kalit_otadi(self):
        """To'g'ri kalit bilan so'rov 403 bermaydi (keyingi bosqichga o'tadi)."""
        import apps.bot.views as v
        with patch.object(v, '_ensure_app', return_value=None):
            javob = v.telegram_webhook(self._so_rov('sinov-siri'))
        self.assertNotEqual(javob.status_code, 403)

    @override_settings(TELEGRAM_BOT_TOKEN='sinov-token', CRON_SECRET='cron-siri')
    def test_webhook_boshqaruvi_yopiq(self):
        """set-webhook va webhook-info begonaga ochiq qolmasin."""
        from django.test import RequestFactory
        import apps.bot.views as v
        so_rov = RequestFactory().get('/api/bot/set-webhook/')
        so_rov.user = AnonymousUser()
        self.assertEqual(v.set_webhook(so_rov).status_code, 403)
        self.assertEqual(v.webhook_info(so_rov).status_code, 403)


class BotTahrirHuquqiTests(TestCase):
    """Tahrirlash tugmalari ishlaydi va faqat huquqi borga ishlaydi."""

    def setUp(self):
        from apps.bot.models import TelegramUser
        from apps.persons.models import Person
        from apps.users.models import User
        self.odam = {}
        for tg, nom, rol in ((1, 'bosh', 'admin'), (2, 'egasi', 'user'), (3, 'begona', 'user')):
            u = User.objects.create_user(nom, password='x', role=rol)
            TelegramUser.objects.create(telegram_id=tg, full_name=nom, status='approved', user=u)
            self.odam[nom] = u
        self.p = Person.objects.create(first_name='Ali', last_name='T', gender='male',
                                       photo_url='https://x.uz/a.jpg', created_by=self.odam['egasi'])
        self.ona = Person.objects.create(first_name='Ona', last_name='T', gender='female')

    def _bos(self, handler, data, tg):
        from types import SimpleNamespace
        from unittest.mock import MagicMock
        from asgiref.sync import async_to_sync
        q = MagicMock()
        q.data, q.from_user.id = data, tg
        q.answer = AsyncMock()
        with patch('apps.bot.handlers.menu._smart_edit', new_callable=AsyncMock) as edit:
            async_to_sync(handler)(SimpleNamespace(callback_query=q), SimpleNamespace(user_data={}))
        self.p.refresh_from_db()
        return q, edit

    def test_tugma_prod_appga_ulangan(self):
        from unittest.mock import MagicMock
        from telegram.ext import CallbackQueryHandler
        import apps.bot.views as v
        app = MagicMock()
        v._register_handlers(app)
        hs = [c.args[0] for c in app.add_handler.call_args_list]
        self.assertTrue(any(isinstance(h, CallbackQueryHandler) and h.pattern.match('edit_val_5_gender_male')
                            and h.callback.__name__ == 'edit_val_callback' for h in hs))

    def test_begona_hech_narsani_ozgartirmaydi(self):
        from apps.bot.handlers import menu as m
        n = self.p.id
        q, _ = self._bos(m.edit_val_callback, f'edit_val_{n}_deceased_yes', 3)
        self.assertTrue(q.answer.call_args.kwargs.get('show_alert'))
        self._bos(m.edit_photo_delete_callback, f'edit_photo_del_{n}', 3)
        self.assertFalse(self.p.deceased)
        self.assertTrue(self.p.photo_url)
        for h, d in ((m.edit_select_callback, f'edit_select_{n}'),
                     (m.edit_field_callback, f'edit_field_{n}_phone'),
                     (m.delete_person_callback, f'delete_{n}')):
            _, edit = self._bos(h, d, 3)
            self.assertEqual(edit.call_args.args[1], m.HUQUQ_YOQ, d)

    def test_matnli_tahrirda_ham_huquq_tekshiriladi(self):
        from types import SimpleNamespace
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.menu import edit_field_text_handler
        for tg, kutilgan in ((3, 'Ali'), (2, 'Vali')):
            msg = SimpleNamespace(text='Vali', reply_text=AsyncMock())
            ctx = SimpleNamespace(user_data={'awaiting_edit_text': True, 'editing': {
                'person_id': self.p.id, 'field': 'first_name', 'label': 'Ism'}})
            upd = SimpleNamespace(message=msg, effective_user=SimpleNamespace(id=tg))
            async_to_sync(edit_field_text_handler)(upd, ctx)
            self.p.refresh_from_db()
            self.assertEqual(self.p.first_name, kutilgan)

    def test_egasi_va_admin_ozgartiradi(self):
        from apps.bot.handlers import menu as m
        n = self.p.id
        self._bos(m.edit_val_callback, f'edit_val_{n}_deceased_yes', 2)
        self.assertTrue(self.p.deceased)
        self._bos(m.edit_val_callback, f'edit_val_{n}_mother_{self.ona.id}', 1)
        self.assertEqual(self.p.mother_id, self.ona.id)
        self._bos(m.edit_photo_delete_callback, f'edit_photo_del_{n}', 2)
        self.assertEqual(self.p.photo_url, '')

    def test_juft_almashganda_boshqa_nikoh_va_sana_saqlanadi(self):
        from apps.bot.handlers import menu as m
        from apps.persons.models import Family, Person
        a, b, c = (Person.objects.create(first_name=x, last_name='T', gender='female') for x in 'ABC')
        Family.objects.create(husband=self.p, wife=a, wedding_date=date(2000, 1, 1))
        Family.objects.create(husband=self.p, wife=b, wedding_date=date(2010, 1, 1))
        juftlar = lambda: set(Family.objects.values_list('wife_id', 'wedding_date__year'))
        self._bos(m.edit_val_callback, f'edit_val_{self.p.id}_spouse_{a.id}', 1)
        self.assertEqual(juftlar(), {(a.id, 2000), (b.id, 2010)})
        self._bos(m.edit_val_callback, f'edit_val_{self.p.id}_spouse_{c.id}', 1)
        self.assertEqual(juftlar(), {(c.id, None), (b.id, 2010)})

    def test_matnli_sana_tahriri_veb_qoidalariga_boysunadi(self):
        from types import SimpleNamespace
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.menu import edit_field_text_handler
        from apps.persons.models import AuditLog, Reminder

        def yoz(maydon, matn):
            msg = SimpleNamespace(text=matn, reply_text=AsyncMock())
            ctx = SimpleNamespace(user_data={'awaiting_edit_text': True, 'editing': {
                'person_id': self.p.id, 'field': maydon, 'label': 'Sana'}})
            async_to_sync(edit_field_text_handler)(
                SimpleNamespace(message=msg, effective_user=SimpleNamespace(id=1)), ctx)
            self.p.refresh_from_db()

        yoz('birth_date', '01.01.2999')
        self.assertIsNone(self.p.birth_date)
        yoz('birth_date', '15.03.1975')
        self.assertEqual(self.p.birth_date, date(1975, 3, 15))
        yoz('death_date', '01.01.1970')
        self.assertIsNone(self.p.death_date)
        # Veb bilan bir xil iz: eslatma va audit
        self.assertEqual(Reminder.objects.get(person=self.p, type='birthday').date, date(1975, 3, 15))
        iz = AuditLog.objects.get(action='update', object_id=self.p.id)
        self.assertEqual((iz.user, iz.changes['birth_date'][1]), (self.odam['bosh'], '1975-03-15'))


class BotArizaTests(TestCase):
    """Botdan kelgan arizalar yo'qolmaydi va ismdagi belgilar xabarni buzmaydi."""

    def setUp(self):
        from apps.bot.models import TelegramUser
        from apps.users.models import User
        self.admin = User.objects.create_user('bosh', password='x', role='admin')
        TelegramUser.objects.create(telegram_id=1, full_name='Bosh', status='approved', user=self.admin)
        TelegramUser.objects.create(telegram_id=3, full_name='Begona', status='approved')

    def _ariza(self, **q):
        d = {'first_name': 'A<b>', 'last_name': 'T_*', 'gender': 'male', 'birth_date_iso': '1980-05-06', **q}
        return {'pp_1': {'data': d, 'submitter_tg_id': 5, 'submitter_name': 'X', 'photo_file_id': None}}

    def _tasdiqla(self, navbat, tg=1):
        from types import SimpleNamespace
        from unittest.mock import MagicMock
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.add_person import addp_approve_callback
        q = MagicMock()
        q.data, q.from_user.id, q.message.photo = 'addp_approve_pp_1', tg, None
        q.answer = q.edit_message_text = q.message.reply_text = AsyncMock()
        bot = SimpleNamespace(send_message=AsyncMock())
        async_to_sync(addp_approve_callback)(
            SimpleNamespace(callback_query=q),
            SimpleNamespace(bot_data={'pending_persons': navbat}, bot=bot))
        return bot

    def test_saqlash_yiqilsa_ariza_qoladi_va_qayta_tasdiqlanadi(self):
        from apps.persons.models import AuditLog, Family, Person, Reminder
        juft = Person.objects.create(first_name='J', last_name='T', gender='female')
        navbat = self._ariza(spouse_id=juft.id)
        with patch('apps.persons.models.Family.objects.create', side_effect=RuntimeError):
            self._tasdiqla(navbat)
        self.assertIn('pp_1', navbat)
        self.assertFalse(Person.objects.filter(first_name='A<b>').exists())   # yarim yozuv yo'q

        bot = self._tasdiqla(navbat)
        self.assertEqual(navbat, {})
        p = Person.objects.get(first_name='A<b>')
        self.assertEqual(p.created_by, self.admin)
        self.assertTrue(Family.objects.filter(husband=p, wife=juft).exists())
        self.assertTrue(Reminder.objects.filter(person=p, type='birthday').exists())
        self.assertTrue(AuditLog.objects.filter(action='create', object_id=p.id, model_name='Person').exists())
        self.assertIn('A&lt;b&gt;', bot.send_message.call_args.kwargs['text'])

    def test_farzand_raqami_takrori_ogohlantiriladi(self):
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.add_person import _raqam_ogohi, _toliq_caption
        from apps.persons.models import Person
        ota = Person.objects.create(first_name='Ota', last_name='T', gender='male')
        xotin1, xotin2 = (Person.objects.create(first_name=n, last_name='T', gender='female') for n in 'AB')
        def bola(ism, n, **q):
            return Person.objects.create(first_name=ism, last_name='T', gender='male', child_number=n, father=ota, **q)
        bola('Bir', 1)
        ikki = bola('Ikki<b>', 2, mother=xotin1)
        d = {'last_name': 'T', 'first_name': 'Yangi', 'gender': 'male', 'father_id': ota.pk, 'child_number': 2}
        matn = async_to_sync(_toliq_caption)(d)
        self.assertIn('2-farzand allaqachon bor', matn)
        self.assertIn('Ikki&lt;b&gt;', matn)
        self.assertIn('<b>3</b>', matn)

        ogoh = async_to_sync(_raqam_ogohi)
        self.assertEqual(ogoh(3, ota.pk, None), '')
        self.assertEqual(ogoh(2, None, None), '')
        self.assertEqual(ogoh(2, ota.pk, xotin1.pk, ikki.pk), '')
        self.assertEqual(ogoh(2, ota.pk, xotin2.pk), '')      # boshqa nikoh

    def test_admin_bolmagan_va_notogri_sana(self):
        from apps.persons.models import Person
        navbat = self._ariza()
        self._tasdiqla(navbat, tg=3)
        self._tasdiqla(self._ariza(birth_date_iso='2999-01-01'))
        self.assertIn('pp_1', navbat)
        self.assertEqual(Person.objects.count(), 0)

    def test_azolik_sorovi_belgili_ism_bilan_ham_yetib_boradi(self):
        from types import SimpleNamespace
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.start import _notify_admins
        from apps.bot.models import TelegramUser
        yangi = TelegramUser(telegram_id=9, full_name='A_b* <c>', telegram_name='x_y')
        bot = SimpleNamespace(send_message=AsyncMock())
        n = async_to_sync(_notify_admins)(SimpleNamespace(bot=bot), yangi, username='u_v')
        k = bot.send_message.call_args.kwargs
        self.assertEqual((n, k['parse_mode']), (1, 'HTML'))
        self.assertIn('<b>A_b* &lt;c&gt;</b>', k['text'])


@override_settings(TELEGRAM_BOT_TOKEN='', VAPID_PRIVATE_KEY='sinov-kalit')
class KunlikPushTests(TestCase):
    """Brauzer bildirishnomasi Telegram eslatmasi bilan birga ketadi."""

    def setUp(self):
        from apps.persons.models import Person, PushSubscription
        from apps.users.models import User
        self.bugun = date(2026, 6, 15)
        self.tirik = Person.objects.create(first_name='Ali', last_name='Valiyev', gender='male',
                                           birth_date=date(1990, 6, 15))
        self.User, self.Sub = User, PushSubscription
        self._obuna('bir')

    def _obuna(self, nom, **q):
        u = self.User.objects.create_user(nom, password='x', **q)
        return self.Sub.objects.create(user=u, endpoint=f'https://push.example/{nom}',
                                       p256dh='k', auth='a')

    def test_matn_va_manzil(self):
        import json
        from apps.bot.eslatma import _push_yubor
        self._obuna('faolsiz', is_active=False)
        with patch('pywebpush.webpush') as w:
            self.assertEqual(_push_yubor(self.bugun), 1)
        q = w.call_args.kwargs
        self.assertEqual(json.loads(q['data']), {
            'title': "🎂 Bugun tug'ilgan kun!",
            'body': "Valiyev Ali — 36 yoshga to'ldi",
            'url': f'/persons/{self.tirik.id}'})
        self.assertGreater(q['ttl'], 0, "oflayn telefonga ham yetishi kerak")

    def test_qolda_yuborish_faqat_oz_qurilmasiga(self):
        from rest_framework.test import APIClient
        self._obuna('boshqa')
        c = APIClient()
        c.force_authenticate(self.User.objects.get(username='bir'))
        with patch('pywebpush.webpush') as w, \
             patch('django.utils.timezone.localdate', return_value=self.bugun):
            res = c.post('/api/persons/push/send-birthdays/', {'days': 7}, format='json')
        self.assertEqual((res.data['sent'], res.data['qurilmalar']), (1, 1))
        self.assertEqual(w.call_args.kwargs['subscription_info']['endpoint'], 'https://push.example/bir')
        self.assertGreater(w.call_args.kwargs['ttl'], 0)
        # Hech kim bo'lmasa sahifa bo'sh ro'yxat kutadi, aks holda "xato" deydi
        self.tirik.delete()
        res = c.post('/api/persons/push/send-birthdays/', {'days': 7}, format='json')
        self.assertEqual(res.data['upcoming'], [])

    def test_vafot_etgan_tabriklanmaydi(self):
        from apps.bot.kunlik_matn import push_xabarlari
        asos = dict(days_until=0, gender='male', person_name='X', person_id=1,
                    asl_sana=date(1930, 6, 15), vafot_etgan=True, note='')
        tug, vafot = push_xabarlari([dict(asos, type='birthday'), dict(asos, type='death')], self.bugun)
        self.assertIn("to'lar edi", tug['body'])
        self.assertIn("vafotiga 96 yil bo'ldi", vafot['body'])

    def test_bugun_hech_kim_bolmasa_ketmaydi(self):
        from apps.bot.eslatma import _push_yubor
        with patch('pywebpush.webpush') as w:
            self.assertEqual(_push_yubor(date(2026, 6, 16)), 0)
        w.assert_not_called()

    def test_bekor_qilingan_obuna_ochadi_qolgani_ketadi(self):
        from types import SimpleNamespace
        from pywebpush import WebPushException
        from apps.bot.eslatma import _push_yubor
        self._obuna('ketgan'); self._obuna('uzilgan')

        def soxta(subscription_info=None, **q):
            if 'ketgan' in subscription_info['endpoint']:
                raise WebPushException('x', response=SimpleNamespace(status_code=410, text=''))
            if 'uzilgan' in subscription_info['endpoint']:
                raise ConnectionError('tarmoq')
        with patch('pywebpush.webpush', side_effect=soxta):
            self.assertEqual(_push_yubor(self.bugun), 1)
        self.assertEqual(set(self.Sub.objects.values_list('user__username', flat=True)),
                         {'bir', 'uzilgan'})

    def test_yarmida_uzilgan_yurish_qayta_yuboriladi(self):
        from apps.bot.eslatma import kunlik_eslatma_yubor
        from apps.bot.models import EslatmaYurishi
        yurish = EslatmaYurishi.objects.create(sana=self.bugun)
        with patch('apps.bot.eslatma._yubor', new=AsyncMock(return_value=(1, 2, 0))) as y, \
             patch('pywebpush.webpush'):
            # Hozirgina boshlangan — boshqa jarayon yuborayotgan bo'lishi mumkin
            self.assertIsNone(kunlik_eslatma_yubor(bugun=self.bugun))
            y.assert_not_called()
            EslatmaYurishi.objects.filter(pk=yurish.pk).update(
                vaqt=timezone.now() - timedelta(minutes=11))
            self.assertEqual(kunlik_eslatma_yubor(bugun=self.bugun)['yuborilgan'], 2)
            # Tugagan yurish eskirsa ham takrorlanmaydi
            EslatmaYurishi.objects.filter(pk=yurish.pk).update(
                vaqt=timezone.now() - timedelta(minutes=11))
            self.assertIsNone(kunlik_eslatma_yubor(bugun=self.bugun))
            y.assert_called_once()
        yurish.refresh_from_db()
        self.assertTrue(yurish.tugagan)

    def test_push_yiqilsa_telegram_yurishi_saqlanadi(self):
        from apps.bot.eslatma import kunlik_eslatma_yubor
        from apps.bot.models import EslatmaYurishi
        with patch('apps.bot.eslatma._yubor', new=AsyncMock(return_value=(1, 2, 0))), \
             patch('apps.persons.push.hammaga_yubor', side_effect=RuntimeError('x')):
            self.assertEqual(kunlik_eslatma_yubor(bugun=self.bugun)['push'], 0)
            self.assertIsNone(kunlik_eslatma_yubor(bugun=self.bugun))
        self.assertEqual(EslatmaYurishi.objects.get(sana=self.bugun).yuborilgan, 2)

    def test_yurishda_push_soni_yoziladi(self):
        from apps.bot.eslatma import kunlik_eslatma_yubor
        from apps.bot.models import EslatmaYurishi
        with patch('apps.bot.eslatma._yubor', new=AsyncMock(return_value=(1, 0, 0))), \
             patch('pywebpush.webpush'):
            kunlik_eslatma_yubor(bugun=self.bugun)
        self.assertEqual(EslatmaYurishi.objects.get(sana=self.bugun).push_yuborilgan, 1)


class MenyuTests(TestCase):
    """Menyudagi har bir tugma ishlaydi, eski nomlar ham."""

    def _nomlar(self, kb):
        return [t.text for q in kb.keyboard for t in q]

    def test_har_bir_tugmaning_ishlovchisi_bor(self):
        from apps.bot.handlers.tugmalar import ESKI_NOMLAR, TUGMALAR
        from apps.bot.keyboards import admin_menu_keyboard, main_menu_keyboard
        for kb in (main_menu_keyboard(), admin_menu_keyboard()):
            for nom in self._nomlar(kb):
                if nom != '➕ Shaxs':       # alohida suhbat (add_person)
                    self.assertIn(nom, TUGMALAR)
            self.assertLessEqual(len(kb.keyboard), 5)
        for yangi in ESKI_NOMLAR.values():
            self.assertIn(yangi, TUGMALAR)
        oddiy = self._nomlar(main_menu_keyboard())
        for nom in ('📊 Dashboard', "🔑 A'zolar", '🎭 Rollar', '🛡️ Zahira'):
            self.assertNotIn(nom, oddiy)

    def test_shaxs_qoshish_eski_va_yangi_nomda_boshlanadi(self):
        from types import SimpleNamespace
        from apps.bot.handlers.add_person import get_add_person_conversation
        f = [h.filters for h in get_add_person_conversation().entry_points if hasattr(h, 'filters')]
        for matn, kutilgan in (('➕ Shaxs', True), ("➕ Shaxs qo'shish", True), ('➕ Shaxslar', False)):
            self.assertEqual(any(x.filter(SimpleNamespace(text=matn)) for x in f if hasattr(x, 'filter')),
                             kutilgan, matn)

    def test_eski_tugma_bolimni_ochadi_va_menyuni_yangilaydi(self):
        from types import SimpleNamespace
        from unittest.mock import patch as p
        from asgiref.sync import async_to_sync
        from apps.bot.handlers import tugmalar as t
        from apps.bot.models import TelegramUser
        TelegramUser.objects.create(telegram_id=5, status='approved')
        for matn, soni in (('🌳 Shajara daraxti', 1), ('🌳 Daraxt', 0)):
            fn, javob = AsyncMock(), AsyncMock()
            upd = SimpleNamespace(effective_user=SimpleNamespace(id=5), message=SimpleNamespace(reply_text=javob))
            with p.dict(t.TUGMALAR, {'🌳 Daraxt': fn}):
                async_to_sync(t.tugma_bosildi)(upd, None, matn)
            fn.assert_awaited_once()
            self.assertEqual(javob.await_count, soni)


class StatistikaTests(TestCase):
    def setUp(self):
        from apps.persons.models import Family, Person
        yarat = lambda ism, jins, **q: Person.objects.create(first_name=ism, last_name='S', gender=jins, **q)
        self.ota = yarat('Ota', 'male', birth_date=date(1930, 3, 1), death_date=date(2010, 3, 2))
        self.ona = yarat('Ona', 'female', birth_date=date(1900, 5, 1), deceased=True)   # sanasi noma'lum
        self.bola = yarat('Bola', 'male', birth_date=date(1980, 3, 7), father=self.ota, mother=self.ona)
        self.kelin = yarat('Kelin', 'female', birth_date=date(1985, 1, 7))
        Family.objects.create(husband=self.bola, wife=self.kelin)

    def test_raqamlar(self):
        from apps.bot.stat_hisob import hisobla
        st = hisobla(date(2026, 6, 1))
        self.assertEqual((st['jami'], st['tirik'], st['vafot']), (4, 2, 2))
        # Vafot etgan, lekin sanasi yozilmagan odam "eng keksa" bo'lmaydi
        self.assertEqual(st['eng_katta'], {'son': 46, 'ism': 'S Bola'})
        self.assertEqual(st['eng_yosh'], {'son': 41, 'ism': 'S Kelin'})
        self.assertEqual(st['uzoq_umr'], {'son': 80, 'ism': 'S Ota'})
        self.assertEqual(st['avlodlar'], [(1, 1, 1), (2, 1, 1)])   # kelin eri bilan bir avlodda
        self.assertEqual(st['oylar'][2], 2)
        self.assertEqual(sum(k for _, k in st['yoshlar']), 2)

    def test_xato_nikoh_hisobni_toxtatib_qoymaydi(self):
        from apps.bot.stat_hisob import hisobla
        from apps.persons.models import Family, Person
        q = Person.objects.create(first_name='Q', last_name='S', gender='female', father=self.bola)
        Family.objects.create(husband=self.ota, wife=q)
        self.assertEqual(hisobla(date(2026, 6, 1))['jami'], 5)

    def test_chizmalar_bosh_bazada_ham_chiqadi(self):
        import io
        from PIL import Image
        from apps.bot.stat_hisob import hisobla
        from apps.bot.stats_renderer import CHIZMALAR
        from apps.persons.models import Person
        toliq = hisobla(date(2026, 6, 1))
        Person.objects.all().delete()
        for st in (toliq, hisobla(date(2026, 6, 1))):
            for nom, chiz in CHIZMALAR.items():
                with Image.open(io.BytesIO(chiz(st))) as im:
                    self.assertEqual(im.size, (1080, 1350), nom)

    def test_bitta_xabar_tugma_bilan_almashadi(self):
        from types import SimpleNamespace
        from asgiref.sync import async_to_sync
        from apps.bot.handlers import statistika as s
        from apps.bot.models import TelegramUser
        TelegramUser.objects.create(telegram_id=5, status='approved')
        s._chizilgan.clear()
        xabar = SimpleNamespace(photo=[SimpleNamespace(file_id='FAYL')])
        q = SimpleNamespace(data='st_oylar', answer=AsyncMock(), edit_message_media=AsyncMock(return_value=xabar))
        upd = SimpleNamespace(effective_user=SimpleNamespace(id=5), callback_query=q, message=None)
        async_to_sync(s.stat_callback)(upd, None)
        async_to_sync(s.stat_callback)(upd, None)
        birinchi, ikkinchi = [c.args[0].media for c in q.edit_message_media.await_args_list]
        self.assertNotIsInstance(birinchi, str)
        self.assertEqual(ikkinchi, 'FAYL')       # raqam o'zgarmagan — qayta chizilmaydi
        s._chizilgan.clear()


class PdfTests(TestCase):
    """Botdagi kitob va bir varaqli shajara."""

    def setUp(self):
        from apps.persons.models import Person
        ota = Person.objects.create(first_name='Ota', last_name='S', gender='male', birth_date=date(1950, 1, 1))
        Person.objects.create(first_name='Bola', last_name='S', gender='male', father=ota)
        self.ota = ota

    def _rasmli(self, bayt):
        from types import SimpleNamespace
        import io
        return SimpleNamespace(pk=1, photo=SimpleNamespace(open=lambda *_: io.BytesIO(bayt)))

    def test_uchala_hujjat_tuziladi(self):
        import io
        from PIL import Image
        from apps.bot import pdf_yasa as y
        if not y.node_yoli():
            self.skipTest("Node yo'q")
        buf = io.BytesIO()
        Image.new('RGBA', (900, 1200), (200, 90, 40, 128)).save(buf, 'PNG')
        for turi in y.TURLAR:
            data = y.malumot(turi)
            if turi == 'kitob':
                rasm = y._rasm(self._rasmli(buf.getvalue()))
                self.assertEqual((rasm['w'], rasm['h']), (390, 520))
                rasmsiz = len(y.yasa(data)[0])
                data['photos'] = {self.ota.pk: rasm}
            pdf, info = y.yasa(data)
            self.assertTrue(pdf.startswith(b'%PDF'))
            self.assertTrue(info['fileName'].endswith('.pdf'))
            if turi == 'kitob':
                self.assertGreater(len(pdf), rasmsiz)
            else:
                self.assertEqual(info['pages'], 1)

    def test_buzuq_rasm_kitobni_toxtatmaydi(self):
        from apps.bot import pdf_yasa as y
        self.assertIsNone(y._rasm(self._rasmli(b'rasm emas')))

    def test_sirlar_node_jarayoniga_berilmaydi(self):
        from types import SimpleNamespace
        from apps.bot import pdf_yasa as y
        with patch.dict('os.environ', {'TELEGRAM_BOT_TOKEN': 'sir'}), \
                patch.object(y, 'node_yoli', return_value='node'), \
                patch.object(y.subprocess, 'run',
                             return_value=SimpleNamespace(returncode=1, stderr=b'')) as run:
            with self.assertRaises(y.PdfXatosi):
                y.yasa({'kind': 'a4', 'persons': []})
        self.assertLessEqual(set(run.call_args.kwargs['env']), {'TZ', 'PATH', 'SYSTEMROOT'})

    def test_fonda_yuboriladi_takror_bosish_va_kesh(self):
        from types import SimpleNamespace
        from asgiref.sync import async_to_sync
        from apps.bot.handlers import hujjat as h
        from apps.bot.models import TelegramUser
        TelegramUser.objects.create(telegram_id=5, status='approved')
        info = {'fileName': 'a.pdf', 'pages': 1, 'namePt': 9}
        holat = SimpleNamespace(delete=AsyncMock(), edit_text=AsyncMock())
        xabar = SimpleNamespace(
            reply_text=AsyncMock(return_value=holat),
            reply_document=AsyncMock(return_value=SimpleNamespace(document=SimpleNamespace(file_id='F'))))
        upd = SimpleNamespace(effective_user=SimpleNamespace(id=5), effective_chat=SimpleNamespace(id=5),
                              effective_message=xabar, message=xabar)

        # Birinchi hujjat ikkinchi bosishdan oldin tugab qolmasin
        davom = threading.Event()
        javoblar = iter([('k', b'%PDF', info, 2), ('k', None, None, 2)])

        def tayyorla(_turi):
            davom.wait(10)
            return next(javoblar)

        async def yur():
            h._navbat = None
            await h.handle_a4(upd, None)
            xabar.reply_document.assert_not_awaited()     # ishlovchi kutib turmaydi
            await h.handle_a4(upd, None)                  # ikkinchi bosish yangi ish ochmaydi
            davom.set()
            await asyncio.gather(*h._ishlar)
            self.assertEqual(xabar.reply_document.await_count, 1)
            await h.handle_a4(upd, None)
            await asyncio.gather(*h._ishlar)

        h._tayyor.clear()
        try:
            with patch.object(h, '_tayyorla', tayyorla):
                async_to_sync(yur)()
            self.assertEqual(xabar.reply_document.await_args.kwargs['document'], 'F')
            self.assertFalse(h._band)
        finally:
            h._tayyor.clear()
            h._navbat = None


class YangiYilTests(TestCase):
    """Tabrik kimga, qachon va necha marta ketadi (apps/bot/bayram — vaqtincha)."""

    def setUp(self):
        import apps.bot.bayram.yubor as y
        from apps.bot.models import BotGuruh, TelegramUser
        from apps.users.models import User
        self.y = y
        y._tugadi = False
        self.addCleanup(setattr, y, '_tugadi', False)
        u = User.objects.create_user('a', first_name='Ali <b>', telegram_id=1)
        TelegramUser.objects.create(telegram_id=1, status='approved', user=u)
        TelegramUser.objects.create(telegram_id=2, status='approved', full_name='Vali')
        TelegramUser.objects.create(telegram_id=3, status='pending', full_name='Kutayotgan')
        TelegramUser.objects.create(telegram_id=4, status='rejected', full_name='Rad')
        User.objects.create_user('b', first_name='Rad', telegram_id=4)
        User.objects.create_user('c', first_name='Saytdan', telegram_id=5)
        BotGuruh.objects.create(chat_id=-100, nomi='Oila')
        BotGuruh.objects.create(chat_id=-200, nomi='Eski', faol=False)

    def _yubor(self, xato=None):
        """Haqiqiy tarmoqsiz: send_animation chaqiruvlarini qaytaradi."""
        from types import SimpleNamespace
        from asgiref.sync import async_to_sync
        chaqiruv = []

        class SoxtaBot:
            def __init__(self, token): pass
            async def __aenter__(self): return self
            async def __aexit__(self, *a): pass
            async def send_animation(self, **k):
                chaqiruv.append(k)
                if xato and (e := xato(k)):
                    raise e
                return SimpleNamespace(animation=SimpleNamespace(file_id='F1'))

        # SQLite xotiradagi test bazasi boshqa threadga ko'rinmaydi
        with override_settings(TELEGRAM_BOT_TOKEN='x'), patch('telegram.Bot', SoxtaBot), \
             patch.object(self.y.asyncio, 'sleep', AsyncMock()), \
             patch.object(self.y, '_bajar', async_to_sync(_kut)):
            return self.y.tabrik_yubor(), chaqiruv

    def test_hamma_azo_va_guruhga_bir_marta(self):
        natija, ch = self._yubor()
        self.assertEqual(natija, (4, 0, 0))
        self.assertEqual({k['chat_id'] for k in ch}, {1, 2, 5, -100})
        matn = {k['chat_id']: k['caption'] for k in ch}
        self.assertIn('aziz <b>Ali &lt;b&gt;</b>', matn[1])
        self.assertIn('aziz oilamiz', matn[-100])
        # Fayl bir marta yuklanadi, keyingilari file_id bilan ketadi
        self.assertIsInstance(ch[0]['animation'], bytes)
        self.assertEqual(ch[1]['animation'], 'F1')
        self.assertTrue(self.y._tugadi)

        self.y._tugadi = False           # server qayta ishga tushdi
        natija, ch = self._yubor()
        self.assertEqual((natija, ch), ((0, 0, 0), []))

    def test_bloklagan_odam_tosmaydi_tarmoq_xatosi_qayta_uriniladi(self):
        from telegram.error import Forbidden, NetworkError
        natija, _ = self._yubor(lambda k: {1: Forbidden('blok'), 2: NetworkError('uzildi')}.get(k['chat_id']))
        self.assertEqual(natija, (2, 1, 1))
        self.assertFalse(self.y._tugadi)
        natija, ch = self._yubor()
        self.assertEqual([k['chat_id'] for k in ch], [2])
        self.assertTrue(self.y._tugadi)

    def test_vaqt_tugashi_yuklashda_qayta_javobda_takrorlanmaydi(self):
        import httpx
        from telegram.error import TimedOut

        def uzilish(k):
            e = TimedOut()
            e.__cause__ = {1: httpx.ConnectTimeout('x'), 2: httpx.ReadTimeout('x')}.get(k['chat_id'])
            return e if e.__cause__ else None
        self.assertEqual(self._yubor(uzilish)[0], (3, 0, 1))
        self.assertEqual([k['chat_id'] for k in self._yubor()[1]], [1])

    def test_effekt_rad_etilsa_effektsiz_ketadi(self):
        from telegram.error import BadRequest
        natija, _ = self._yubor(lambda k: BadRequest('Effect_id_invalid') if k.get('message_effect_id') else None)
        self.assertEqual(natija, (4, 0, 0))

    def test_guruh_superguruhga_aylangan(self):
        from apps.bot.models import BotGuruh
        from telegram.error import ChatMigrated
        natija, ch = self._yubor(lambda k: ChatMigrated(-1009) if k['chat_id'] == -100 else None)
        self.assertEqual(natija, (4, 0, 0))
        self.assertIn(-1009, [k['chat_id'] for k in ch])
        self.assertTrue(BotGuruh.objects.filter(chat_id=-1009, faol=True).exists())
        self.y._tugadi = False
        self.assertEqual(self._yubor()[1], [])

    def test_faqat_birinchi_yanvarda_toshkent_vaqti_bilan(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        T = ZoneInfo('Asia/Tashkent')
        self.assertFalse(self.y.vaqtimi(datetime(2026, 12, 31, 23, 59, 59, tzinfo=T)))
        self.assertTrue(self.y.vaqtimi(datetime(2027, 1, 1, tzinfo=T)))
        self.assertFalse(self.y.vaqtimi(datetime(2027, 1, 2, tzinfo=T)))
        self.assertFalse(self.y.vaqtimi(datetime(2028, 1, 1, tzinfo=T)))

    def test_matn_telegram_chegarasiga_sigadi(self):
        import re
        from apps.bot.bayram.matn import TILAKLAR, tabrik_matni
        for m in (tabrik_matni('X' * 200, 12, 9999), tabrik_matni('', 12, 9999, guruh=True)):
            # Telegram UTF-16 birliklarda sanaydi
            sof = re.sub(r'<[^>]+>', '', m).replace('&amp;', '&')
            self.assertLessEqual(len(sof.encode('utf-16-le')) // 2, 1024)
        for t in TILAKLAR:
            self.assertLessEqual(len(t.encode('utf-16-le')) // 2, 200)


async def _kut(coro):
    return await coro


class GuruhTests(TestCase):
    """Guruhni faqat tasdiqlangan a'zo ulaydi, chiqarilgan guruh o'chadi."""

    def _hodisa(self, kim, holat):
        from types import SimpleNamespace as N
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.guruh import bot_holati
        async_to_sync(bot_holati)(N(my_chat_member=N(
            chat=N(id=-5, type='supergroup', title='Oila'), from_user=N(id=kim),
            new_chat_member=N(status=holat))), None)

    def test_qoshish_va_chiqarish(self):
        from apps.bot.models import BotGuruh, TelegramUser
        TelegramUser.objects.create(telegram_id=1, status='approved')
        TelegramUser.objects.create(telegram_id=2, status='pending')
        self._hodisa(2, 'member')
        self.assertFalse(BotGuruh.objects.exists())
        self._hodisa(1, 'member')
        self.assertTrue(BotGuruh.objects.get(chat_id=-5).faol)
        self._hodisa(2, 'kicked')
        self.assertFalse(BotGuruh.objects.get(chat_id=-5).faol)
