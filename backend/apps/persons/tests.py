"""
persons app uchun unit testlar.
Ishga tushirish: python manage.py test apps.persons.tests
"""
import datetime
from django.test import TestCase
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
