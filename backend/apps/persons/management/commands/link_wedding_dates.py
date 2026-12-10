"""
Eski ma'lumotdagi to'y sanalarini bitta manbaga keltiradi.

Ilgari to'y sanasi ikki joyda saqlanardi: Family.wedding_date va 'wedding'
turidagi Reminder. Ular bir-biriga bog'lanmagani uchun biri o'zgarsa
ikkinchisi eskicha qolar, natijada Statistika bo'limi bilan shaxs kartasi
har xil sana ko'rsatardi.

Bu buyruq:
  1. Sanasi faqat eslatmada bo'lgan oilalarga o'sha sanani ko'chiradi;
  2. Har bir oila uchun ikkala juftga ham eslatma yasaydi/yangilaydi;
  3. Hech qaysi oilaga tegishli bo'lmagan ortiqcha to'y eslatmalarini
     o'chiradi (ular endi oiladan kelib chiqadi).

Deploy dan keyin bir marta ishlatiladi. Qayta ishlatish xavfsiz.
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.persons.models import Family, Reminder
from apps.persons.services import adopt_orphan_wedding_reminders, sync_family_reminders


class Command(BaseCommand):
    help = "To'y sanalarini Family va Reminder o'rtasida bog'laydi"

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true',
                            help="Hech narsa yozmaydi, faqat nima bo'lishini ko'rsatadi")

    def handle(self, *args, **options):
        dry = options['dry_run']
        adopted = synced = 0

        with transaction.atomic():
            for fam in Family.objects.select_related('husband', 'wife'):
                if not fam.wedding_date:
                    if dry:
                        people = [p for p in (fam.husband, fam.wife) if p]
                        found = Reminder.objects.filter(
                            person__in=people, type='wedding', family__isnull=True
                        ).order_by('date', 'id').first()
                        if found:
                            adopted += 1
                            self.stdout.write(
                                f"  oila #{fam.pk}: sana eslatmadan olinadi -> {found.date}")
                        synced += 1
                        continue
                    if adopt_orphan_wedding_reminders(fam):
                        adopted += 1
                        self.stdout.write(
                            f"  oila #{fam.pk}: to'y sanasi {fam.wedding_date} deb yozildi")
                if not dry:
                    sync_family_reminders(fam)
                synced += 1

            leftovers = Reminder.objects.filter(type='wedding', family__isnull=True)
            n_left = leftovers.count()
            if n_left and not dry:
                leftovers.delete()

            if dry:
                transaction.set_rollback(True)

        self.stdout.write(self.style.SUCCESS(
            f"Oilalar: {synced} ta tekshirildi, {adopted} tasiga sana ko'chirildi, "
            f"bog'lanmagan {n_left} ta eslatma {'o' if dry else ''}chiriladi."
            if dry else
            f"Oilalar: {synced} ta sinxronlandi, {adopted} tasiga sana ko'chirildi, "
            f"bog'lanmagan {n_left} ta eslatma o'chirildi."))
