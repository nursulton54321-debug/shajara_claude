"""
Bo'sh bazada birinchi admin hisobini yaratadi.

Nega kerak: yangi bazaga ko'chganda hech qanday foydalanuvchi bo'lmaydi,
ochiq ro'yxatdan o'tish esa yopilgan — ya'ni saytga kirishning yo'li
qolmaydi. Zahira nusxani yuklash uchun esa admin bo'lish shart.

Parol KODDA YOZILMAYDI. U faqat muhit o'zgaruvchisidan olinadi:

    BOOTSTRAP_ADMIN_USERNAME=egasi
    BOOTSTRAP_ADMIN_PASSWORD=<kuchli parol>

Ilgari bu buyruq 'admin / Admin1234!' hisobini yaratardi — repo ochiq
bo'lgani uchun bu parolni hamma bilardi.

Hisob yaratilgach BOOTSTRAP_ADMIN_PASSWORD ni Render'dan o'chirib
tashlang: buyruq mavjud hisobning parolini o'zgartirmaydi.
"""
import os

from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model

User = get_user_model()


class Command(BaseCommand):
    help = "BOOTSTRAP_ADMIN_* muhit o'zgaruvchilaridan birinchi adminni yaratadi"

    def add_arguments(self, parser):
        parser.add_argument(
            '--if-env', action='store_true',
            help="O'zgaruvchilar yo'q bo'lsa jim chiqadi (deploy uchun)")

    def handle(self, *args, **opts):
        username = os.environ.get('BOOTSTRAP_ADMIN_USERNAME', '').strip()
        password = os.environ.get('BOOTSTRAP_ADMIN_PASSWORD', '')

        if not username or not password:
            if opts['if_env']:
                return
            self.stderr.write(self.style.ERROR(
                'BOOTSTRAP_ADMIN_USERNAME va BOOTSTRAP_ADMIN_PASSWORD kerak.'))
            return

        if User.objects.filter(username=username).exists():
            self.stdout.write(f"[bootstrap] '{username}' allaqachon bor — tegilmadi")
            return

        User.objects.create_superuser(
            username=username,
            email=os.environ.get('BOOTSTRAP_ADMIN_EMAIL', ''),
            password=password,
            role=User.ROLE_ADMIN,
        )
        self.stdout.write(self.style.SUCCESS(
            f"[bootstrap] admin yaratildi: {username}. "
            'Endi BOOTSTRAP_ADMIN_PASSWORD ni muhitdan olib tashlang.'))
