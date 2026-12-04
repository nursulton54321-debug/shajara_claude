"""
Hisobni admin qilish — serverda (Render Shell yoki deploy buyrug'ida) ishlatish uchun.

    python manage.py make_admin                 # BOOTSTRAP_ADMIN_USERNAME yoki 'admin'
    python manage.py make_admin nurimron        # aniq username
    python manage.py make_admin --list          # kim qanday rolda ekanini ko'rish

Faqat rol/huquqni o'zgartiradi — parolga tegmaydi.
"""
import os

from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model

User = get_user_model()


class Command(BaseCommand):
    help = "Foydalanuvchini admin (role=admin, staff, superuser) qiladi"

    def add_arguments(self, parser):
        parser.add_argument('username', nargs='?', default=None,
                            help="Username. Berilmasa BOOTSTRAP_ADMIN_USERNAME yoki 'admin'")
        parser.add_argument('--list', action='store_true',
                            help="Faqat hisoblar va rollarini ko'rsatadi")
        parser.add_argument('--role', default='admin',
                            choices=[r[0] for r in User.ROLE_CHOICES],
                            help='Beriladigan rol (default: admin)')
        parser.add_argument('--no-superuser', action='store_true',
                            help='is_superuser/is_staff ga tegmaydi')
        parser.add_argument('--if-env', action='store_true',
                            help='BOOTSTRAP_ADMIN_USERNAME yo`q bo`lsa jim chiqadi '
                                 '(deploy vaqtida chaqirish uchun)')

    def _print_users(self):
        for u in User.objects.order_by('-is_superuser', 'role', 'username'):
            flags = []
            if u.is_superuser:
                flags.append('superuser')
            if u.is_staff:
                flags.append('staff')
            self.stdout.write(
                f"{u.id:>4}  {u.username:<20} role={u.role:<10} "
                f"{u.role_label:<14} {' '.join(flags)}"
            )

    def handle(self, *args, **opts):
        env_name = os.environ.get('BOOTSTRAP_ADMIN_USERNAME')
        if opts['if_env'] and not env_name:
            return

        if opts['list']:
            self._print_users()
            return

        username = opts['username'] or env_name or 'admin'
        try:
            user = User.objects.get(username=username)
        except User.DoesNotExist:
            self.stderr.write(self.style.ERROR(
                f"[make_admin] '{username}' topilmadi. Mavjud hisoblar:"))
            self._print_users()
            return

        before = f"role={user.role}, superuser={user.is_superuser}"
        user.role = opts['role']
        fields = ['role']
        if opts['role'] == User.ROLE_ADMIN and not opts['no_superuser']:
            user.is_staff = True
            user.is_superuser = True
            fields += ['is_staff', 'is_superuser']
        user.save(update_fields=fields)

        self.stdout.write(self.style.SUCCESS(
            f"[make_admin] {user.username}: {before}  ->  role={user.role}, "
            f"superuser={user.is_superuser}  ({user.role_label})"))
        self.stdout.write(
            "Saytda chiqib, qaytadan kiring - yon panelda Boshqaruv va "
            "Administrator bo'limlari paydo bo'ladi.")
