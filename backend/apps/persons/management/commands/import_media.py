"""
Diskdagi eski rasmlarni bazaga ko'chiradi.

Ilgari rasmlar MEDIA_ROOT ichida saqlanardi; Render diski vaqtinchalik
bo'lgani uchun ular endi bazada saqlanadi. Bu buyruq diskda qolgan
fayllarni bir martalik ko'chirish uchun.
"""
import os

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "MEDIA_ROOT dagi fayllarni bazaga ko'chiradi"

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true',
                            help="Faqat ko'rsatadi, yozmaydi")

    def handle(self, *args, **opts):
        root = str(settings.MEDIA_ROOT)
        if not os.path.isdir(root):
            self.stdout.write("MEDIA_ROOT topilmadi — ko'chiradigan fayl yo'q")
            return

        moved = skipped = 0
        for dirpath, _dirs, files in os.walk(root):
            for fname in files:
                full = os.path.join(dirpath, fname)
                name = os.path.relpath(full, root).replace(os.sep, '/')
                if default_storage.exists(name):
                    skipped += 1
                    continue
                if opts['dry_run']:
                    self.stdout.write(f"  + {name}")
                    moved += 1
                    continue
                with open(full, 'rb') as fh:
                    default_storage.save(name, ContentFile(fh.read()))
                moved += 1

        self.stdout.write(self.style.SUCCESS(
            f"Ko'chirildi: {moved} ta, bazada bor edi: {skipped} ta"))
