"""
Rasmlarni ma'lumotlar bazasida saqlaydigan storage.

Nega kerak: Render bepul tarifida disk vaqtinchalik — har qayta ishga
tushganda (yoki har yangi deployda) yuklangan rasmlar yo'qoladi. Ustiga
ustak produksiyada (DEBUG=False) Django /media/ manzilini umuman
uzatmaydi, shuning uchun rasmlar 404 qaytarardi.

Bazadagi jadval esa Neon da doimiy saqlanadi: rasm bir marta yuklansa,
deploydan keyin ham joyida qoladi. Rasmlar WebP ga siqilgani uchun
(odatda 40–90 KB) bu bazaga sezilarli yuk bermaydi.
"""
import mimetypes
import os

from django.core.files.base import ContentFile
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible
from django.utils.timezone import now


# Ba'zi tizimlarda mimetypes .webp ni bilmaydi — o'zimiz ko'rsatamiz
_TYPES = {
    '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.png': 'image/png', '.gif': 'image/gif', '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml', '.heic': 'image/heic',
}


def _content_type(name):
    ext = os.path.splitext(name)[1].lower()
    return _TYPES.get(ext) or mimetypes.guess_type(name)[0] or 'application/octet-stream'


@deconstructible
class DatabaseStorage(Storage):
    """Fayllarni MediaFile jadvalida saqlaydi."""

    def _model(self):
        from apps.persons.models import MediaFile
        return MediaFile

    # ── o'qish / yozish ──
    def _open(self, name, mode='rb'):
        row = self._model().objects.filter(name=name).only('data', 'name').first()
        if row is None:
            raise FileNotFoundError(name)
        return ContentFile(bytes(row.data), name=name)

    def _save(self, name, content):
        name = self.get_available_name(name)
        try:
            content.seek(0)
        except Exception:
            pass
        data = content.read()
        if isinstance(data, str):
            data = data.encode()
        ctype = _content_type(name)
        self._model().objects.update_or_create(
            name=name,
            defaults={'data': data, 'size': len(data),
                      'content_type': ctype, 'uploaded_at': now()},
        )
        return name

    # ── yordamchi amallar ──
    def exists(self, name):
        return self._model().objects.filter(name=name).exists()

    def delete(self, name):
        self._model().objects.filter(name=name).delete()

    def size(self, name):
        row = self._model().objects.filter(name=name).only('size').first()
        return row.size if row else 0

    def url(self, name):
        from django.conf import settings
        return f"{settings.MEDIA_URL}{name}"

    def get_modified_time(self, name):
        row = self._model().objects.filter(name=name).only('uploaded_at').first()
        return row.uploaded_at if row else now()

    get_created_time = get_modified_time
    get_accessed_time = get_modified_time

    def listdir(self, path):
        prefix = path.rstrip('/') + '/' if path else ''
        files = list(self._model().objects
                     .filter(name__startswith=prefix)
                     .values_list('name', flat=True))
        return [], [f[len(prefix):] for f in files if '/' not in f[len(prefix):]]
