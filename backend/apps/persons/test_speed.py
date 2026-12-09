"""Tiklash tezligi: baza bilan nechta muloqot bo'layotganini sanaymiz."""
import io, time
from django.db import connection
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext


class RestoreQueryCountTests(TransactionTestCase):
    reset_sequences = True

    def test_count_queries_for_many_rows(self):
        from apps.persons.backup import build_backup_zip, restore_backup_zip
        from apps.persons.models import AuditLog, Person
        from apps.users.models import User

        u = User.objects.create_user('oper', password='x', role='admin')
        people = [Person(first_name=f'A{i}', last_name='B', gender='male') for i in range(300)]
        Person.objects.bulk_create(people)
        AuditLog.objects.bulk_create([
            AuditLog(user=u, action='update', model_name='Person',
                     object_id=str(p.id), changes={})
            for p in Person.objects.all() for _ in range(9)
        ])
        jami = Person.objects.count() + AuditLog.objects.count()
        print(f"\nQatorlar: {jami}")

        raw, _m = build_backup_zip()
        AuditLog.objects.all().delete()
        Person.objects.all().delete()

        t0 = time.time()
        with CaptureQueriesContext(connection) as ctx:
            res = restore_backup_zip(io.BytesIO(raw), mode='replace')
        n = len(ctx)
        print(f"Baza so'rovlari: {n}")
        print(f"Bitta qatorga:   {n / jami:.2f} so'rov")
        print(f"Vaqt (lokal):    {time.time() - t0:.1f}s")
        print(f"Neon (30ms) da taxminan: {n * 0.03 / 60:.1f} daqiqa")
        self.assertGreaterEqual(res['rows_written'], jami)
        # qator boshiga 1 dan kam so'rov bo'lishi kerak
        self.assertLess(n / jami, 0.2, f"juda ko'p so'rov: {n / jami:.2f}/qator")
