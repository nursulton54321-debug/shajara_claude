"""
Zahiradan tiklashni fon rejimida bajarish.

Katta ZIP ni tiklash bir necha daqiqa davom etadi — bu vaqtda HTTP ulanish
kutib turolmaydi, shuning uchun yuklangan fayl diskka saqlanadi, tiklash
alohida oqimda ketadi, interfeys esa holatni so'rab turadi.

Holat BAZADA saqlanadi (RestoreJob), xotirada emas. Sabab: Render bepul
tarifida xotira chegarasi kichik va jarayon tiklash o'rtasida qayta ishga
tushib ketishi mumkin — u holda xotiradagi holat yo'qolar va foydalanuvchi
"Bu tiklash topilmadi (404)" degan xabarni ko'rardi.
"""
import logging
import os
import tempfile
import threading
import uuid
from datetime import timedelta

from django.db import close_old_connections
from django.utils import timezone

logger = logging.getLogger(__name__)

# Shuncha vaqt yangilanmagan jarayon uzilib qolgan deb hisoblanadi
STALE_AFTER = timedelta(minutes=10)
KEEP_FOR = timedelta(days=2)


def _model():
    from apps.persons.models import RestoreJob
    return RestoreJob


def save_upload(django_file):
    """Yuklangan faylni bo'laklab diskka yozadi — xotirani band qilmaydi."""
    fd, path = tempfile.mkstemp(suffix='.zip', prefix='shajara-restore-')
    with os.fdopen(fd, 'wb') as out:
        for chunk in django_file.chunks():
            out.write(chunk)
    return path


def start(path, mode, keep_user_ids):
    """Tiklashni boshlaydi va job kalitini qaytaradi."""
    from apps.persons.backup import restore_backup_zip

    RestoreJob = _model()
    RestoreJob.objects.filter(started_at__lt=timezone.now() - KEEP_FOR).delete()

    key = uuid.uuid4().hex[:12]
    job = RestoreJob.objects.create(key=key, mode=mode, step='Fayl tekshirilmoqda')

    def progress(step, done=None, total=None):
        fields = {'step': step[:120]}
        if done is not None:
            fields['done_items'] = done
        if total is not None:
            fields['total_items'] = total
        RestoreJob.objects.filter(pk=job.pk).update(updated_at=timezone.now(), **fields)

    def run():
        try:
            with open(path, 'rb') as fh:
                result = restore_backup_zip(fh, mode=mode,
                                            keep_user_ids=keep_user_ids,
                                            progress=progress)
            RestoreJob.objects.filter(pk=job.pk).update(
                state='done', result=result, step='Tugadi',
                updated_at=timezone.now())
            logger.info("Tiklash tugadi (%s): %s", key, result)
        except Exception as e:
            logger.exception("Tiklash xatosi (%s)", key)
            RestoreJob.objects.filter(pk=job.pk).update(
                state='error', error=str(e)[:900], step='Xato',
                updated_at=timezone.now())
        finally:
            close_old_connections()
            try:
                os.remove(path)
            except OSError:
                pass

    threading.Thread(target=run, daemon=True, name=f'restore-{key}').start()
    return key


def status(key):
    job = _model().objects.filter(key=key).first()
    if not job:
        return None

    state, error = job.state, job.error
    # Jarayon uzilib qolganmi? (server qayta ishga tushgan bo'lishi mumkin)
    if state == 'running' and timezone.now() - job.updated_at > STALE_AFTER:
        state = 'error'
        error = ("Tiklash uzilib qoldi — server qayta ishga tushgan bo'lishi mumkin. "
                 "Nima tiklanganini tekshirib, qaytadan urinib ko'ring "
                 "(allaqachon tiklangan rasmlar qayta yuklanmaydi).")
        _model().objects.filter(pk=job.pk).update(state='error', error=error)

    return {
        'state': state,
        'mode': job.mode,
        'step': job.step,
        'done': job.done_items,
        'total': job.total_items,
        'result': job.result,
        'error': error,
        'elapsed': int((timezone.now() - job.started_at).total_seconds()),
    }
