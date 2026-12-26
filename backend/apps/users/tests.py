from django.test import TestCase
class AdminManagesAccountsTests(TestCase):
    """Bosh admin boshqa hisoblarning login va parolini o'zgartira oladi."""

    def setUp(self):
        from apps.users.models import User
        from rest_framework.test import APIClient
        self.boss = User.objects.create_superuser('boss', password='Boshqaruv-2026')
        self.boss.role = 'admin'
        self.boss.save()
        self.target = User.objects.create_user('eski_login', password='Eski-Parol-2026',
                                               role='user')
        self.c = APIClient()
        self.c.force_authenticate(self.boss)

    def test_admin_can_change_username(self):
        res = self.c.patch(f'/api/auth/users/{self.target.id}/',
                           {'username': 'yangi_login'}, format='json')
        self.assertEqual(res.status_code, 200, res.content[:300])
        self.target.refresh_from_db()
        self.assertEqual(self.target.username, 'yangi_login')

    def test_admin_can_set_new_password(self):
        res = self.c.patch(f'/api/auth/users/{self.target.id}/',
                           {'password': 'Yangi-Kuchli-2026'}, format='json')
        self.assertEqual(res.status_code, 200, res.content[:300])
        self.assertNotIn('password', res.json())
        self.target.refresh_from_db()
        self.assertTrue(self.target.check_password('Yangi-Kuchli-2026'))

    def test_duplicate_username_is_rejected(self):
        res = self.c.patch(f'/api/auth/users/{self.target.id}/',
                           {'username': 'BOSS'}, format='json')
        self.assertEqual(res.status_code, 400)

    def test_short_password_is_rejected(self):
        res = self.c.patch(f'/api/auth/users/{self.target.id}/',
                           {'password': '123'}, format='json')
        self.assertEqual(res.status_code, 400)
        self.target.refresh_from_db()
        self.assertTrue(self.target.check_password('Eski-Parol-2026'))

    def test_non_admin_cannot_change_others(self):
        from apps.users.models import User
        from rest_framework.test import APIClient
        plain = User.objects.create_user('oddiy', password='Oddiy-Parol-2026', role='user')
        c = APIClient()
        c.force_authenticate(plain)
        res = c.patch(f'/api/auth/users/{self.target.id}/',
                      {'password': 'Buzgich-Parol-2026'}, format='json')
        self.assertIn(res.status_code, (401, 403))


class RoyxatdanOtishYopiqTests(TestCase):
    """
    PIN kiritilmagan bo'lsa ro'yxatdan o'tib bo'lmaydi.

    Aks holda istalgan odam `/api/auth/register/` orqali o'ziga hisob
    ochib, token olib, shajarani ko'ra olardi.
    """

    def test_register_403(self):
        from rest_framework.test import APIClient
        res = APIClient().post('/api/auth/register/', {
            'username': 'begona', 'password': 'Parol12345',
        }, format='json')
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()['code'], 'registration_closed')

    def test_otp_yollari_ham_yopiq(self):
        from rest_framework.test import APIClient
        c = APIClient()
        self.assertEqual(
            c.post('/api/auth/send-otp/', {'phone': '+998900000001'},
                   format='json').status_code, 403)
        self.assertEqual(
            c.post('/api/auth/verify-otp/', {'phone': '+998900000001',
                                             'code': '1234'},
                   format='json').status_code, 403)

    def test_taklif_havolasi_bilan_qoshilsa_boladi(self):
        """Yopiq eshik bor, lekin taklif kaliti bo'lganga ochiladi."""
        from rest_framework.test import APIClient
        from apps.persons.models import Invite, Person
        from apps.users.models import User

        egasi = User.objects.create_user('taklif_admin', password='x', role='admin')
        shaxs = Person.objects.create(first_name='Yangi', last_name="A'zo",
                                      gender='male')
        inv = Invite.objects.create(person=shaxs, created_by=egasi)

        res = APIClient().post('/api/auth/invite-register/', {
            'token': str(inv.token), 'username': 'yangi_azo',
            'password': 'Parol12345',
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content[:200])
        self.assertTrue(User.objects.filter(username='yangi_azo').exists())


class MehmonTokeniTests(TestCase):
    """
    To'g'ri PIN kiritgan mehmon shajarani ko'ra oladi, lekin o'zgartirolmaydi.

    API loginsiz yopilgandan keyin "Mehmon sifatida ko'rish" ishlashi uchun
    PIN muvaffaqiyatli tekshirilganda faqat o'qiydigan token beriladi.
    """

    def setUp(self):
        from apps.persons.models import Person
        from apps.users.models import SiteSetting
        s = SiteSetting.get()
        s.site_pin = '7391'
        s.save()
        self.p = Person.objects.create(first_name='Mehmon', last_name="Ko'rsin",
                                       gender='male')

    def _token(self, pin='7391'):
        from rest_framework.test import APIClient
        res = APIClient().post('/api/auth/verify-pin/', {'pin': pin}, format='json')
        return res

    def test_togri_pin_token_beradi(self):
        res = self._token()
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['access'])

    def test_notogri_pin_token_bermaydi(self):
        res = self._token('0000')
        self.assertEqual(res.status_code, 400)
        self.assertNotIn('access', res.json())

    def test_mehmon_oqiydi_lekin_yozmaydi(self):
        from rest_framework.test import APIClient
        token = self._token().json()['access']
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(c.get('/api/persons/').status_code, 200)
        self.assertEqual(
            c.patch(f'/api/persons/{self.p.pk}/', {'first_name': 'Buzdim'},
                    format='json').status_code, 403)

    def test_mehmon_hisobi_bilan_login_qilib_bolmaydi(self):
        """Paroli yo'q hisob — faqat PIN orqali token olinadi."""
        from rest_framework.test import APIClient
        self._token()
        res = APIClient().post('/api/auth/login/',
                               {'username': 'mehmon', 'password': ''},
                               format='json')
        self.assertNotEqual(res.status_code, 200)


class QolganTeshiklarTests(TestCase):
    """Birinchi xavfsizlik tuzatishidan keyin ochiq qolgan joylar."""

    def setUp(self):
        from django.core.cache import cache
        from apps.persons.models import Family, Person
        from apps.users.models import SiteSetting
        cache.clear()
        SiteSetting.objects.update_or_create(pk=1, defaults={'site_pin': '7391'})
        self.er = Person.objects.create(first_name='Er', last_name='A', gender='male')
        self.ayol = Person.objects.create(first_name='Ayol', last_name='B', gender='female')
        Family.objects.create(husband=self.er, wife=self.ayol)

    def _mehmon(self):
        from rest_framework.test import APIClient
        c = APIClient()
        t = c.post('/api/auth/verify-pin/', {'pin': '7391'}, format='json').json()['access']
        c.credentials(HTTP_AUTHORIZATION=f'Bearer {t}')
        return c

    def test_loginsiz_hech_bir_royxat_ochiq_emas(self):
        from rest_framework.test import APIClient
        c = APIClient()
        for yol in ('', 'families/', 'tree/', 'statistics/', 'birthdays/', 'reminders/',
                    'reminders/types/', 'share/', 'did-you-know/', 'audit/', 'invites/',
                    'my-profile/', 'ai/status/', 'export/csv/', 'export/backup/'):
            self.assertEqual(c.get(f'/api/persons/{yol}').status_code, 401, yol)

    def test_mehmon_hech_narsa_yoza_olmaydi(self):
        c = self._mehmon()
        self.assertEqual(c.get('/api/persons/families/').status_code, 200)
        for metod, yol in (('post', 'persons/families/'), ('post', 'persons/reminders/'),
                           ('post', 'persons/my-profile/'), ('post', 'persons/share/'),
                           ('post', 'persons/ai/ocr/'), ('patch', 'auth/me/update/')):
            res = getattr(c, metod)(f'/api/{yol}', {}, format='json')
            self.assertEqual(res.status_code, 403, yol)

    def test_mehmon_oz_hisobiga_kira_oladi(self):
        from apps.users.models import User
        User.objects.create_user('azo', password='Parol12345')
        res = self._mehmon().post('/api/auth/login/',
                                  {'username': 'azo', 'password': 'Parol12345'}, format='json')
        self.assertEqual(res.status_code, 200)

    def test_oddiy_azo_oila_qosha_olmaydi(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        c = APIClient()
        c.force_authenticate(User.objects.create_user('azo', password='x'))
        self.assertEqual(c.post('/api/persons/families/', {}, format='json').status_code, 403)

    def test_admin_hisob_ocha_oladi(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        c = APIClient()
        c.force_authenticate(User.objects.create_user('bosh', password='x', role='admin'))
        res = c.post('/api/auth/register/',
                     {'username': 'yangi', 'password': 'Parol12345'}, format='json')
        self.assertEqual(res.status_code, 201, res.content[:300])

    def test_pin_cheklovi_soxta_ip_bilan_aylanib_otilmaydi(self):
        from rest_framework.test import APIClient
        c = APIClient()
        kodlar = [c.post('/api/auth/verify-pin/', {'pin': '0000'}, format='json',
                         HTTP_X_FORWARDED_FOR=f'10.0.0.{i}').status_code for i in range(12)]
        self.assertEqual(kodlar[-1], 429)

    def tearDown(self):
        from django.core.cache import cache
        cache.clear()


class BoshAdminniOchirishTests(TestCase):
    """Ortiqcha bosh admin hisobini boshqa bosh admin o'chira oladi."""

    def setUp(self):
        from apps.users.models import User
        from rest_framework.test import APIClient
        self.men = User.objects.create_superuser('men', password='x', role='admin')
        self.eski = User.objects.create_superuser('eski', password='x', role='admin')
        self.c = APIClient()
        self.c.force_authenticate(self.men)

    def _ochir(self, user):
        return self.c.delete(f'/api/auth/users/{user.pk}/').status_code

    def test_ochiriladi_va_havolalar_saqlanadi(self):
        from apps.persons.models import Invite, Person, ShareLink
        from apps.users.models import User
        p = Person.objects.create(first_name='A', last_name='B', gender='male', created_by=self.eski)
        havola = ShareLink.objects.create(created_by=self.eski)
        taklif = Invite.objects.create(created_by=self.eski)
        self.assertEqual(self._ochir(self.eski), 204)
        self.assertFalse(User.objects.filter(username='eski').exists())
        self.assertTrue(Person.objects.filter(pk=p.pk).exists())
        havola.refresh_from_db(); taklif.refresh_from_db()
        self.assertEqual((havola.created_by, taklif.created_by), (self.men, self.men))

    def test_ozini_va_bot_adminini_ochira_olmaydi(self):
        from apps.bot.models import TelegramUser
        TelegramUser.objects.create(telegram_id=5, user=self.eski, status='approved')
        self.assertEqual(self._ochir(self.men), 403)
        self.assertEqual(self._ochir(self.eski), 403)

    def test_oddiy_admin_bosh_adminni_ochira_olmaydi(self):
        from apps.users.models import User
        self.c.force_authenticate(User.objects.create_user('oddiy', password='x', role='admin'))
        self.assertEqual(self._ochir(self.eski), 403)


def _yech(savol):
    a, amal, b = savol.split()
    a, b = int(a), int(b)
    return {'+': a + b, '-': a - b, '×': a * b}[amal]


class MustaqilRoyxatTests(TestCase):
    """PIN ni bilgan odam o'zi hisob ochadi, admin xabar oladi."""

    URL = '/api/auth/register/'

    def setUp(self):
        from django.core.cache import cache
        from rest_framework.test import APIClient
        from apps.users.models import User
        from apps.users.views import _mehmon_hisobi
        cache.clear()
        self.User = User
        self.admin = User.objects.create_user('bosh_admin', password='x', role='admin')
        self.c = APIClient()
        self.c.force_authenticate(_mehmon_hisobi())

    def _tana(self, **qoshimcha):
        from django.core.cache import cache
        cache.clear()       # tezlik cheklovi testga xalal bermasin
        s = self.c.get('/api/auth/hisob-savoli/').data
        return {'username': 'Yangi_Azo', 'password': 'Olmazor-tog2', 'first_name': 'Yangi',
                'kalit': s['kalit'], 'javob': str(_yech(s['savol'])), **qoshimcha}

    def test_royxatdan_otadi_va_adminga_xabar_boradi(self):
        from unittest.mock import patch
        with patch('apps.users.royxat._fonda', side_effect=lambda ish: ish()), \
                patch('apps.users.royxat._telegram') as tg, \
                patch('apps.persons.push.hammaga_yubor') as push, \
                self.captureOnCommitCallbacks(execute=True):
            res = self.c.post(self.URL, self._tana(role='admin', is_superuser=True), format='json')
        self.assertEqual(res.status_code, 201, res.data)
        azo = self.User.objects.get(username='Yangi_Azo')
        self.assertEqual((azo.role, azo.is_superuser, azo.yangi), ('user', False, True))
        self.assertTrue(res.data['access'])
        self.assertIn('Yangi_Azo', tg.call_args[0][1])
        self.assertNotIn('@', tg.call_args[0][1])     # login Telegram havolasiga aylanmasin
        self.assertEqual(push.call_args[1]['user'], self.admin)
        self.assertEqual(push.call_count, 1)        # faqat adminga

    def test_telegram_xabari_faqat_adminga_va_html_xavfsiz(self):
        from unittest.mock import patch
        from apps.bot.models import TelegramUser
        from apps.users import royxat
        oddiy = self.User.objects.create_user('oddiy_tg', password='x')
        for tg_id, user in ((111, self.admin), (222, oddiy)):
            TelegramUser.objects.create(telegram_id=tg_id, user=user, status='approved')
        with self.settings(TELEGRAM_BOT_TOKEN='sinov'), patch('requests.post') as post:
            royxat._telegram('Sarlavha', '<b>ism</b>', '/admin/users')
        self.assertEqual(post.call_count, 1)
        tana = post.call_args[1]['json']
        self.assertEqual(tana['chat_id'], 111)
        self.assertIn('&lt;b&gt;ism&lt;/b&gt;', tana['text'])

    def test_notogri_yoki_ishlatilgan_javob_otmaydi(self):
        tana = self._tana()
        togri = tana['javob']
        for javob, kalit in (('999', tana['kalit']),
                             (togri, tana['kalit']),        # kalit endi sarflangan
                             (togri, 'soxta'), ('', None)):
            res = self.c.post(self.URL, {**tana, 'javob': javob, 'kalit': kalit}, format='json')
            self.assertEqual(res.status_code, 400)
            self.assertIn('javob', res.data)
        self.assertFalse(self.User.objects.filter(username='Yangi_Azo').exists())

    def test_kalitda_javob_korinmaydi(self):
        from django.core import signing
        from apps.users.royxat import _TUZ, savol_yarat
        s = savol_yarat()
        nonce, imzo = signing.loads(s['kalit'], salt=_TUZ)
        self.assertEqual((len(nonce), len(imzo)), (16, 40))

    def test_takror_login_otmaydi_va_togri_javob_bekor_ketmaydi(self):
        tana = self._tana(username='BOSH_ADMIN')
        res = self.c.post(self.URL, tana, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('username', res.data)
        res = self.c.post(self.URL, {**tana, 'username': 'boshqa'}, format='json')
        self.assertEqual(res.status_code, 201, res.data)

    def test_yaroqsiz_login_va_parol(self):
        for qosh, maydon in (({'username': 'ab'}, 'username'), ({'username': 'bo sh'}, 'username'),
                             ({'username': 'Mehmon'}, 'username'), ({'password': '12345678'}, 'password'),
                             ({'password': 'password'}, 'password'),
                             ({'password': 'yangi_azo'}, 'password')):
            with self.subTest(qosh):
                res = self.c.post(self.URL, self._tana(**qosh), format='json')
                self.assertEqual(res.status_code, 400)
                self.assertIn(maydon, res.data)

    def test_pinsiz_savol_ham_berilmaydi(self):
        from rest_framework.test import APIClient
        self.assertEqual(APIClient().get('/api/auth/hisob-savoli/').status_code, 401)

    def test_yangilar_soni_faqat_adminga(self):
        azo = self.User.objects.create_user('kutmoqda', password='x', yangi=True)
        self.c.force_authenticate(azo)
        self.assertEqual(self.c.get('/api/auth/users/yangi/').status_code, 403)
        self.c.force_authenticate(self.admin)
        self.assertEqual(self.c.get('/api/auth/users/yangi/').data['soni'], 1)
        self.c.post('/api/auth/users/yangi/')
        self.assertEqual(self.c.get('/api/auth/users/yangi/').data['soni'], 0)


class ProfilTests(TestCase):
    URL = '/api/auth/me/update/'

    def setUp(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        from apps.users.models import User
        self.User = User
        self.azo = User.objects.create_user('azo', password='x')
        self.admin = User.objects.create_user('adm', password='x', role='admin',
                                              phone='+998 90 111 22 33', telegram_id=555, telegram='@Band_nom')
        self.shaxs = Person.objects.create(first_name='Sinov', last_name='Sinovov', gender='male')
        self.c = APIClient()
        self.c.force_authenticate(self.azo)

    def test_telefon_bir_xil_saqlanadi(self):
        for kirdi, chiqdi in (('90 123 45 67', '+998901234567'), ('+998901234567', '+998901234567'), ('', '')):
            res = self.c.patch(self.URL, {'phone': kirdi}, format='json')
            self.assertEqual((res.status_code, res.data['phone']), (200, chiqdi))

    def test_yaroqsiz_va_takror_qiymat_400(self):
        for maydon, qiymat in (('phone', 'nurimron'), ('phone', '123'), ('phone', '901112233'),
                               ('email', 'xato')):
            with self.subTest(qiymat):
                res = self.c.patch(self.URL, {maydon: qiymat}, format='json')
                self.assertEqual(res.status_code, 400)
                self.assertIn(maydon, res.data)

    def test_huquqni_ozi_oshira_olmaydi(self):
        self.c.patch(self.URL, {'role': 'admin', 'is_superuser': True, 'first_name': 'Ali'}, format='json')
        self.azo.refresh_from_db()
        self.assertEqual((self.azo.role, self.azo.is_superuser, self.azo.first_name), ('user', False, 'Ali'))

    def test_rasm_yuklash_almashtirish_ochirish(self):
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile
        from PIL import Image
        from apps.persons.models import MediaFile

        def rasm():
            b = io.BytesIO()
            Image.new('RGB', (900, 500), 'red').save(b, 'PNG')
            return SimpleUploadedFile('a.png', b.getvalue(), 'image/png')
        for _ in range(2):          # ikkinchisi birinchisini almashtiradi
            res = self.c.patch(self.URL, {'avatar': rasm()}, format='multipart')
            self.assertEqual(res.status_code, 200, res.data)
            self.assertEqual(MediaFile.objects.filter(name__startswith='avatars/').count(), 1)
        fayl = self.c.get(res.data['avatar_url'].replace('http://testserver', ''))
        self.assertEqual(Image.open(io.BytesIO(fayl.content)).size, (400, 400))
        res = self.c.patch(self.URL, {'avatar': SimpleUploadedFile('a.png', b'rasm emas', 'image/png')},
                           format='multipart')
        self.assertEqual(res.status_code, 400)
        res = self.c.patch(self.URL, {'clear_avatar': True}, format='json')
        self.assertIsNone(res.data['avatar_url'])
        self.assertFalse(MediaFile.objects.filter(name__startswith='avatars/').exists())

    def test_shaxs_sorovi_admin_tasdiqlagach_boglanadi(self):
        from unittest.mock import patch
        with patch('apps.users.royxat.adminga_xabar') as xabar:
            for _ in range(2):      # takror bosilsa admin ikki marta bezovta qilinmaydi
                self.c.post('/api/persons/my-profile/', {'person_id': self.shaxs.pk}, format='json')
        self.assertEqual(xabar.call_count, 1)
        self.shaxs.refresh_from_db()
        self.assertIsNone(self.shaxs.linked_user)

        yol = f'/api/auth/users/{self.azo.pk}/shaxs/'
        self.assertEqual(self.c.post(yol, {'tasdiq': True}, format='json').status_code, 403)
        self.c.force_authenticate(self.admin)
        res = self.c.post(yol, {'tasdiq': True}, format='json')
        self.assertEqual(res.data['linked_person_id'], self.shaxs.pk)
        self.assertIsNone(res.data['sorov_shaxs'])
        self.assertEqual(self.c.post(yol, {'tasdiq': True}, format='json').status_code, 404)

    def test_shaxs_sorovi_rad_etiladi(self):
        self.azo.sorov_shaxs = self.shaxs
        self.azo.save()
        self.c.force_authenticate(self.admin)
        res = self.c.post(f'/api/auth/users/{self.azo.pk}/shaxs/', {'tasdiq': False}, format='json')
        self.assertEqual((res.data['linked_person_id'], res.data['sorov_shaxs']), (None, None))

    def test_zahirada_rasm_va_telegram_bor(self):
        import io
        import zipfile
        from django.core.files.base import ContentFile
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        self.azo.telegram_id, self.azo.telegram, self.azo.sorov_shaxs = 777, '@nomim_1', self.shaxs
        self.azo.avatar.save('x.webp', ContentFile(b'rasm'))
        data, _ = build_backup_zip()
        self.assertIn('photos/avatars/x.webp', zipfile.ZipFile(io.BytesIO(data)).namelist())
        self.azo.delete()
        self.shaxs.delete()
        restore_backup_zip(io.BytesIO(data))
        azo = self.User.objects.get(username='azo')
        self.assertEqual((azo.telegram_id, azo.telegram, azo.avatar.name, azo.sorov_shaxs),
                         (777, '@nomim_1', 'avatars/x.webp', None))


class TelegramUlashTests(TestCase):
    """Telegram faqat bot orqali, egasi tasdiqlagach bog'lanadi."""

    URL = '/api/auth/telegram/'

    def setUp(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        self.User = User
        self.azo = User.objects.create_user('azo', password='x', first_name='A_li <b>')
        self.c = APIClient()
        self.c.force_authenticate(self.azo)

    def _start(self):
        return self.c.get(self.URL).data['start']

    def _botda(self, start, tg_id=42, username='haqiqiy_nom', tugma=0):
        """/start ni bosadi, so'ng chiqqan tugmalardan birini bosadi. Oxirgi matn qaytadi."""
        from types import SimpleNamespace as NS
        from unittest.mock import AsyncMock
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.start import start as bot_start
        from apps.bot.handlers.ulash import ulash_callback
        odam = NS(id=tg_id, username=username, full_name='Ali Tg', first_name='Ali')
        xabar = NS(reply_text=AsyncMock())
        async_to_sync(bot_start)(NS(effective_user=odam, message=xabar), NS(args=[start]))
        k = xabar.reply_text.call_args
        if 'reply_markup' not in k.kwargs:
            return k.args[0]
        self.assertIn('A_li &lt;b&gt;', k.args[0])
        data = k.kwargs['reply_markup'].inline_keyboard[0][tugma].callback_data
        q = NS(data=data, from_user=odam, answer=AsyncMock(), edit_message_text=AsyncMock())
        async_to_sync(ulash_callback)(NS(callback_query=q), None)
        return q.edit_message_text.call_args.args[0]

    def test_haqiqiy_akkaunt_boglanadi_va_uziladi(self):
        from apps.bot.models import TelegramUser
        start = self._start()
        self.assertRegex(start, r'^[A-Za-z0-9_-]{1,64}$')       # Telegram cheklovi
        self.assertIn("bog'landi", self._botda(start))
        self.azo.refresh_from_db()
        self.assertEqual(self.c.get('/api/auth/me/').data['telegram'],
                         {'id': 42, 'username': '@haqiqiy_nom', 'ism': 'Ali Tg'})
        self.assertFalse(TelegramUser.objects.exists())         # bot a'zoligi so'ralmaydi
        self.assertIn('eskirgan', self._botda(start, tg_id=43))  # havola bir martalik
        self.assertIsNone(self.c.delete(self.URL).data['telegram'])

    def test_username_bolmasa_ham_boglanadi(self):
        self._botda(self._start(), username=None)
        self.azo.refresh_from_db()
        self.assertEqual((self.azo.telegram_id, self.azo.telegram), (42, ''))

    def test_yoq_bosilsa_boglanmaydi(self):
        self.assertIn('Bekor', self._botda(self._start(), tugma=1))
        self.azo.refresh_from_db()
        self.assertIsNone(self.azo.telegram_id)

    def test_soxta_eskirgan_va_begona_kalit(self):
        from unittest.mock import patch
        start = self._start()
        begona = self.User.objects.create_user('begona', password='x')
        with patch('apps.users.telegram_ulash.time.time', return_value=9_000_000_000):
            self.assertIn('eskirgan', self._botda(start))
        for kalit in ('ulash_', start[:-1] + ('0' if start[-1] != '0' else '1'),
                      start.replace(f'ulash_{self.azo.pk}_', f'ulash_{begona.pk}_')):
            self.assertIn('eskirgan', self._botda(kalit))

    def test_bitta_telegram_bitta_hisobda(self):
        self.User.objects.create_user('band', password='x', telegram_id=42)
        self.assertIn('boshqa hisobga', self._botda(self._start()))

    def test_qolda_yozib_bolmaydi_va_mehmonga_berilmaydi(self):
        from apps.users.views import _mehmon_hisobi
        res = self.c.patch('/api/auth/me/update/', {'telegram': '@soxta', 'telegram_id': 1}, format='json')
        self.assertIsNone(res.data['telegram'])
        self.c.force_authenticate(_mehmon_hisobi())
        self.assertEqual(self.c.get(self.URL).status_code, 403)


class KabinetTests(TestCase):
    """Bosh admin istalgan odamning kabinetini to'ldira oladi, boshqalar yo'q."""

    def setUp(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        from apps.users.models import User
        self.User, self.Person = User, Person
        self.bosh = User.objects.create_superuser('bosh', password='x')
        self.azo = User.objects.create_user('azo', password='x')
        self.shaxs = Person.objects.create(first_name='Sinov', last_name='Sinovov', gender='male')
        self.yol = f'/api/auth/users/{self.azo.pk}/kabinet/'
        self.c = APIClient()
        self.c.force_authenticate(self.bosh)

    def test_malumot_shaxs_va_telegram(self):
        from apps.persons.models import AuditLog
        from apps.users.telegram_ulash import BOSHI, ulash
        res = self.c.patch(self.yol, {'first_name': 'Ali', 'phone': '901234567', 'role': 'admin',
                                      'password': 'boshqa'}, format='json')
        self.assertEqual((res.data['first_name'], res.data['phone'], res.data['role']),
                         ('Ali', '+998901234567', 'user'))
        self.assertNotIn('password', res.data)
        log = AuditLog.objects.latest('id')
        self.assertEqual((log.user, log.changes), (self.bosh, {'kabinet': ['first_name', 'phone']}))

        self.azo.sorov_shaxs = self.shaxs
        self.azo.save()
        res = self.c.post(self.yol + 'shaxs/', {'person_id': self.shaxs.pk}, format='json')
        self.assertEqual((res.data['linked_person_id'], res.data['sorov_shaxs']), (self.shaxs.pk, None))
        res = self.c.post(self.yol + 'shaxs/', {'person_id': None}, format='json')
        self.assertIsNone(res.data['linked_person_id'])

        start = self.c.get(self.yol + 'telegram/').data['start']
        self.assertEqual(ulash(start[len(BOSHI):], 42, 'nom_azo', 'Ali'), 'ok')
        self.assertEqual(self.c.get(self.yol).data['telegram']['id'], 42)   # bosh admin emas, azo
        self.bosh.refresh_from_db()
        self.assertIsNone(self.bosh.telegram_id)
        self.assertIsNone(self.c.delete(self.yol + 'telegram/').data['telegram'])

    def test_band_shaxs_tortib_olinmaydi(self):
        self.shaxs.linked_user = self.bosh
        self.shaxs.save()
        res = self.c.post(self.yol + 'shaxs/', {'person_id': self.shaxs.pk}, format='json')
        self.assertEqual(res.status_code, 409)

    def test_faqat_bosh_admin_kiradi(self):
        from apps.users.views import _mehmon_hisobi
        mehmon = f'/api/auth/users/{_mehmon_hisobi().pk}/kabinet/'
        self.assertEqual(self.c.get(mehmon).status_code, 404)
        admin = self.User.objects.create_user('oddiy_admin', password='x', role='admin')
        for kim in (admin, self.azo):
            self.c.force_authenticate(kim)
            for javob in (self.c.get(self.yol), self.c.patch(self.yol, {'first_name': 'X'}, format='json'),
                          self.c.post(self.yol + 'shaxs/', {}, format='json'),
                          self.c.get(self.yol + 'telegram/'), self.c.delete(self.yol + 'telegram/')):
                self.assertEqual(javob.status_code, 403)
