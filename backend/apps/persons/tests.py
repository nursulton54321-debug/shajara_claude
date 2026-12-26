"""
persons app uchun unit testlar.
Ishga tushirish: python manage.py test apps.persons.tests
"""
import io
import datetime
from django.test import TestCase, TransactionTestCase, override_settings
from unittest.mock import patch, MagicMock


class DaysUntilTests(TestCase):
    """services.days_until() — yil-mustaqil sana hisoblash."""

    def setUp(self):
        from apps.persons.services import days_until, next_occurrence
        self.days_until      = days_until
        self.next_occurrence = next_occurrence

    def test_same_day(self):
        today = datetime.date(2024, 6, 15)
        d     = datetime.date(1990, 6, 15)
        self.assertEqual(self.days_until(d, today), 0)

    def test_tomorrow(self):
        today = datetime.date(2024, 6, 15)
        d     = datetime.date(1990, 6, 16)
        self.assertEqual(self.days_until(d, today), 1)

    def test_past_this_year_counts_next_year(self):
        today = datetime.date(2024, 6, 15)
        d     = datetime.date(1990, 6, 10)   # o'tib ketgan
        result = self.days_until(d, today)
        # Keyingi yil: 2025-06-10 − 2024-06-15 = 360 kun
        expected = (datetime.date(2025, 6, 10) - today).days
        self.assertEqual(result, expected)

    def test_leap_day_feb29(self):
        """29-fevral tug'ilgan — 28-fevral ga kamaytiradi."""
        today = datetime.date(2024, 3, 1)
        d     = datetime.date(2000, 2, 29)
        result = self.days_until(d, today)
        self.assertGreater(result, 0)   # crash bo'lmasin, natija musbat

    def test_next_occurrence_is_in_future(self):
        today = datetime.date(2024, 6, 15)
        d     = datetime.date(1990, 1, 1)    # o'tib ketgan oy
        nd    = self.next_occurrence(d, today)
        self.assertGreaterEqual(nd, today)


class GetStatisticsTests(TestCase):
    """services.get_statistics() — Person modeli bo'yicha hisob."""

    def test_empty_db(self):
        from apps.persons.services import get_statistics
        stats = get_statistics()
        self.assertEqual(stats['total'],    0)
        self.assertEqual(stats['male'],     0)
        self.assertEqual(stats['female'],   0)
        self.assertEqual(stats['deceased'], 0)
        self.assertEqual(stats['alive'],    0)

    def test_counts_with_persons(self):
        from apps.persons.models import Person
        from apps.persons.services import get_statistics

        Person.objects.create(first_name='Ali',   last_name='Test', gender='male',   child_number=1)
        Person.objects.create(first_name='Barno', last_name='Test', gender='female', child_number=2)
        Person.objects.create(first_name='Vafot', last_name='Test', gender='male',
                              death_date=datetime.date(2000, 1, 1), child_number=3)

        stats = get_statistics()
        self.assertEqual(stats['total'],    3)
        self.assertEqual(stats['male'],     2)
        self.assertEqual(stats['female'],   1)
        self.assertEqual(stats['deceased'], 1)
        self.assertEqual(stats['alive'],    2)

    def test_this_month_birthdays(self):
        from apps.persons.models import Person
        from apps.persons.services import get_statistics
        today = datetime.date.today()

        Person.objects.create(first_name='Bu', last_name='Oy', gender='male', child_number=1,
                              birth_date=datetime.date(1990, today.month, 1))
        Person.objects.create(first_name='Boshqa', last_name='Oy', gender='female', child_number=2,
                              birth_date=datetime.date(1990, (today.month % 12) + 1, 1))

        stats = get_statistics(today=today)
        self.assertGreaterEqual(stats['this_month_birthdays'], 1)


class GenerationDepthTests(TestCase):
    """computeGenerations mantiqini Python'da sinash (TreePage'dan ko'chirilgan)."""

    def _compute(self, persons):
        """
        persons = [{'id':..,'father_id':..,'mother_id':..}, ...]
        Qaytaradi: {person_id: generation_depth}
        """
        pid_map = {p['id']: p for p in persons}
        cache   = {}

        def depth(pid):
            if pid in cache:
                return cache[pid]
            p      = pid_map.get(pid)
            if not p:
                return 0
            fd = depth(p['father_id']) + 1 if p.get('father_id') else 0
            md = depth(p['mother_id']) + 1 if p.get('mother_id') else 0
            cache[pid] = max(fd, md)
            return cache[pid]

        for p in persons:
            depth(p['id'])
        return cache

    def test_single_person(self):
        g = self._compute([{'id': 1, 'father_id': None, 'mother_id': None}])
        self.assertEqual(g[1], 0)

    def test_parent_child(self):
        persons = [
            {'id': 1, 'father_id': None, 'mother_id': None},
            {'id': 2, 'father_id': 1,    'mother_id': None},
        ]
        g = self._compute(persons)
        self.assertEqual(g[1], 0)
        self.assertEqual(g[2], 1)

    def test_three_generations(self):
        persons = [
            {'id': 1, 'father_id': None, 'mother_id': None},
            {'id': 2, 'father_id': 1,    'mother_id': None},
            {'id': 3, 'father_id': 2,    'mother_id': None},
        ]
        g = self._compute(persons)
        self.assertEqual(g[3], 2)

    def test_mixed_parent_depth(self):
        """Father chuqurroq bo'lsa, father depth olinadi."""
        persons = [
            {'id': 1, 'father_id': None, 'mother_id': None},
            {'id': 2, 'father_id': None, 'mother_id': None},
            {'id': 3, 'father_id': 1,    'mother_id': None},
            {'id': 4, 'father_id': None, 'mother_id': None},
            {'id': 5, 'father_id': 3,    'mother_id': 2},    # father_depth=2, mother_depth=1
        ]
        g = self._compute(persons)
        self.assertEqual(g[5], 2)


class RelationGenderRulesTests(TestCase):
    """Ota/ona/er/xotin jinsi va halqa qoidalari — sayt ham, bot ham shularga tayanadi."""

    def setUp(self):
        from apps.persons.models import Person
        self.dad = Person.objects.create(first_name='Ota', last_name='T', gender='male')
        self.mom = Person.objects.create(first_name='Ona', last_name='T', gender='female')
        self.kid = Person.objects.create(first_name='Bola', last_name='T', gender='male',
                                         father=self.dad, mother=self.mom)

    def _ser(self, instance=None, **data):
        from apps.persons.serializers import PersonSerializer
        return PersonSerializer(instance=instance, data=data, partial=instance is not None)

    def test_father_must_be_male(self):
        s = self._ser(first_name='Yangi', last_name='T', gender='male', father=self.mom.id)
        self.assertFalse(s.is_valid())
        self.assertIn('father', s.errors)

    def test_mother_must_be_female(self):
        s = self._ser(first_name='Yangi', last_name='T', gender='female', mother=self.dad.id)
        self.assertFalse(s.is_valid())
        self.assertIn('mother', s.errors)

    def test_valid_parents_accepted(self):
        s = self._ser(first_name='Yangi', last_name='T', gender='female',
                      father=self.dad.id, mother=self.mom.id)
        self.assertTrue(s.is_valid(), s.errors)

    def test_descendant_cannot_be_parent(self):
        s = self._ser(self.dad, father=self.kid.id)
        self.assertFalse(s.is_valid())
        self.assertIn('father', s.errors)

    def test_gender_change_blocked_when_person_is_a_father(self):
        s = self._ser(self.dad, gender='female')
        self.assertFalse(s.is_valid())
        self.assertIn('gender', s.errors)

    def test_gender_change_swaps_family_roles(self):
        from apps.persons.models import Person, Family
        a = Person.objects.create(first_name='A', last_name='T', gender='male')   # aslida ayol
        b = Person.objects.create(first_name='B', last_name='T', gender='female')  # aslida erkak
        fam = Family.objects.create(husband=a, wife=b)
        s = self._ser(a, gender='female')
        self.assertTrue(s.is_valid(), s.errors)
        s.save()
        fam.refresh_from_db()
        self.assertEqual((fam.husband_id, fam.wife_id), (b.id, a.id))

    def test_ajdod_avlod_nikohi_rad_etiladi(self):
        from apps.persons.models import Person
        from apps.persons.serializers import FamilySerializer
        ota = Person.objects.create(first_name='Bobo', last_name='N', gender='male')
        ogil = Person.objects.create(first_name='Ogil', last_name='N', gender='male', father=ota)
        nevara = Person.objects.create(first_name='Nevara', last_name='N', gender='female', father=ogil)
        kelin = Person.objects.create(first_name='Kelin', last_name='N', gender='female')
        self.assertFalse(FamilySerializer(data={'husband': ota.id, 'wife': nevara.id}).is_valid())
        self.assertTrue(FamilySerializer(data={'husband': ota.id, 'wife': kelin.id}).is_valid())

    def test_family_requires_male_husband_female_wife(self):
        from apps.persons.serializers import FamilySerializer
        bad = FamilySerializer(data={'husband': self.mom.id, 'wife': self.dad.id})
        self.assertFalse(bad.is_valid())
        good = FamilySerializer(data={'husband': self.dad.id, 'wife': self.mom.id})
        self.assertTrue(good.is_valid(), good.errors)

    def test_normalize_gender(self):
        from apps.persons.services import normalize_gender
        self.assertEqual(normalize_gender(' Ayol '), 'female')
        self.assertEqual(normalize_gender('Erkak'), 'male')
        self.assertIsNone(normalize_gender('xyz'))

    def test_guess_gender(self):
        from apps.persons.services import guess_gender
        self.assertEqual(guess_gender('Matayeva', "Bo'riyevna"), 'female')
        self.assertEqual(guess_gender('Raxmanova', 'Abdinabzoda'), 'female')
        self.assertEqual(guess_gender('Matayev', 'Dilmonovich'), 'male')
        self.assertEqual(guess_gender('Matayev', "Elyor o'g'li"), 'male')
        self.assertEqual(guess_gender('Karimova', 'Anvar qizi'), 'female')
        self.assertIsNone(guess_gender('Abdinabzoda', ''))

    def test_descendant_ids(self):
        from apps.persons.models import Person
        from apps.persons.services import descendant_ids
        grandkid = Person.objects.create(first_name='Nevara', last_name='T', gender='female', father=self.kid)
        self.assertEqual(descendant_ids(self.dad.id), {self.kid.id, grandkid.id})
        self.assertEqual(descendant_ids(grandkid.id), set())


class BackupTests(TestCase):
    def setUp(self):
        from apps.persons.models import Person, Family, Reminder
        self.dad = Person.objects.create(first_name='Ota', last_name='B', gender='male',
                                         birth_date=datetime.date(1960, 1, 2), photo_url='https://ik.example/a.jpg')
        self.mom = Person.objects.create(first_name='Ona', last_name='B', gender='female', deceased=True)
        self.kid = Person.objects.create(first_name='Bola', last_name='B', gender='male',
                                         father=self.dad, mother=self.mom, child_number=1)
        Family.objects.create(husband=self.dad, wife=self.mom, wedding_date=datetime.date(1985, 5, 5))
        Reminder.objects.create(person=self.kid, type='award', date=datetime.date(2020, 3, 3), note='x')

    def test_roundtrip_restores_everything_into_empty_db(self):
        import io
        from apps.persons.models import Person, Family, Reminder
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, meta = build_backup_zip()
        self.assertEqual((meta['persons'], meta['families'], meta['reminders']), (3, 1, 1))

        Person.objects.all().delete()
        self.assertEqual(Family.objects.count(), 0)
        result = restore_backup_zip(io.BytesIO(data))

        self.assertEqual(result['persons_created'], 3)
        kid = Person.objects.get(first_name='Bola')
        self.assertEqual(kid.father.first_name, 'Ota')
        self.assertEqual(kid.mother.first_name, 'Ona')
        self.assertTrue(Person.objects.get(first_name='Ona').deceased)
        self.assertEqual(Person.objects.get(first_name='Ota').photo_url, 'https://ik.example/a.jpg')
        fam = Family.objects.get()
        self.assertEqual((fam.husband.first_name, fam.wedding_date), ('Ota', datetime.date(1985, 5, 5)))
        self.assertEqual(Reminder.objects.filter(type='award').count(), 1)

    def test_restore_twice_does_not_duplicate(self):
        import io
        from apps.persons.models import Person, Family
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, _ = build_backup_zip()
        restore_backup_zip(io.BytesIO(data))
        self.assertEqual(Person.objects.count(), 3)
        self.assertEqual(Family.objects.count(), 1)

    @patch('apps.persons.backup.send_to_telegram', return_value=1)
    @patch('apps.persons.backup._admin_chat_ids', return_value=[123])
    def test_run_backup_and_due_logic(self, _ids, _send):
        from apps.persons.backup import run_backup, backup_due
        self.assertTrue(backup_due())
        log = run_backup('manual')
        self.assertTrue(log.ok, log.error)
        self.assertEqual((log.persons, log.sent_to), (3, 1))
        self.assertFalse(backup_due())

    @patch('apps.persons.backup._admin_chat_ids', return_value=[])
    def test_failed_backup_logged_and_retry_throttled(self, _ids):
        from apps.persons.backup import run_backup, backup_due
        log = run_backup('auto')
        self.assertFalse(log.ok)
        self.assertIn('admin', log.error)
        self.assertFalse(backup_due())


class FullBackupTests(TestCase):
    """v3 to'liq zahira: hamma jadval, ID lar va bog'lanishlar tiklanishi shart."""

    def setUp(self):
        from apps.persons.models import Person, Family, Reminder, Invite, ShareLink
        from apps.users.models import User, SiteSetting
        self.admin = User.objects.create_user('bosh', password='x', role='admin', is_superuser=True)
        self.mod = User.objects.create_user('mod', password='x', role='moderator', first_name='Mod')
        SiteSetting.objects.update_or_create(pk=1, defaults={'site_pin': '7788'})

        self.dad = Person.objects.create(first_name='Ota', last_name='B', gender='male',
                                         birth_date=datetime.date(1960, 1, 2), birth_place='Toshkent',
                                         phone='+998901112233', created_by=self.admin)
        self.mom = Person.objects.create(first_name='Ona', last_name='B', gender='female', deceased=True)
        self.kid = Person.objects.create(first_name='Bola', last_name='B', gender='male',
                                         father=self.dad, mother=self.mom, child_number=1,
                                         linked_user=self.mod)
        # Ismi va sanasi bir xil ikki shaxs — eski format ularni bitta qilib qo'ygan edi
        self.tw1 = Person.objects.create(first_name='Egizak', last_name='B', gender='male')
        self.tw2 = Person.objects.create(first_name='Egizak', last_name='B', gender='male')
        Family.objects.create(husband=self.dad, wife=self.mom, wedding_date=datetime.date(1985, 5, 5))
        Reminder.objects.create(person=self.kid, type='award', date=datetime.date(2020, 3, 3), note='x')
        Invite.objects.create(created_by=self.admin, note='qarindosh uchun')
        ShareLink.objects.create(created_by=self.admin)

    def _wipe(self):
        from apps.persons.models import Person, Family, Reminder, Invite, ShareLink
        for m in (ShareLink, Invite, Reminder, Family, Person):
            m.objects.all().delete()

    def test_full_roundtrip_after_total_data_loss(self):
        import io
        from apps.persons.models import Person, Family, Reminder, Invite, ShareLink
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, meta = build_backup_zip()
        self.assertEqual(meta['format_version'], 3)
        self.assertEqual(meta['persons'], 5)
        self.assertGreaterEqual(meta['users'], 2)

        self._wipe()
        self.assertEqual(Person.objects.count(), 0)

        result = restore_backup_zip(io.BytesIO(data))
        self.assertEqual(result['format'], 3)
        self.assertEqual(Person.objects.count(), 5, "egizaklar ham alohida tiklanishi kerak")
        self.assertEqual(Family.objects.count(), 1)
        self.assertEqual(Reminder.objects.count(), 1)
        self.assertEqual(Invite.objects.count(), 1)
        self.assertEqual(ShareLink.objects.count(), 1)

        kid = Person.objects.get(pk=self.kid.pk)
        self.assertEqual(kid.father_id, self.dad.pk)
        self.assertEqual(kid.mother_id, self.mom.pk)
        self.assertEqual(kid.linked_user_id, self.mod.pk, 'linked_user tiklanishi kerak')
        dad = Person.objects.get(pk=self.dad.pk)
        self.assertEqual((dad.birth_place, dad.phone, dad.created_by_id),
                         ('Toshkent', '+998901112233', self.admin.pk))

    def test_restore_twice_does_not_duplicate(self):
        import io
        from apps.persons.models import Person, Family
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, _ = build_backup_zip()
        restore_backup_zip(io.BytesIO(data))
        restore_backup_zip(io.BytesIO(data))
        self.assertEqual(Person.objects.count(), 5)
        self.assertEqual(Family.objects.count(), 1)

    def test_replace_mode_returns_tree_to_snapshot_state(self):
        import io
        from apps.persons.models import Person
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, _ = build_backup_zip()
        # Zahiradan keyin kimdir noto'g'ri odam qo'shdi va boshqasini o'chirdi
        Person.objects.create(first_name='Begona', last_name='X', gender='male')
        Person.objects.filter(pk=self.tw2.pk).delete()

        restore_backup_zip(io.BytesIO(data), mode='replace')
        self.assertEqual(Person.objects.count(), 5)
        self.assertFalse(Person.objects.filter(first_name='Begona').exists())
        self.assertTrue(Person.objects.filter(pk=self.tw2.pk).exists())

    def test_accounts_and_site_pin_survive(self):
        import io
        from apps.users.models import User, SiteSetting
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, _ = build_backup_zip()
        SiteSetting.objects.filter(pk=1).update(site_pin='0000')
        User.objects.filter(username='mod').update(role='user', first_name='')

        restore_backup_zip(io.BytesIO(data))
        self.assertEqual(SiteSetting.get().site_pin, '7788')
        mod = User.objects.get(username='mod')
        self.assertEqual((mod.role, mod.first_name), ('moderator', 'Mod'))
        self.assertTrue(mod.check_password('x'), 'parol tegilmasligi kerak')

    def test_old_v2_zip_still_restores(self):
        import io, json, zipfile
        from apps.persons.models import Person
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        data, _ = build_backup_zip()
        # v3 ZIP dan data.json ni olib tashlab, eski formatni taqlid qilamiz
        src = zipfile.ZipFile(io.BytesIO(data))
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as out:
            for n in src.namelist():
                if n != 'data.json':
                    out.writestr(n, src.read(n))
        self._wipe()
        result = restore_backup_zip(io.BytesIO(buf.getvalue()))
        self.assertEqual(result['format'], 2)
        self.assertGreaterEqual(Person.objects.count(), 4)


class RolePermissionTests(TestCase):
    def test_role_properties(self):
        from apps.users.models import User
        admin = User.objects.create_user('a1', password='x', role='admin')
        mod = User.objects.create_user('m1', password='x', role='moderator')
        plain = User.objects.create_user('u1', password='x', role='user')
        su = User.objects.create_user('s1', password='x', role='user', is_superuser=True)

        self.assertEqual([admin.is_admin, admin.can_edit], [True, True])
        self.assertEqual([mod.is_admin, mod.is_moderator, mod.can_edit], [False, True, True])
        self.assertEqual([plain.is_admin, plain.can_edit], [False, False])
        self.assertTrue(su.is_admin, 'superuser har doim admin huquqiga ega')
        self.assertEqual(su.role_label, 'Super admin')
        self.assertEqual(mod.role_label, 'Moderator')


class UserRoleApiTests(TestCase):
    """Rol berish API'si — o'zini yo'qotib qo'yish mumkin bo'lmasin."""

    def setUp(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        self.boss = User.objects.create_user('boss', password='Parol12345', role='admin', is_superuser=True)
        self.admin2 = User.objects.create_user('admin2', password='Parol12345', role='admin')
        self.plain = User.objects.create_user('oddiy', password='Parol12345', role='user')
        self.c = APIClient()
        self.c.force_authenticate(self.admin2)

    def test_admin_can_promote_user_to_moderator(self):
        r = self.c.patch(f'/api/auth/users/{self.plain.pk}/', {'role': 'moderator'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.plain.refresh_from_db()
        self.assertEqual(self.plain.role, 'moderator')
        self.assertTrue(self.plain.can_edit)

    def test_cannot_change_own_role(self):
        r = self.c.patch(f'/api/auth/users/{self.admin2.pk}/', {'role': 'user'}, format='json')
        self.assertEqual(r.status_code, 403)
        self.admin2.refresh_from_db()
        self.assertEqual(self.admin2.role, 'admin')

    def test_cannot_touch_superuser_as_plain_admin(self):
        r = self.c.patch(f'/api/auth/users/{self.boss.pk}/', {'role': 'user'}, format='json')
        self.assertEqual(r.status_code, 403)
        r = self.c.delete(f'/api/auth/users/{self.boss.pk}/')
        self.assertEqual(r.status_code, 403)
        self.assertTrue(type(self.boss).objects.filter(pk=self.boss.pk).exists())

    def test_unknown_role_rejected(self):
        r = self.c.patch(f'/api/auth/users/{self.plain.pk}/', {'role': 'xoja'}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_plain_user_cannot_list_users(self):
        from rest_framework.test import APIClient
        c = APIClient(); c.force_authenticate(self.plain)
        self.assertEqual(c.get('/api/auth/users/').status_code, 403)
        self.assertEqual(c.get('/api/auth/roles/').status_code, 403)

    def test_roles_endpoint_lists_three_roles(self):
        r = self.c.get('/api/auth/roles/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual([x['value'] for x in r.data], ['admin', 'moderator', 'user'])


class BackupCrossDatabaseRestoreTests(TestCase):
    """
    Nusxa BOSHQA bazadan olingan holat: foydalanuvchi ID lari mos kelmaydi.

    Productionda aynan shu xato chiqqan edi:
        insert or update on table "persons_person" violates foreign key
        constraint ... Key (created_by_id)=(9) is not present in table "users_user"
    """

    def _zip_from_source(self):
        """Manba bazada ma'lumot yaratib, ZIP qaytaradi va bazani tozalaydi."""
        from apps.persons.backup import build_backup_zip
        from apps.persons.models import Person, Family, Reminder
        from apps.users.models import User

        # ID lari katta foydalanuvchilar — maqsadli bazada bunday ID bo'lmaydi
        author = User.objects.create_user('manba_admin', password='x', role='admin')
        User.objects.filter(pk=author.pk).update(id=9)
        author = User.objects.get(pk=9)

        dad = Person.objects.create(first_name='Ota', last_name='X', gender='male',
                                    created_by=author)
        mom = Person.objects.create(first_name='Ona', last_name='X', gender='female',
                                    created_by=author)
        kid = Person.objects.create(first_name='Bola', last_name='X', gender='male',
                                    father=dad, mother=mom, created_by=author,
                                    linked_user=author)
        Family.objects.create(husband=dad, wife=mom)
        Reminder.objects.create(person=kid, type='award', date=datetime.date(2021, 1, 1))

        raw, meta = build_backup_zip()
        self.assertEqual(meta['persons'], 3)

        Reminder.objects.all().delete()
        Family.objects.all().delete()
        Person.objects.all().delete()
        User.objects.all().delete()
        return raw

    def test_restore_when_user_ids_do_not_match(self):
        """Yo'q foydalanuvchiga ishora qilgan bog'lanish tiklashni to'xtatmasin."""
        from apps.persons.backup import restore_backup_zip
        from apps.persons.models import Person
        from apps.users.models import User

        raw = self._zip_from_source()

        # Maqsadli baza: butunlay boshqa ID li admin
        me = User.objects.create_user('men', password='x', role='admin', is_superuser=True)
        self.assertNotEqual(me.pk, 9)

        result = restore_backup_zip(io.BytesIO(raw), mode='merge', keep_user_ids=(me.pk,))

        self.assertEqual(result['persons'], 3, result)
        kid = Person.objects.get(first_name='Bola')
        self.assertIsNotNone(kid.father, "ota-bola bog'lanishi saqlanishi kerak")
        self.assertEqual(kid.father.first_name, 'Ota')
        self.assertIsNotNone(kid.mother)

        # manba_admin hisobi ham tiklanadi va bog'lanishlar o'shanga ko'chadi
        author = User.objects.get(username='manba_admin')
        self.assertEqual(kid.created_by_id, author.pk)
        self.assertEqual(kid.linked_user_id, author.pk)

    def test_restore_nulls_link_when_account_missing(self):
        """Nusxada hisob bo'lmasa, bog'lanish bo'sh qolsin — shaxs yo'qolmasin."""
        import json as _json
        import zipfile as _zip
        from apps.persons.backup import restore_backup_zip
        from apps.persons.models import Person
        from apps.users.models import User

        raw = self._zip_from_source()

        # ZIP dan foydalanuvchi qatorlarini olib tashlaymiz
        src = _zip.ZipFile(io.BytesIO(raw))
        rows = [r for r in _json.loads(src.read('data.json')) if r['model'] != 'users.user']
        buf = io.BytesIO()
        with _zip.ZipFile(buf, 'w') as out:
            for name in src.namelist():
                out.writestr(name, _json.dumps(rows) if name == 'data.json' else src.read(name))

        User.objects.create_user('men', password='x', role='admin', is_superuser=True)
        result = restore_backup_zip(io.BytesIO(buf.getvalue()), mode='merge')

        self.assertEqual(result['persons'], 3, result)
        kid = Person.objects.get(first_name='Bola')
        self.assertIsNone(kid.created_by_id)
        self.assertIsNone(kid.linked_user_id)
        self.assertEqual(kid.father.first_name, 'Ota')


class RestoreJobApiTests(TransactionTestCase):
    """Tiklash fon rejimida ketadi: 202 + job id, keyin holat so'raladi."""
    reset_sequences = True

    def test_import_runs_in_background_and_reports_done(self):
        import time
        from rest_framework.test import APIClient
        from django.core.files.uploadedfile import SimpleUploadedFile
        from apps.persons.backup import build_backup_zip
        from apps.persons.models import Person
        from apps.users.models import User

        admin = User.objects.create_user('bosh2', password='x', role='admin', is_superuser=True)
        Person.objects.create(first_name='Ota', last_name='Z', gender='male')
        Person.objects.create(first_name='Bola', last_name='Z', gender='male')
        raw, _meta = build_backup_zip()
        Person.objects.all().delete()

        c = APIClient()
        c.force_authenticate(admin)
        res = c.post('/api/persons/import/backup/', {
            'file': SimpleUploadedFile('b.zip', raw, content_type='application/zip'),
            'mode': 'replace',
        }, format='multipart')
        self.assertEqual(res.status_code, 202, res.content)
        job = res.json()['job']

        # Tiklash fon threadida ketadi, shuning uchun holatini so'rab turamiz.
        # Odatda birinchi soniyada tugaydi; chegara sekin mashina uchun zaxira.
        state, data = None, {}
        for _ in range(300):                       # eng ko'pi 30 soniya
            r = c.get(f'/api/persons/backup/job/{job}/')
            self.assertEqual(r.status_code, 200, r.content)
            data = r.json()
            state = data['state']
            if state != 'running':
                break
            time.sleep(0.1)

        self.assertEqual(state, 'done', data)
        self.assertEqual(data['result']['persons'], 2, data)
        self.assertEqual(Person.objects.count(), 2)

    def test_bad_zip_is_rejected_before_job_starts(self):
        from rest_framework.test import APIClient
        from django.core.files.uploadedfile import SimpleUploadedFile
        from apps.users.models import User

        admin = User.objects.create_user('bosh3', password='x', role='admin', is_superuser=True)
        c = APIClient()
        c.force_authenticate(admin)
        res = c.post('/api/persons/import/backup/', {
            'file': SimpleUploadedFile('b.zip', b'bu zip emas', content_type='application/zip'),
        }, format='multipart')
        self.assertEqual(res.status_code, 400)
        self.assertIn('ZIP', res.json()['error'])

    def test_unknown_job_returns_404(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        admin = User.objects.create_user('bosh4', password='x', role='admin', is_superuser=True)
        c = APIClient()
        c.force_authenticate(admin)
        self.assertEqual(c.get('/api/persons/backup/job/yoq123/').status_code, 404)


class MediaInDatabaseTests(TestCase):
    """Rasmlar diskda emas, bazada saqlanadi va /media/ orqali uzatiladi."""

    def _png(self):
        import io as _io
        from PIL import Image as PILImage
        buf = _io.BytesIO()
        PILImage.new('RGB', (40, 30), (120, 60, 200)).save(buf, 'PNG')
        return buf.getvalue()

    def test_uploaded_photo_lands_in_database(self):
        from django.core.files.base import ContentFile
        from apps.persons.models import MediaFile, Person

        p = Person.objects.create(first_name='Rasm', last_name='Test', gender='male')
        p.photo.save('photos/sinov.png', ContentFile(self._png()), save=True)
        p.refresh_from_db()

        self.assertTrue(p.photo.name)
        self.assertTrue(MediaFile.objects.filter(name=p.photo.name).exists())
        # saqlangan fayl o'qilsin
        with p.photo.open('rb') as fh:
            self.assertGreater(len(fh.read()), 0)

    def test_media_url_is_served_when_debug_is_off(self):
        from django.core.files.base import ContentFile
        from django.test import Client
        from apps.persons.models import Person

        p = Person.objects.create(first_name='Rasm2', last_name='Test', gender='male')
        p.photo.save('photos/sinov2.png', ContentFile(self._png()), save=True)
        p.refresh_from_db()

        from apps.persons.media_sign import imzola
        with self.settings(DEBUG=False):
            res = Client().get(f'/media/{p.photo.name}?sig={imzola(p.photo.name)}')
        self.assertEqual(res.status_code, 200, res)
        self.assertGreater(len(res.content), 0)
        self.assertIn('max-age', res['Cache-Control'])

    def test_missing_media_returns_404(self):
        from django.test import Client
        from apps.persons.media_sign import imzola
        nom = 'photos/yoq.png'
        res = Client().get(f'/media/{nom}?sig={imzola(nom)}')
        self.assertEqual(res.status_code, 404)

    def test_imzosiz_media_berilmaydi(self):
        """Imzosiz /media/ so'rovi 403 — oila suratlari ochiq qolmasin."""
        from django.core.files.base import ContentFile
        from django.test import Client
        from apps.persons.models import Person

        p = Person.objects.create(first_name='Imzo', last_name='Yoq', gender='male')
        p.photo.save('photos/imzosiz.png', ContentFile(self._png()), save=True)
        p.refresh_from_db()

        self.assertEqual(Client().get(f'/media/{p.photo.name}').status_code, 403)
        self.assertEqual(
            Client().get(f'/media/{p.photo.name}?sig=1.yolgon').status_code, 403)

    def test_boshqa_rasmning_imzosi_ishlamaydi(self):
        """Imzo faqat o'sha faylga tegishli."""
        from django.core.files.base import ContentFile
        from django.test import Client
        from apps.persons.media_sign import imzola
        from apps.persons.models import Person

        a = Person.objects.create(first_name='Bir', last_name='Rasm', gender='male')
        a.photo.save('photos/bir.png', ContentFile(self._png()), save=True)
        b = Person.objects.create(first_name='Ikki', last_name='Rasm', gender='male')
        b.photo.save('photos/ikki.png', ContentFile(self._png()), save=True)
        a.refresh_from_db(); b.refresh_from_db()

        res = Client().get(f'/media/{b.photo.name}?sig={imzola(a.photo.name)}')
        self.assertEqual(res.status_code, 403)

    def test_backup_keeps_photo_through_restore(self):
        from django.core.files.base import ContentFile
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        from apps.persons.models import MediaFile, Person
        import io as _io

        p = Person.objects.create(first_name='Zahira', last_name='Rasm', gender='male')
        p.photo.save('photos/zahira.png', ContentFile(self._png()), save=True)
        p.refresh_from_db()
        name = p.photo.name

        raw, _meta = build_backup_zip()
        Person.objects.all().delete()
        MediaFile.objects.all().delete()

        restore_backup_zip(_io.BytesIO(raw), mode='replace')
        self.assertTrue(MediaFile.objects.filter(name=name).exists())
        self.assertEqual(Person.objects.filter(photo=name).count(), 1)


class PersonEditWithDuplicateRemindersTests(TestCase):
    """Zahiradan keyin takrorlangan eslatmalar tahrirlashni buzmasligi kerak."""

    def test_edit_succeeds_and_duplicates_are_cleaned(self):
        from datetime import date
        from rest_framework.test import APIClient
        from apps.persons.models import Person, Reminder
        from apps.users.models import User

        u = User.objects.create_user('tahrirchi', password='x', role='admin', is_superuser=True)
        p = Person.objects.create(first_name='Ali', last_name='Valiyev',
                                  gender='male', birth_date=date(1980, 5, 1))
        Reminder.objects.filter(person=p).delete()
        Reminder.objects.create(person=p, type='birthday', date=p.birth_date, created_by=u)
        Reminder.objects.create(person=p, type='birthday', date=p.birth_date, created_by=u)

        c = APIClient()
        c.force_authenticate(u)
        res = c.patch(f'/api/persons/{p.id}/', {'first_name': 'Aliqul'}, format='json')

        self.assertEqual(res.status_code, 200, res.content[:300])
        self.assertEqual(Reminder.objects.filter(person=p, type='birthday').count(), 1)


class PersonListQueryCountTests(TestCase):
    """Ro'yxat so'rovi shaxslar soniga qarab ko'paymasligi kerak."""

    def _make(self, n):
        from apps.persons.models import Family, Person
        people = [Person.objects.create(first_name=f'Er{i}', last_name='X', gender='male')
                  for i in range(n)]
        wives = [Person.objects.create(first_name=f'Xotin{i}', last_name='X', gender='female')
                 for i in range(n)]
        for h, w in zip(people, wives):
            Family.objects.create(husband=h, wife=w, is_active=True)

    def test_query_count_does_not_grow_with_rows(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        c = APIClient()
        c.force_authenticate(User.objects.create_user('sanoq', password='x'))

        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        self._make(3)

        with CaptureQueriesContext(connection) as small:
            self.assertEqual(c.get('/api/persons/').status_code, 200)
        few = len(small)

        self._make(12)
        with CaptureQueriesContext(connection) as big:
            self.assertEqual(c.get('/api/persons/').status_code, 200)
        many = len(big)

        # 6 ta shaxsdan 30 taga o'tganda so'rovlar soni deyarli o'zgarmasligi kerak
        self.assertLessEqual(many, few + 2, f"N+1 qaytib keldi: {few} -> {many}")

    def test_families_are_still_returned(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        self._make(2)
        c = APIClient()
        c.force_authenticate(User.objects.create_user('oila_sanoq', password='x'))
        res = c.get('/api/persons/')
        self.assertEqual(res.status_code, 200)
        rows = res.json()
        rows = rows['results'] if isinstance(rows, dict) else rows
        with_family = [r for r in rows if r.get('families')]
        self.assertEqual(len(with_family), 4)
        self.assertIn('partner_name', with_family[0]['families'][0])


class RestoreJobPersistenceTests(TransactionTestCase):
    """Tiklash holati bazada saqlanadi — jarayon qayta ishga tushsa ham yo'qolmaydi."""
    reset_sequences = True

    def test_status_survives_process_memory_loss(self):
        from apps.persons import restore_jobs
        from apps.persons.models import RestoreJob

        job = RestoreJob.objects.create(key='abc123', mode='replace',
                                        step='Rasmlar tiklanmoqda',
                                        done_items=4, total_items=15)
        # "Jarayon qayta ishga tushdi" — xotirada hech narsa qolmadi
        data = restore_jobs.status('abc123')
        self.assertEqual(data['state'], 'running')
        self.assertEqual(data['done'], 4)
        self.assertEqual(data['total'], 15)
        self.assertEqual(data['step'], 'Rasmlar tiklanmoqda')
        self.assertEqual(RestoreJob.objects.get(pk=job.pk).key, 'abc123')

    def test_stalled_job_is_reported_as_error(self):
        from datetime import timedelta
        from django.utils import timezone
        from apps.persons import restore_jobs
        from apps.persons.models import RestoreJob

        job = RestoreJob.objects.create(key='eskisi', mode='replace')
        RestoreJob.objects.filter(pk=job.pk).update(
            updated_at=timezone.now() - timedelta(minutes=30))

        data = restore_jobs.status('eskisi')
        self.assertEqual(data['state'], 'error')
        self.assertIn('uzilib', data['error'])
        self.assertEqual(RestoreJob.objects.get(pk=job.pk).state, 'error')

    def test_progress_is_written_while_restoring(self):
        import io as _io
        from django.core.files.base import ContentFile
        from PIL import Image as PILImage
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        from apps.persons.models import MediaFile, Person

        buf = _io.BytesIO()
        PILImage.new('RGB', (1400, 1100), (10, 90, 60)).save(buf, 'JPEG', quality=95)
        p = Person.objects.create(first_name='Qadam', last_name='Test', gender='male')
        p.photo.save('photos/qadam.jpg', ContentFile(buf.getvalue()), save=True)

        raw, _m = build_backup_zip()
        Person.objects.all().delete()
        MediaFile.objects.all().delete()

        steps = []
        restore_backup_zip(_io.BytesIO(raw), mode='replace',
                           progress=lambda step, done=None, total=None: steps.append(
                               (step, done, total)))

        self.assertTrue(any("Ma'lumotlar" in s for s, _d, _t in steps), steps)
        self.assertTrue(any('Rasmlar' in s for s, _d, _t in steps), steps)
        self.assertTrue(MediaFile.objects.exists())

    def test_already_restored_photo_is_not_written_twice(self):
        import io as _io
        from django.core.files.base import ContentFile
        from PIL import Image as PILImage
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        from apps.persons.models import MediaFile, Person

        buf = _io.BytesIO()
        PILImage.new('RGB', (300, 300), (200, 30, 30)).save(buf, 'PNG')
        p = Person.objects.create(first_name='Takror', last_name='Test', gender='male')
        p.photo.save('photos/takror.png', ContentFile(buf.getvalue()), save=True)

        raw, _m = build_backup_zip()
        count_before = MediaFile.objects.count()

        # ikkinchi marta tiklash — rasm qayta yozilmasligi kerak
        res = restore_backup_zip(_io.BytesIO(raw), mode='merge')
        self.assertEqual(res['photos'], 0)
        self.assertEqual(MediaFile.objects.count(), count_before)


class RestoreBadRowIsolationTests(TransactionTestCase):
    """To'plab yozishda bitta buzuq qator butun tiklashni to'xtatmasligi kerak."""
    reset_sequences = True

    def test_one_broken_row_does_not_block_the_rest(self):
        import io as _io
        import json
        import zipfile
        from apps.persons.backup import restore_backup_zip
        from apps.persons.models import Person

        good = [{
            'model': 'persons.person', 'pk': i,
            'fields': {'first_name': f'Yaxshi{i}', 'last_name': 'Qator',
                       'gender': 'male', 'slug': f'yaxshi-{i}',
                       'deceased': False, 'photo': '', 'photo_url': ''},
        } for i in (1, 2, 3)]
        # sanasi buzuq qator — saqlashda xato beradi
        broken = {
            'model': 'persons.person', 'pk': 4,
            'fields': {'first_name': 'Buzuq', 'last_name': 'Qator',
                       'gender': 'male', 'slug': 'buzuq',
                       'birth_date': 'bu-sana-emas',
                       'deceased': False, 'photo': '', 'photo_url': ''},
        }

        buf = _io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as zf:
            zf.writestr('data.json', json.dumps(good[:2] + [broken] + good[2:]))
        buf.seek(0)

        res = restore_backup_zip(buf, mode='replace')

        self.assertEqual(Person.objects.filter(last_name='Qator').count(), 3)
        self.assertEqual(res['rows_skipped'], 1)
        self.assertFalse(Person.objects.filter(first_name='Buzuq').exists())


class BackupSizeTests(TransactionTestCase):
    """Zahira olishda katta rasmlar siqilishi kerak."""
    reset_sequences = True

    def test_large_photo_is_shrunk_in_zip(self):
        import io as _io
        import random
        import zipfile
        from django.core.files.base import ContentFile
        from django.core.files.storage import default_storage
        from PIL import Image as PILImage
        from apps.persons.backup import build_backup_zip
        from apps.persons.models import Person

        img = PILImage.new('RGB', (3000, 2200))
        px = img.load()
        for y in range(0, 2200, 6):
            for x in range(0, 3000, 6):
                px[x, y] = (random.randrange(256), random.randrange(256), random.randrange(256))
        buf = _io.BytesIO()
        img.save(buf, 'JPEG', quality=92)
        asl = buf.getvalue()

        p = Person.objects.create(first_name='Katta', last_name='Rasm', gender='male')
        name = default_storage.save('photos/katta_eksport.jpg', ContentFile(asl))
        Person.objects.filter(pk=p.pk).update(photo=name)

        raw, _meta = build_backup_zip()
        with zipfile.ZipFile(_io.BytesIO(raw)) as zf:
            ichida = zf.read(f'photos/{name}')

        self.assertLess(len(ichida), len(asl) / 4,
                        f"siqilmadi: {len(asl)//1024} KB -> {len(ichida)//1024} KB")
        # rasm hali ham ochiladigan bo'lishi kerak
        with PILImage.open(_io.BytesIO(ichida)) as out:
            self.assertLessEqual(max(out.size), 800)


class LifeEventsApiTests(TestCase):
    """Hayot voqealari: shaxs bo'yicha filtr va shaxs sahifasida ko'rinishi."""

    def setUp(self):
        from apps.persons.models import Person
        from apps.users.models import User
        self.u = User.objects.create_user('voqea', password='x', role='admin')
        self.p = Person.objects.create(first_name='Ali', last_name='V', gender='male')
        self.q = Person.objects.create(first_name='Vali', last_name='V', gender='male')

    def test_reminders_can_be_filtered_by_person(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Reminder
        Reminder.objects.create(person=self.p, type='school_start', date='1995-09-01')
        Reminder.objects.create(person=self.q, type='hajj', date='2010-05-05')

        c = APIClient()
        c.force_authenticate(self.u)
        res = c.get(f'/api/persons/reminders/?person={self.p.id}')
        self.assertEqual(res.status_code, 200)
        rows = res.json()
        rows = rows['results'] if isinstance(rows, dict) else rows
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['type'], 'school_start')

    def test_event_appears_on_person_detail(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Reminder
        Reminder.objects.create(person=self.p, type='award', date='2020-03-08',
                                note='Fidokorona mehnati uchun', is_active=True)
        c = APIClient()
        c.force_authenticate(self.u)
        res = c.get(f'/api/persons/{self.p.id}/')
        self.assertEqual(res.status_code, 200)
        types = [r['type'] for r in res.json()['reminders']]
        self.assertIn('award', types)

    def test_avatar_is_saved_and_returned(self):
        from rest_framework.test import APIClient
        c = APIClient()
        c.force_authenticate(self.u)
        res = c.patch(f'/api/persons/{self.p.id}/', {'avatar': 'elder_m'}, format='json')
        self.assertEqual(res.status_code, 200, res.content[:200])
        self.assertEqual(res.json()['avatar'], 'elder_m')
        res2 = c.get('/api/persons/')
        rows = res2.json()
        rows = rows['results'] if isinstance(rows, dict) else rows
        me = next(r for r in rows if r['id'] == self.p.id)
        self.assertEqual(me['avatar'], 'elder_m')


class MissingPhotoTests(TestCase):
    """Fayli yo'qolgan rasm: 404 va shaxsdagi o'lik havolaning tozalanishi."""

    def test_missing_file_clears_person_photo(self):
        from apps.persons.models import Person
        from django.test import Client
        p = Person.objects.create(first_name='Yo', last_name='Qolgan', gender='male')
        Person.objects.filter(pk=p.pk).update(photo='photos/yoq.webp')

        from apps.persons.media_sign import imzola
        res = Client().get(f'/media/photos/yoq.webp?sig={imzola("photos/yoq.webp")}')
        self.assertEqual(res.status_code, 404)

        p.refresh_from_db()
        self.assertFalse(p.photo, 'o‘lik havola tozalanishi kerak edi')

    def test_clear_photo_flag_removes_photo_and_cdn_url(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        from apps.users.models import User
        u = User.objects.create_user('rasmchi', password='x', role='admin')
        p = Person.objects.create(first_name='Ras', last_name='Mli', gender='female')
        Person.objects.filter(pk=p.pk).update(photo='photos/bor.webp',
                                              photo_url='https://cdn.example/bor.webp')

        c = APIClient()
        c.force_authenticate(u)
        res = c.patch(f'/api/persons/{p.id}/', {'clear_photo': True}, format='json')
        self.assertEqual(res.status_code, 200, res.content[:300])

        p.refresh_from_db()
        self.assertFalse(p.photo)
        self.assertEqual(p.photo_url, '')
        self.assertIsNone(res.json()['photo_url'])


class LifeEventEndToEndTests(TestCase):
    """Interfeys yuboradigan aynan shu so'rov ishlashini tekshiramiz."""

    def test_editor_payload_creates_event_shown_on_profile(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        from apps.users.models import User
        u = User.objects.create_user('voqeachi', password='x', role='admin')
        p = Person.objects.create(first_name='Tar', last_name='Ixiy',
                                  gender='male', birth_date='1987-01-04')
        c = APIClient()
        c.force_authenticate(u)

        # LifeEventsEditor aynan shu maydonlarni yuboradi
        res = c.post('/api/persons/reminders/', {
            'person': p.id, 'type': 'school_start',
            'date': '1994-09-01', 'note': '15-maktab', 'is_active': True,
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content[:300])
        self.assertEqual(res.json()['icon'], '\U0001F392')
        self.assertTrue(res.json()['color'])

        # Shaxs kartasida xronologik tartibda chiqadimi
        c.post('/api/persons/reminders/', {
            'person': p.id, 'type': 'work_start',
            'date': '2005-03-10', 'note': '', 'is_active': True,
        }, format='json')
        detail = c.get(f'/api/persons/{p.id}/').json()
        kinds = [r['type'] for r in detail['reminders']]
        self.assertEqual(kinds.index('school_start') < kinds.index('work_start'), True,
                         'voqealar sana bo‘yicha tartiblanishi kerak')
        self.assertIn('school_start', kinds)


class WeddingDateIsOneSourceTests(TestCase):
    """To'y sanasi — yagona manba: Family. Eslatmalar undan kelib chiqadi."""

    def setUp(self):
        from apps.persons.models import Person
        from apps.users.models import User
        from rest_framework.test import APIClient
        self.u = User.objects.create_user('toychi', password='x', role='admin')
        self.er = Person.objects.create(first_name='Er', last_name='Oila', gender='male')
        self.xotin = Person.objects.create(first_name='Xotin', last_name='Oila', gender='female')
        self.c = APIClient()
        self.c.force_authenticate(self.u)

    def _weddings(self, person):
        from apps.persons.models import Reminder
        return list(Reminder.objects.filter(person=person, type='wedding')
                    .values_list('date', flat=True))

    def test_both_partners_get_one_reminder(self):
        res = self.c.post('/api/persons/families/', {
            'husband': self.er.id, 'wife': self.xotin.id,
            'wedding_date': '2012-06-11',
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content[:300])
        self.assertEqual(self._weddings(self.er), [__import__('datetime').date(2012, 6, 11)])
        self.assertEqual(self._weddings(self.xotin), [__import__('datetime').date(2012, 6, 11)])

    def test_changing_date_updates_both_reminders(self):
        import datetime
        res = self.c.post('/api/persons/families/', {
            'husband': self.er.id, 'wife': self.xotin.id,
            'wedding_date': '2012-06-11',
        }, format='json')
        fam_id = res.json()['id']

        res2 = self.c.patch(f'/api/persons/families/{fam_id}/',
                            {'wedding_date': '2013-09-20'}, format='json')
        self.assertEqual(res2.status_code, 200, res2.content[:300])
        self.assertEqual(self._weddings(self.er), [datetime.date(2013, 9, 20)])
        self.assertEqual(self._weddings(self.xotin), [datetime.date(2013, 9, 20)])

    def test_clearing_date_removes_reminders(self):
        res = self.c.post('/api/persons/families/', {
            'husband': self.er.id, 'wife': self.xotin.id,
            'wedding_date': '2012-06-11',
        }, format='json')
        fam_id = res.json()['id']
        self.c.patch(f'/api/persons/families/{fam_id}/',
                     {'wedding_date': None}, format='json')
        self.assertEqual(self._weddings(self.er), [])
        self.assertEqual(self._weddings(self.xotin), [])

    def test_orphan_reminder_is_adopted_into_family(self):
        """Sana faqat eslatmada qolgan eski ma'lumot oilaga ko'chadi."""
        import datetime
        from apps.persons.models import Reminder, Family
        Reminder.objects.create(person=self.er, type='wedding',
                                date='2005-04-02', is_active=True)
        res = self.c.post('/api/persons/families/', {
            'husband': self.er.id, 'wife': self.xotin.id,
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content[:300])
        fam = Family.objects.get(pk=res.json()['id'])
        self.assertEqual(fam.wedding_date, datetime.date(2005, 4, 2))
        # Endi ikkala juftda ham bitta, oilaga bog'langan eslatma bor
        self.assertEqual(self._weddings(self.er), [datetime.date(2005, 4, 2)])
        self.assertEqual(self._weddings(self.xotin), [datetime.date(2005, 4, 2)])
        self.assertTrue(all(r.family_id == fam.pk for r in
                            Reminder.objects.filter(type='wedding')))


class EventLabelsAreOneSourceTests(TestCase):
    """Voqea nomi hamma bo'limda bir xil — manba modeldagi TYPE_CHOICES."""

    def test_types_endpoint_lists_manual_events(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        c = APIClient()
        c.force_authenticate(User.objects.create_user('turlar', password='x'))
        res = c.get('/api/persons/reminders/types/')
        self.assertEqual(res.status_code, 200)
        rows = {r['value']: r for r in res.json()}

        # Maktab va oliygoh alohida turlar — chalkashmasin
        self.assertEqual(rows['school_start']['label'], 'Maktabga borgan')
        self.assertEqual(rows['uni_start']['label'], "O'qishga kirgan")
        self.assertTrue(rows['school_start']['manual'])

        # Avtomatik turlar qo'lda tanlanmaydi
        for auto in ('birthday', 'death', 'wedding'):
            self.assertFalse(rows[auto]['manual'], auto)

        # Har birida ikonka va rang bor
        for r in res.json():
            self.assertTrue(r['icon'])
            self.assertTrue(r['color'].startswith('#'))

    def test_saved_event_label_matches_types_endpoint(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        from apps.users.models import User
        u = User.objects.create_user('nomchi', password='x', role='admin')
        p = Person.objects.create(first_name='Nom', last_name='Bir', gender='male')
        c = APIClient()
        c.force_authenticate(u)

        created = c.post('/api/persons/reminders/', {
            'person': p.id, 'type': 'school_start', 'date': '2022-09-02',
        }, format='json').json()

        types = {r['value']: r for r in c.get('/api/persons/reminders/types/').json()}
        detail = c.get(f'/api/persons/{p.id}/').json()
        shown = next(r for r in detail['reminders'] if r['type'] == 'school_start')

        # Uchala joy — yaratish javobi, turlar ro'yxati va shaxs kartasi — bir xil
        self.assertEqual(created['type_display'], types['school_start']['label'])
        self.assertEqual(shown['type_display'], types['school_start']['label'])
        self.assertEqual(shown['icon'], types['school_start']['icon'])


class VafotEtganYoshIzohiTests(TestCase):
    """
    Vafot etgan odam haqida "94 yosh bo'ladi" deb yozilmasin.

    Eslatmalarda tug'ilgan kun qoladi — xotira uchun kerak — lekin
    jumla shart maylda bo'lishi shart: "94 yosh bo'lar edi".
    """

    def setUp(self):
        from apps.persons.models import Person, Reminder
        import datetime

        self.tirik = Person.objects.create(
            first_name='Tirik', last_name='Odam', gender='male',
            birth_date=datetime.date(1990, 2, 15),
        )
        self.olik = Person.objects.create(
            first_name='Vafot', last_name='Etgan', gender='male',
            birth_date=datetime.date(1932, 2, 15),
            death_date=datetime.date(2010, 6, 10),
        )
        # Sanasi noma'lum, lekin vafot etgani belgilangan
        self.olik_sanasiz = Person.objects.create(
            first_name='Sanasiz', last_name='Vafot', gender='female',
            birth_date=datetime.date(1940, 2, 15),
            deceased=True,
        )

        # AutoCreateRemindersView tug'ilgan sanasi bor HAMMA odamga —
        # vafot etganlarga ham — 'birthday' eslatmasi yasaydi. Haqiqiy
        # bazada ham shunday, shuning uchun bu yerda ham shunday qilamiz:
        # aks holda test vafot etganlar umuman ro'yxatga tushmaydigan
        # boshqa yo'ldan ketib qolardi.
        for p in (self.tirik, self.olik, self.olik_sanasiz):
            Reminder.objects.create(
                person=p, type='birthday', date=p.birth_date,
                note=f"{p.full_name}ning tug'ilgan kuni", is_active=True,
            )

    def _izohlar(self):
        from asgiref.sync import async_to_sync
        from apps.persons.services import collect_reminders
        items = async_to_sync(collect_reminders)('all')
        return {
            it['person_id']: it['note']
            for it in items if it['type'] == 'birthday'
        }

    def test_tirik_odamga_kelasi_zamon(self):
        izoh = self._izohlar().get(self.tirik.id)
        self.assertIsNotNone(izoh, 'tirik odam eslatmalarda bo\'lishi kerak')
        self.assertIn("yosh bo'ladi", izoh)
        self.assertNotIn("bo'lar edi", izoh)

    def test_vafot_etganga_shart_mayl(self):
        izoh = self._izohlar().get(self.olik.id)
        self.assertIsNotNone(izoh, 'vafot etgan odamning tug\'ilgan kuni qolishi kerak')
        self.assertIn("bo'lar edi", izoh)

    def test_sanasiz_vafot_etgan_ham_tirikdek_korinmasin(self):
        """death_date yo'q, faqat deceased bayrog'i bor."""
        izoh = self._izohlar().get(self.olik_sanasiz.id)
        self.assertIsNotNone(izoh)
        self.assertIn("bo'lar edi", izoh,
                      f"vafot etgan odam uchun noto'g'ri jumla: {izoh}")


class YoshHisobiTests(TestCase):
    """
    Yosh kalendar bo'yicha hisoblanishi kerak.

    Ilgari `(oxiri - boshi).days // 365` yozilgan edi: kabisa kunlari
    tufayli tug'ilgan kundan oldin yosh bir yil ko'p chiqardi.
    """

    def test_tugilgan_kunida_toliq_yosh(self):
        from datetime import date
        from .yosh import yosh_hisobla
        self.assertEqual(yosh_hisobla(date(1930, 1, 1), date(2000, 1, 1)), 70)

    def test_tugilgan_kundan_bir_kun_oldin_yosh_oshmaydi(self):
        from datetime import date
        from .yosh import yosh_hisobla
        # Eski formula bu yerda 5 qaytarardi
        self.assertEqual(yosh_hisobla(date(1900, 1, 1), date(1904, 12, 31)), 4)
        self.assertEqual(yosh_hisobla(date(1900, 1, 1), date(1905, 1, 1)), 5)

    def test_kabisa_29_fevral(self):
        from datetime import date
        from .yosh import yosh_hisobla
        self.assertEqual(yosh_hisobla(date(2000, 2, 29), date(2024, 2, 28)), 23)
        self.assertEqual(yosh_hisobla(date(2000, 2, 29), date(2024, 2, 29)), 24)

    def test_sana_yoq_bolsa_none(self):
        from datetime import date
        from .yosh import yosh_hisobla
        self.assertIsNone(yosh_hisobla(None, date(2000, 1, 1)))
        self.assertIsNone(yosh_hisobla(date(2000, 1, 1), None))

    def test_person_age_vafot_sanasigacha(self):
        from datetime import date
        from apps.persons.models import Person
        p = Person.objects.create(
            first_name='Yoshli', last_name='Sinovov', gender='male',
            birth_date=date(1930, 1, 1), death_date=date(2000, 1, 1),
        )
        self.assertEqual(p.age, 70)


class SanaQoidalariTests(TestCase):
    """
    Sana qoidalari: ilgari faqat botning suhbat oqimida bor edi,
    API da umuman yo'q edi. Veb orqali kelajakda tug'ilgan yoki
    tug'ilishidan oldin vafot etgan odam saqlanardi — `age` manfiy
    chiqardi ("-64 yosh").
    """

    def test_kelajakdagi_tugilgan_sana_rad_etiladi(self):
        from datetime import date
        from apps.persons.sanalar import sana_xatolari
        x = sana_xatolari(date(2090, 1, 1), None, bugun=date(2026, 6, 15))
        self.assertIn('birth_date', x)

    def test_kelajakdagi_vafot_sanasi_rad_etiladi(self):
        from datetime import date
        from apps.persons.sanalar import sana_xatolari
        x = sana_xatolari(date(1990, 1, 1), date(2090, 1, 1), bugun=date(2026, 6, 15))
        self.assertIn('death_date', x)

    def test_tugilishidan_oldin_vafot_rad_etiladi(self):
        from datetime import date
        from apps.persons.sanalar import sana_xatolari
        x = sana_xatolari(date(1990, 1, 1), date(1950, 1, 1), bugun=date(2026, 6, 15))
        self.assertIn('death_date', x)

    def test_bir_kunda_tugilib_vafot_etish_mumkin(self):
        """
        Chaqaloq o'lishi — bo'ladigan holat. Botda `<=` turgani
        uchun bunday yozuvni kiritib bo'lmasdi.
        """
        from datetime import date
        from apps.persons.sanalar import sana_xatolari
        x = sana_xatolari(date(1950, 3, 2), date(1950, 3, 2), bugun=date(2026, 6, 15))
        self.assertEqual(x, {})

    def test_togri_sanalar_otadi(self):
        from datetime import date
        from apps.persons.sanalar import sana_xatolari
        self.assertEqual(
            sana_xatolari(date(1930, 1, 1), date(2000, 5, 6), bugun=date(2026, 6, 15)), {})
        self.assertEqual(sana_xatolari(None, None, bugun=date(2026, 6, 15)), {})
        self.assertEqual(sana_xatolari(date(1930, 1, 1), None, bugun=date(2026, 6, 15)), {})

    def test_bugun_tugilgan_chaqaloq_otadi(self):
        from datetime import date
        from apps.persons.sanalar import sana_xatolari
        bugun = date(2026, 6, 15)
        self.assertEqual(sana_xatolari(bugun, None, bugun=bugun), {})


class SanaSerializerTests(TestCase):
    """Qoida serializer orqali ham ishlashi kerak — API ning o'zi."""

    def _serializer(self, **q):
        from apps.persons.serializers import PersonSerializer
        asos = {'first_name': 'Sinov', 'last_name': 'Sanaev',
                'gender': 'male', 'child_number': 1}
        asos.update(q)
        return PersonSerializer(data=asos)

    def test_api_kelajak_sanani_qabul_qilmaydi(self):
        s = self._serializer(birth_date='2090-01-01')
        self.assertFalse(s.is_valid(), 'kelajak sana rad etilishi kerak')
        self.assertIn('birth_date', s.errors)

    def test_api_teskari_sanalarni_qabul_qilmaydi(self):
        s = self._serializer(birth_date='1990-01-01', death_date='1950-01-01')
        self.assertFalse(s.is_valid())
        self.assertIn('death_date', s.errors)

    def test_api_togri_sanalarni_qabul_qiladi(self):
        s = self._serializer(birth_date='1930-01-01', death_date='2000-01-01')
        self.assertTrue(s.is_valid(), s.errors)

    def test_tahrirlashda_bazadagi_ikkinchi_sana_hisobga_olinadi(self):
        """
        Faqat vafot sanasi yuborilsa, tug'ilgan sana bazadan
        olinishi kerak — aks holda tekshiruv chetlab o'tiladi.
        """
        from apps.persons.models import Person
        from apps.persons.serializers import PersonSerializer
        from datetime import date

        p = Person.objects.create(first_name='Bor', last_name='Odam',
                                  gender='male', birth_date=date(1990, 1, 1))
        s = PersonSerializer(p, data={'death_date': '1950-01-01'}, partial=True)
        self.assertFalse(s.is_valid(), 'tug\'ilgan sana bazadan olinishi kerak')
        self.assertIn('death_date', s.errors)


class ApiLoginsizOchiqEmasTests(TestCase):
    """
    Shajara ma'lumoti loginsiz ko'rinmasligi kerak.

    Ilgari DRF sozlamasi `IsAuthenticatedOrReadOnly` edi va
    `GET /api/persons/` hech qanday parolsiz butun oilaning ismi,
    tug'ilgan sanasi va telefon raqamini qaytarardi.
    """

    def setUp(self):
        from apps.persons.models import Person
        self.p = Person.objects.create(
            first_name='Ochiq', last_name='Emas', gender='male',
            phone='+998900000000',
        )

    def test_royxat_401(self):
        from rest_framework.test import APIClient
        self.assertEqual(APIClient().get('/api/persons/').status_code, 401)

    def test_boshqa_bolimlar_ham_yopiq(self):
        from rest_framework.test import APIClient
        c = APIClient()
        for manzil in ('/api/persons/tree/', '/api/persons/statistics/',
                       '/api/persons/birthdays/', '/api/persons/reminders/types/',
                       f'/api/persons/{self.p.pk}/'):
            self.assertEqual(c.get(manzil).status_code, 401, manzil)

    def test_ommaviy_profil_ochiq_qoladi(self):
        """`/p/<slug>` havolasi qasddan ochiq — u bilan baham ko'riladi."""
        from rest_framework.test import APIClient
        self.p.refresh_from_db()
        res = APIClient().get(f'/api/persons/public/{self.p.slug}/')
        self.assertEqual(res.status_code, 200)

    def test_azo_oqiydi_lekin_tahrirlamaydi(self):
        """Oddiy a'zo ko'radi; o'zgartirish faqat moderator/adminda."""
        from rest_framework.test import APIClient
        from apps.users.models import User

        oddiy = User.objects.create_user('azo', password='x', role='user')
        c = APIClient()
        c.force_authenticate(oddiy)
        self.assertEqual(c.get('/api/persons/').status_code, 200)
        self.assertEqual(
            c.patch(f'/api/persons/{self.p.pk}/', {'first_name': 'Buzdim'},
                    format='json').status_code, 403)
        self.assertEqual(
            c.post('/api/persons/', {'first_name': 'Yangi', 'last_name': 'Odam',
                                     'gender': 'male'}, format='json').status_code, 403)

        mod = User.objects.create_user('mod_tahrir', password='x', role='moderator')
        c.force_authenticate(mod)
        self.assertEqual(
            c.patch(f'/api/persons/{self.p.pk}/', {'first_name': 'Tuzatdim'},
                    format='json').status_code, 200)

    def test_ai_tushuntirish_loginsiz_ishlamaydi(self):
        """AI chaqiruvi pullik — begona odam kvotani yoqib yubormasin."""
        from rest_framework.test import APIClient
        res = APIClient().post('/api/persons/ai/explain/', {'name_a': 'A'},
                               format='json')
        self.assertEqual(res.status_code, 401)

    def test_cron_kaliti_bosh_bolsa_yopiq(self):
        from rest_framework.test import APIClient
        with self.settings(CRON_SECRET=''):
            res = APIClient().post('/api/persons/cron/push-birthdays/', {},
                                   format='json')
        self.assertEqual(res.status_code, 503)


class TelegramAdminTiklashTests(TestCase):
    """Bo'sh bazada /start bosilgan bo'lsa ham bot admini tiklanadi."""

    def _zahira(self):
        from apps.bot.models import BotInvite, TelegramUser
        from apps.persons.backup import build_backup_zip
        from apps.users.models import User
        from django.utils import timezone
        u = User.objects.create_user('tg_admin', password='x', role='admin')
        t = TelegramUser.objects.create(telegram_id=777, full_name='Admin', user=u,
                                        status='approved', approved_at=timezone.now())
        BotInvite.objects.create(token='abc', created_by=t, expires_at=timezone.now())
        raw, _ = build_backup_zip()
        pk = t.pk
        TelegramUser.objects.all().delete()
        User.objects.all().delete()
        return raw, pk

    def _tikla(self, raw, mode='merge'):
        import io as _io
        from apps.persons.backup import restore_backup_zip
        restore_backup_zip(_io.BytesIO(raw), mode=mode)

    def test_kutilayotgan_yozuv_tasdiqlanadi(self):
        from apps.bot.models import BotInvite, TelegramUser
        from apps.persons.backup import _admin_chat_ids
        from apps.users.models import User
        for mode in ('merge', 'replace'):
            with self.subTest(mode=mode):
                TelegramUser.objects.all().delete()
                User.objects.all().delete()
                raw, pk = self._zahira()
                yangi = TelegramUser.objects.create(pk=pk + 5, telegram_id=777, awaiting_name=True)
                self._tikla(raw, mode)
                self.assertEqual(_admin_chat_ids(), [777])
                self.assertEqual(BotInvite.objects.get(token='abc').created_by_id, yangi.pk)

    def test_band_id_adminni_tashlab_yubormaydi(self):
        from apps.bot.models import TelegramUser
        from apps.persons.backup import _admin_chat_ids
        raw, pk = self._zahira()
        TelegramUser.objects.create(pk=pk, telegram_id=111, full_name='Begona')
        self._tikla(raw)
        self.assertEqual(_admin_chat_ids(), [777])
        self.assertEqual(TelegramUser.objects.get(telegram_id=111).status, 'pending')

    def test_rad_etilgan_yozuv_tiklash_bilan_tasdiqlanmaydi(self):
        from apps.bot.models import TelegramUser
        raw, _ = self._zahira()
        TelegramUser.objects.create(telegram_id=777, status='rejected')
        self._tikla(raw)
        self.assertEqual(TelegramUser.objects.get(telegram_id=777).status, 'rejected')


class BirinchiSakkiztaTuzatishTests(TestCase):
    """Tahlilda topilgan teshiklar qayta ochilib qolmasin."""

    def setUp(self):
        from django.core.cache import cache
        from apps.persons.models import Family, Person
        from apps.users.models import User
        cache.clear()
        self.admin = User.objects.create_user('bosh', password='x', role='admin')
        self.azo = User.objects.create_user('azo', password='x', role='user')
        self.ota = Person.objects.create(first_name='Ota', last_name='T', gender='male', created_by=self.admin)
        self.ona = Person.objects.create(first_name='Ona', last_name='T', gender='female')
        self.bola = Person.objects.create(first_name='Bola', last_name='T', gender='male',
                                          father=self.ota, mother=self.ona, created_by=self.azo)
        Family.objects.create(husband=self.ota, wife=self.ona)

    def _c(self, user=None):
        from rest_framework.test import APIClient
        c = APIClient()
        if user:
            c.force_authenticate(user)
        return c

    def test_ommaviy_sahifa_taxmin_qilinmaydi_va_qarindoshni_bermaydi(self):
        self.assertRegex(self.ota.slug, r'^[0-9a-f]{32}$')
        self.assertEqual(self._c().get('/api/persons/public/t-ota/').status_code, 404)
        res = self._c().get(f'/api/persons/public/{self.ota.slug}/')
        self.assertEqual(res.status_code, 200)
        self.assertNotIn('relatives', res.json())

    def test_eski_zahira_taxminiy_slugni_qaytarmaydi(self):
        import io as _io
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        from apps.persons.models import Person
        Person.objects.filter(pk=self.ota.pk).update(slug='t-ota')
        raw, _ = build_backup_zip()
        restore_backup_zip(_io.BytesIO(raw), mode='replace')
        self.assertRegex(Person.objects.get(pk=self.ota.pk).slug, r'^[0-9a-f]{32}$')
        self.assertEqual(Person.objects.get(pk=self.bola.pk).slug, self.bola.slug)

    def test_havola_butun_shajarani_eskirgan_token_bilan_ham_ochadi(self):
        token = self._c(self.azo).post('/api/persons/share/', {}, format='json').json()['token']
        c = self._c()
        c.credentials(HTTP_AUTHORIZATION='Bearer eskirgan')
        with self.assertNumQueries(5):
            res = c.get(f'/api/persons/share/{token}/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['total'], 3)

    def test_havola_muddati_tekshiriladi(self):
        for kun in ('abc', 0, 100000):
            res = self._c(self.azo).post('/api/persons/share/', {'days': kun}, format='json')
            self.assertEqual(res.status_code, 400, kun)

    def test_eslatmani_faqat_tahrirchi_ozgartiradi(self):
        from apps.persons.models import Reminder
        r = Reminder.objects.create(person=self.ota, type='birthday', date='2000-01-01')
        yol = f'/api/persons/reminders/{r.pk}/'
        self.assertEqual(self._c(self.azo).get(yol).status_code, 200)
        self.assertEqual(self._c(self.azo).delete(yol).status_code, 403)
        self.assertEqual(self._c(self.azo).post('/api/persons/reminders/', {}, format='json').status_code, 403)
        self.assertEqual(self._c(self.admin).delete(yol).status_code, 204)

    def test_birovning_profili_egallanmaydi(self):
        yol, tana = '/api/persons/my-profile/', {'person_id': self.ota.pk}
        # Oddiy a'zoning tanlovi — faqat so'rov, bog'lanish emas
        res = self._c(self.azo).post(yol, tana, format='json')
        self.assertTrue(res.data['kutilmoqda'])
        self.ota.refresh_from_db()
        self.assertIsNone(self.ota.linked_user)
        self.ota.linked_user = self.azo
        self.ota.save()
        self.assertEqual(self._c(self.admin).post(yol, tana, format='json').status_code, 409)
        self.assertEqual(self._c(self.azo).post(yol, {}, format='json').status_code, 200)

    def test_csv_eksport_va_qayta_import(self):
        import csv
        from django.core.files.uploadedfile import SimpleUploadedFile
        res = self._c(self.admin).get('/api/persons/export/csv/')
        self.assertEqual(res.status_code, 200)
        qatorlar = {r['ism']: r for r in csv.DictReader(res.content.decode('utf-8-sig').splitlines())}
        self.assertEqual(qatorlar['Ota']['juft_id'], str(self.ona.pk))
        self.assertEqual(qatorlar['Bola']['juft_id'], '')
        res = self._c(self.admin).post('/api/persons/import/csv/',
                                       {'file': SimpleUploadedFile('x.csv', res.content)})
        self.assertEqual(res.json()['errors'], [])
        self.assertEqual(res.json()['updated'], 3)


class ToqqizdanOnSakkizgachaTests(TestCase):
    """Zahira, admin kirishi va AI bo'yicha tuzatishlar qaytib buzilmasin."""

    def setUp(self):
        from django.core.cache import cache
        from apps.persons.models import Person
        from apps.users.models import User
        cache.clear()
        self.admin = User.objects.create_user('bosh', password='Sinov-1', role='admin')
        self.p = Person.objects.create(first_name='Karim', last_name='Tohirov', gender='male',
                                       created_by=self.admin)

    def test_telegram_zahirasida_parol_xeshi_yoq(self):
        import zipfile
        from apps.persons import backup
        from apps.users.models import User
        with patch.object(backup, '_admin_chat_ids', return_value=[1]), \
                patch.object(backup, 'send_to_telegram', return_value=1) as yubor:
            self.assertTrue(backup.run_backup('manual').ok)
        zp = yubor.call_args.args[0]
        matn = zipfile.ZipFile(io.BytesIO(zp)).read('data.json').decode()
        self.assertIn('"bosh"', matn)
        self.assertNotIn(self.admin.password, matn)

        # Mavjud hisob paroli saqlanadi, yangi yaratilgani parolsiz bo'ladi
        backup.restore_backup_zip(io.BytesIO(zp), mode='merge')
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.check_password('Sinov-1'))
        User.objects.filter(pk=self.admin.pk).delete()
        backup.restore_backup_zip(io.BytesIO(zp), mode='merge')
        self.assertFalse(User.objects.get(username='bosh').has_usable_password())

    def test_katta_zahira_rasmlarsiz_yuboriladi(self):
        from apps.persons import backup
        with patch.object(backup, '_admin_chat_ids', return_value=[1]), \
                patch.object(backup, 'MAX_TELEGRAM_HAJMI', 1), \
                patch.object(backup, 'send_to_telegram', return_value=1) as yubor:
            backup.run_backup('manual')
        self.assertIn("Rasmlar sig'madi", yubor.call_args.args[3])

    def test_django_admin_paroli_cheksiz_terilmaydi(self):
        from django.http import HttpResponse
        # Sahifaning o'zi collectstatic manifestini talab qiladi — testda kerak emas
        with patch('django.contrib.admin.site.login', side_effect=lambda *a, **k: HttpResponse()):
            def urin(ip):
                return self.client.post('/django-admin/login/', {'username': 'a', 'password': 'b'},
                                        HTTP_CF_CONNECTING_IP=ip).status_code
            kodlar = [urin('9.9.9.9') for _ in range(11)]
            self.assertEqual((kodlar[9], kodlar[10]), (200, 429))
            self.assertEqual(urin('8.8.8.8'), 200)

    def test_ai_boshqa_odam_qoshgan_shaxsni_ham_topadi(self):
        from rest_framework.test import APIClient
        from apps.users.models import User
        c = APIClient()
        c.force_authenticate(User.objects.create_user('azo', password='x'))
        r = c.post('/api/persons/ai/chat/', {'message': 'Karim Tohirov haqida'}, format='json')
        self.assertEqual(r.json()['source'], 'db_direct')

    def test_ai_modellari_vaqt_tugagach_toxtaydi(self):
        from apps.persons.views_pkg import ai
        with patch.object(ai, 'AI_JAMI', -1):
            self.assertEqual(list(ai._vaqt_ichida(['a', 'b', 'c'])), ['a'])

    def test_ism_ozgarsa_avtomatik_eslatma_izohi_yangilanadi(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Family, Person, Reminder
        from apps.persons.services import sync_family_reminders
        ayol = Person.objects.create(first_name='Lola', last_name='Tohirova', gender='female')
        sync_family_reminders(Family.objects.create(
            husband=self.p, wife=ayol, wedding_date=datetime.date(2000, 1, 1)))
        c = APIClient()
        c.force_authenticate(self.admin)
        url = f'/api/persons/{self.p.id}/'
        c.patch(url, {'birth_date': '1975-01-01', 'death_date': '2020-01-01'}, format='json')
        qolda = Reminder.objects.create(person=self.p, type='other', date=datetime.date(2001, 1, 1),
                                        note="Tohirov Karim haqida qo'lda yozilgan")
        self.assertEqual(c.patch(url, {'first_name': 'Karimjon'}, format='json').status_code, 200)
        self.assertEqual(
            set(Reminder.objects.exclude(pk=qolda.pk).values_list('person_id', 'note')),
            {(self.p.id, "Tohirov Karimjonning tug'ilgan kuni"),
             (self.p.id, 'Tohirov Karimjon vafot etgan sana'),
             (self.p.id, "To'y — Tohirova Lola"),
             (ayol.id, "To'y — Tohirov Karimjon")})
        qolda.refresh_from_db()
        self.assertEqual(qolda.note, "Tohirov Karim haqida qo'lda yozilgan")


class SanaOlibTashlansaTests(TestCase):
    """Sana o'chirilsa eslatmasi ham ketadi — tirik odam "vafot etgan" bo'lib qolmasin."""

    def setUp(self):
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        from apps.users.models import User
        self.c = APIClient()
        self.c.force_authenticate(User.objects.create_user('sana_admin', password='x', role='admin'))
        self.p = Person.objects.create(first_name='Karim', last_name='Tohirov', gender='male')
        self.url = f'/api/persons/{self.p.id}/'

    def _patch(self, fmt='json', **q):
        res = self.c.patch(self.url, q, format=fmt)
        self.assertEqual(res.status_code, 200, res.content)

    def _turlar(self, **q):
        from apps.persons.models import Reminder
        return sorted(Reminder.objects.filter(person=self.p, **q).values_list('type', flat=True))

    def test_vafot_sanasi_ochirilsa(self):
        self._patch(birth_date='1975-01-01', death_date='2020-01-01', deceased=True)
        self._patch(death_date=None, deceased=False)
        self.assertEqual(self._turlar(), ['birthday'])
        self.p.refresh_from_db()
        self.assertFalse(self.p.is_deceased)
        self._patch(birth_date=None)
        self.assertEqual(self._turlar(), [])
        self._patch(birth_date='1976-02-02')
        self.assertEqual(self._turlar(is_active=True), ['birthday'])

    def test_qolda_qoyilgan_boshqa_sanaga_tegilmaydi(self):
        from apps.persons.models import Reminder
        self._patch(death_date='2020-01-01', deceased=True)
        Reminder.objects.create(person=self.p, type='death', date=datetime.date(2019, 5, 5),
                                note="qo'lda yozilgan")
        self.p.refresh_from_db()
        self.p.death_date = None
        self.p.save()
        self.assertEqual(list(Reminder.objects.values_list('note', flat=True)), ["qo'lda yozilgan"])

    def test_rasm_bilan_saqlanganda_ham_sana_ochadi(self):
        """Rasmli forma multipart yuboradi: bo'sh satr null bo'lishi kerak."""
        self._patch(birth_date='1975-01-01', death_date='2020-01-01', deceased=True, child_number=2)
        self._patch(fmt='multipart', birth_date='', death_date='', deceased='false', child_number='')
        self.p.refresh_from_db()
        self.assertEqual((self.p.birth_date, self.p.death_date, self.p.deceased, self.p.child_number),
                         (None, None, False, None))
        self.assertEqual(self._turlar(), [])

    def test_eski_qoldiqlar_faolsizlanadi_va_sana_bilan_qaytadi(self):
        import importlib
        from django.apps import apps as django_apps
        from apps.persons.models import Reminder
        qoldiq = Reminder.objects.create(person=self.p, type='death', date=datetime.date(2020, 1, 1),
                                         note='Tohirov Karim vafot etgan sana')
        qolda = Reminder.objects.create(person=self.p, type='birthday', date=datetime.date(1975, 1, 1),
                                        note="taxminiy sana")
        importlib.import_module('apps.persons.migrations.0020_eskirgan_eslatmalar') \
            .eskirganini_ochir(django_apps, None)
        qoldiq.refresh_from_db(); qolda.refresh_from_db()
        self.assertEqual((qoldiq.is_active, qolda.is_active), (False, True))
        self._patch(death_date='2021-01-01', deceased=True)
        qoldiq.refresh_from_db()
        self.assertEqual((qoldiq.is_active, str(qoldiq.date)), (True, '2021-01-01'))


@override_settings(IMAGEKIT_PRIVATE_KEY='maxfiy', IMAGEKIT_PUBLIC_KEY='ochiq',
                   IMAGEKIT_URL_ENDPOINT='https://ik.example/x')
class ImageKitYuklashTests(TestCase):
    """
    Rasm haqiqiy HTTP orqali (requests + urllib3) mahalliy serverga ketadi.

    `requests.post` ni butunlay almashtirsak, kutubxona yangilanganda
    multipart yoki autentifikatsiya buzilganini test sezmasdi.
    """

    def setUp(self):
        import io, threading
        from http.server import BaseHTTPRequestHandler, HTTPServer
        import requests
        from PIL import Image
        from apps.persons.models import Person

        self.kelgan = kelgan = []

        class Qabul(BaseHTTPRequestHandler):
            def do_POST(self):
                tana = self.rfile.read(int(self.headers['Content-Length']))
                kelgan.append((dict(self.headers), tana))
                javob = b'{"url": "https://ik.example/x/yangi.jpg"}'
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(javob)))
                self.end_headers()
                self.wfile.write(javob)

            def log_message(self, *a):
                pass

        server = HTTPServer(('127.0.0.1', 0), Qabul)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

        asl = requests.post
        manzil = f'http://127.0.0.1:{server.server_port}/'

        def mahalliy(url, **q):
            self.assertEqual(url, 'https://upload.imagekit.io/api/v1/files/upload')
            return asl(manzil, **q)
        p = patch('requests.post', side_effect=mahalliy)
        p.start()
        self.addCleanup(p.stop)

        buf = io.BytesIO()
        Image.new('RGB', (1600, 1200), 'red').save(buf, 'PNG')
        self.rasm = buf.getvalue()
        self.person = Person.objects.create(first_name='Rasm', last_name='Sinov', gender='male')

    def _tekshir(self):
        import base64, io
        from PIL import Image
        self.assertEqual(len(self.kelgan), 1)
        sarlavha, tana = self.kelgan[0]
        self.assertEqual(sarlavha['Authorization'],
                         'Basic ' + base64.b64encode(b'maxfiy:').decode())
        self.assertIn('multipart/form-data', sarlavha['Content-Type'])
        self.assertIn(b'/shajara/photos/', tana)
        self.assertIn(f'person_{self.person.pk}.jpg'.encode(), tana)
        with Image.open(io.BytesIO(tana[tana.index(b'\xff\xd8\xff'):])) as img:
            img.load()
            self.assertEqual((img.format, img.size), ('JPEG', (800, 600)))
        self.person.refresh_from_db()
        self.assertEqual(self.person.photo_url, 'https://ik.example/x/yangi.jpg')

    def test_saytdan_yuklash(self):
        import io
        from unittest.mock import MagicMock
        from apps.persons.models import Person
        from apps.persons.views_pkg.persons import _imagekit_upload_now
        soxta = MagicMock(pk=self.person.pk)
        soxta.photo.open.return_value = io.BytesIO(self.rasm)
        haqiqiy = Person.objects.filter

        def filtr(*a, **q):
            natija = haqiqiy(*a, **q)
            natija.first = lambda: soxta
            return natija
        with patch('django.db.close_old_connections'), \
             patch.object(Person.objects, 'filter', side_effect=filtr):
            _imagekit_upload_now(self.person.pk)
        self._tekshir()

    def test_botdan_yuklash(self):
        from unittest.mock import AsyncMock
        from asgiref.sync import async_to_sync
        from apps.persons.models import Person
        from apps.bot.photo_utils import upload_tg_photo_to_imagekit

        async def yukla(buf):
            buf.write(self.rasm)
        bot = AsyncMock()
        bot.get_file.return_value.download_to_memory = yukla
        url = async_to_sync(upload_tg_photo_to_imagekit)(bot, 'fayl', self.person.pk)
        Person.objects.filter(pk=self.person.pk).update(photo_url=url)
        self._tekshir()


class VafotSanasizTests(TestCase):
    """
    Vafot etgani belgilangan, lekin sanasi noma'lum shaxs.

    Faqat death_date ga qaraydigan joylar uni tirik deb hisoblardi:
    ro'yxatda belgisi chiqmas, tug'ilgan kuniga tabrik yuborilardi.
    """

    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from rest_framework.test import APIClient
        from apps.persons.models import Person
        bugun = timezone.localdate()
        tugilgan = datetime.date(1960, bugun.month, min(bugun.day, 28))
        self.ota = Person.objects.create(
            last_name='Sinov', first_name='Marhum', gender='male', child_number=1,
            birth_date=tugilgan, deceased=True)
        self.bola = Person.objects.create(
            last_name='Sinov', first_name='Farzand', gender='male', child_number=1,
            father=self.ota, deceased=True)
        user = get_user_model().objects.create_user('sinovchi', password='sinov-parol-1')
        self.client = APIClient()
        self.client.force_authenticate(user)

    def test_yosh_toqib_chiqarilmaydi(self):
        self.assertIsNone(self.ota.age)

    def test_royxatda_belgi_va_ism_alohida_keladi(self):
        r = self.client.get('/api/persons/', {'page_size': 100}).json()
        qator = {p['id']: p for p in (r if isinstance(r, list) else r['results'])}[self.ota.id]
        self.assertTrue(qator['deceased'])
        self.assertEqual((qator['last_name'], qator['first_name']), ('Sinov', 'Marhum'))

    def test_profildagi_farzandda_belgi_bor(self):
        r = self.client.get(f'/api/persons/{self.ota.id}/').json()
        self.assertTrue(r['children'][0]['deceased'])

    def test_tugilgan_kuniga_tabrik_yuborilmaydi(self):
        r = self.client.post('/api/persons/push/send-birthdays/', {'days': 7}, format='json')
        self.assertEqual(r.json()['upcoming'], [])

    def test_botdagi_filtr(self):
        from asgiref.sync import async_to_sync
        from apps.bot.handlers.utils import load_persons
        self.assertEqual(async_to_sync(load_persons)(alive='yes'), [])
        # Qidiruvsiz ham ishlashi kerak
        marhum = async_to_sync(load_persons)(alive='no')
        self.assertEqual({p['id'] for p in marhum}, {self.ota.id, self.bola.id})
        self.assertFalse(any(p['is_alive'] for p in marhum))


class TakrorYaratishTests(TestCase):
    """"Saqlash" ikki marta bosilsa, bazada bitta shaxs va bitta oila bo'lsin."""

    def setUp(self):
        from apps.persons.models import Person
        from apps.users.models import User
        from rest_framework.test import APIClient
        self.u = User.objects.create_user('takrorchi', password='x', role='admin')
        self.er = Person.objects.create(first_name='Er', last_name='Oila', gender='male')
        self.c = APIClient()
        self.c.force_authenticate(self.u)
        self.odam = {'first_name': 'Yangi', 'last_name': 'Kelin', 'gender': 'female', 'child_number': 2}

    def _post(self, **q):
        return self.c.post('/api/persons/', {**self.odam, **q}, format='json')

    def test_bir_xil_sorov_bitta_shaxs(self):
        from apps.persons.models import AuditLog, Person
        a, b = self._post(), self._post()
        self.assertEqual((a.status_code, b.status_code), (201, 201), b.content[:300])
        self.assertEqual(a.json()['id'], b.json()['id'])
        self.assertEqual(Person.objects.filter(first_name='Yangi').count(), 1)
        self.assertEqual(AuditLog.objects.filter(action='create').count(), 1)

    def test_farqli_shaxs_alohida_yoziladi(self):
        ids = {self._post().json()['id'], self._post(child_number=3).json()['id'],
               self._post(father=self.er.id).json()['id'], self._post(birth_date='1990-01-01').json()['id']}
        self.assertEqual(len(ids), 4)

    def test_keyinroq_kiritilgan_adash_alohida_yoziladi(self):
        from apps.persons.models import Person
        from django.utils import timezone
        birinchi = self._post().json()['id']
        Person.objects.filter(pk=birinchi).update(
            created_at=timezone.now() - datetime.timedelta(minutes=5))
        self.assertNotEqual(self._post().json()['id'], birinchi)

    def test_bitta_juftga_ikkinchi_oila_yozilmaydi(self):
        from django.db import IntegrityError, transaction
        from apps.persons.models import Family
        xotin_id = self._post().json()['id']
        oila = {'husband': self.er.id, 'wife': xotin_id}
        self.assertEqual(self.c.post('/api/persons/families/', oila, format='json').status_code, 201)
        # Tekshiruvdan ikkalasi ham o'tib ketgan holat: baza to'xtatadi, javob esa 400
        with patch('apps.persons.serializers.FamilySerializer.validate', side_effect=lambda d: d):
            res = self.c.post('/api/persons/families/', oila, format='json')
        self.assertEqual(res.status_code, 400, res.content[:300])
        with self.assertRaises(IntegrityError), transaction.atomic():
            Family.objects.create(husband_id=self.er.id, wife_id=xotin_id)
        self.assertEqual(Family.objects.count(), 1)


class TakrorOilaMigratsiyasiTests(TransactionTestCase):
    """0021: takror oilalar bitta bo'ladi, to'y sanasi va eslatmasi yo'qolmaydi."""

    def test_birlashtiradi(self):
        from django.db import connection
        from django.db.migrations.executor import MigrationExecutor
        oldin, keyin = [('persons', '0020_eskirgan_eslatmalar')], [('persons', '0021_family_juft_yagona')]
        MigrationExecutor(connection).migrate(oldin)
        try:
            apps = MigrationExecutor(connection).loader.project_state(oldin).apps
            Person, Family, Reminder = (apps.get_model('persons', m) for m in ('Person', 'Family', 'Reminder'))
            er = Person.objects.create(first_name='Er', last_name='A', gender='male', slug='er-a')
            x1 = Person.objects.create(first_name='Bir', last_name='A', gender='female', slug='bir-a')
            x2 = Person.objects.create(first_name='Ikki', last_name='A', gender='female', slug='ikki-a')
            asosiy = Family.objects.create(husband=er, wife=x1)
            takror = Family.objects.create(husband=er, wife=x1, wedding_date=datetime.date(2001, 5, 6), note='izoh')
            Family.objects.create(husband=er, wife=x2)
            Reminder.objects.create(person=er, type='wedding', date=datetime.date(2001, 5, 6), family=takror)
        finally:
            MigrationExecutor(connection).migrate(keyin)
        from apps.persons.models import Family as F, Reminder as R
        self.assertEqual(F.objects.count(), 2)
        f = F.objects.get(pk=asosiy.pk)
        self.assertEqual((f.wedding_date, f.note), (datetime.date(2001, 5, 6), 'izoh'))
        self.assertEqual(R.objects.get().family_id, asosiy.pk)


class AiTushuntirishTests(TestCase):
    """Munosabat bo'limi: AI faqat gap tuzadi, ma'noni dastur belgilaydi."""

    URL = '/api/persons/ai/explain/'

    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.core.cache import cache
        from rest_framework.test import APIClient
        cache.clear()
        self.c = APIClient()
        self.c.force_authenticate(get_user_model().objects.create_user('ai_sinov', password='x'))
        # Nabira -> ota -> bobo -> boboning ukasi
        self.sorov = {
            'ab': 'akasining nabirasi', 'ba': 'otasining amakisi', 'ajdod': 3,
            'zanjir': [
                {'ism': 'Anvar', 'jins': 'male', 'dir': 'start'},
                {'ism': 'Botir', 'jins': 'male', 'dir': 'up'},
                {'ism': 'Davron', 'jins': 'male', 'dir': 'up'},
                {'ism': 'Eshmat', 'jins': 'male', 'dir': 'up'},
                {'ism': 'Farhod', 'jins': 'male', 'dir': 'down'},
            ],
        }

    def _javob(self, ai_matni):
        with self.settings(GEMINI_API_KEY='sinov'), patch(
                'apps.persons.views_pkg.ai._ai_call', return_value=(ai_matni, 'model')) as m:
            res = self.c.post(self.URL, self.sorov, format='json')
        self.assertEqual(res.status_code, 200)
        return res.data, m.call_args[0][0]

    def test_togri_javobga_ismlar_qoyiladi(self):
        data, sorov = self._javob(
            '**[B]** — [A] ning otasining amakisi. [O2] — [A]ning bobosi, [B] esa uning ukasi.')
        self.assertEqual(data['source'], 'model')
        self.assertEqual(
            data['text'],
            'Farhod — Anvarning otasining amakisi. Davron — Anvarning bobosi, Farhod esa uning ukasi.')
        # Tashqi xizmatga birorta ham ism ketmaydi
        for z in self.sorov['zanjir']:
            self.assertNotIn(z['ism'], sorov)

    def test_yaroqsiz_javob_ornida_dastur_matni(self):
        for yomon in (
            # Skrinshotdagi holat: xat, birinchi shaxs
            "Salom [B] aka! [A] bilan qarindosh ekanmiz. [B] — [A]ning otasining amakisi.",
            "[B] — [A]ning otasining amakisi, siz esa uning avlodisiz, bizning faxrimiz.",
            "[B] — [A]ning tog'asi.",                       # noto'g'ri qarindoshlik
            "[A] — [B]ning otasining amakisi.",             # teskari yo'nalish
            "[B] — [A]ning otasining amakisi. [O9] ham.",   # o'ylab topilgan odam
            "Ular uzoq qarindosh.", '',
        ):
            with self.subTest(yomon):
                data, _ = self._javob(yomon)
                self.assertEqual(data['source'], 'template')
                self.assertEqual(
                    data['text'],
                    'Farhod — Anvarning otasining amakisi. Anvar esa Farhodning akasining nabirasi. '
                    'Ularning eng yaqin umumiy ajdodi — Eshmat: Anvar undan 3 avlod, '
                    'Farhod esa 1 avlod keyin turadi.')

    def test_ai_kalitsiz_ham_ishlaydi(self):
        with self.settings(GEMINI_API_KEY='', GROQ_API_KEY=''):
            res = self.c.post(self.URL, {
                'ab': 'eri', 'ba': 'xotini', 'ajdod': None,
                'zanjir': [{'ism': 'Anvar', 'jins': 'male', 'dir': 'start'},
                           {'ism': 'Gulnora', 'jins': 'female', 'dir': 'spouse'}],
            }, format='json')
        self.assertEqual(res.data['text'], 'Gulnora — Anvarning xotini. Anvar esa Gulnoraning eri.')

    def test_notogri_sorov_400(self):
        from django.core.cache import cache
        for buzuq in ({}, {**self.sorov, 'zanjir': []}, {**self.sorov, 'ab': ''},
                      {**self.sorov, 'zanjir': ['x', 'y']},
                      {'name_a': 'A', 'name_b': 'B', 'relation_label': 'Jiyani'}):
            cache.clear()
            self.assertEqual(self.c.post(self.URL, buzuq, format='json').status_code, 400)
