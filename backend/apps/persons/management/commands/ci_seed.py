"""
CI uchun kichik namuna ma'lumot.

Smoke test sahifalarni haqiqiy ma'lumot bilan ochishi kerak: bo'sh
bazada ko'p komponent umuman chizilmaydi va xatoni yashirib qo'yadi
(masalan daraxt tugunlari, statistika diagrammalari).

Faqat CI da ishlatiladi. Parol argument orqali beriladi — kodda
hech qanday maxfiy qiymat turmaydi.
"""
import datetime

from django.core.management.base import BaseCommand

from apps.persons.models import Person
from apps.users.models import User


class Command(BaseCommand):
    help = "CI smoke test uchun namuna foydalanuvchi va shajara yaratadi"

    def add_arguments(self, parser):
        parser.add_argument('--username', default='ci_bot')
        parser.add_argument('--password', required=True)

    def handle(self, *args, **o):
        user, _ = User.objects.get_or_create(
            username=o['username'], defaults={'role': 'admin'})
        user.role = 'admin'
        user.is_active = True
        user.is_superuser = True
        user.set_password(o['password'])
        user.save()

        if Person.objects.exists():
            self.stdout.write("Shaxslar allaqachon bor — o'tkazib yuborildi")
            return

        # Uch avlod: daraxt, juftlik chizig'i va avlod yorliqlari chizilsin
        bobo = Person.objects.create(
            first_name='Bobo', last_name='Sinovov', gender='male',
            birth_date=datetime.date(1940, 3, 15),
            death_date=datetime.date(2015, 8, 1), child_number=1)
        buvi = Person.objects.create(
            first_name='Buvi', last_name='Sinovova', gender='female',
            birth_date=datetime.date(1945, 6, 20), child_number=1)
        ota = Person.objects.create(
            first_name='Ota', last_name='Sinovov', gender='male',
            birth_date=datetime.date(1970, 1, 5),
            father=bobo, mother=buvi, child_number=1)
        ona = Person.objects.create(
            first_name='Ona', last_name='Sinovova', gender='female',
            birth_date=datetime.date(1974, 11, 2), child_number=2)
        for i, nom in enumerate(['Birinchi', 'Ikkinchi', 'Uchinchi'], start=1):
            Person.objects.create(
                first_name=nom, last_name='Sinovov', gender='male',
                birth_date=datetime.date(2000 + i, 4, i),
                father=ota, mother=ona, child_number=i)

        self.stdout.write(f"Tayyor — {Person.objects.count()} ta shaxs, "
                          f"foydalanuvchi: {user.username}")
