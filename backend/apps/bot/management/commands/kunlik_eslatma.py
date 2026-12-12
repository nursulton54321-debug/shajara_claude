"""
Kunlik eslatmani qo'lda yoki tashqi cron orqali yuborish.

Scheduler ishlamay qolsa ham eslatma yuboradigan yo'l qolishi
kerak: `python manage.py kunlik_eslatma`.
"""
from django.core.management.base import BaseCommand

from apps.bot.eslatma import kunlik_eslatma_yubor


class Command(BaseCommand):
    help = "Bugungi eslatmalarni Telegram orqali yuboradi"

    def add_arguments(self, parser):
        parser.add_argument(
            '--majburan', action='store_true',
            help="Bugun allaqachon yuborilgan bo'lsa ham yuborish",
        )
        parser.add_argument(
            '--sana', default=None,
            help="Boshqa sana uchun (YYYY-MM-DD) — sinash uchun",
        )

    def handle(self, *args, **o):
        sana = None
        if o['sana']:
            from datetime import date
            sana = date.fromisoformat(o['sana'])

        natija = kunlik_eslatma_yubor(bugun=sana, majburan=o['majburan'])

        if natija is None:
            self.stdout.write(self.style.WARNING(
                "Bugun allaqachon yuborilgan. Qaytarish uchun --majburan"))
            return

        self.stdout.write(self.style.SUCCESS(
            f"{natija['sana']}: {natija['eslatma_soni']} eslatma, "
            f"{natija['yuborilgan']} xabar yuborildi, "
            f"{natija['xatolar']} xato"))
