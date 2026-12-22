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
    Ochiq ro'yxatdan o'tish yopiq.

    Ilgari istalgan odam `/api/auth/register/` orqali o'ziga hisob
    ochib, token olib, shajarani ko'ra olardi. Endi oilaga qo'shilish
    faqat taklif havolasi orqali.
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
