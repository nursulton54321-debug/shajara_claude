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
