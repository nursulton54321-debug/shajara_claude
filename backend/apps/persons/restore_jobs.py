"""
Zahiradan tiklashni fon rejimida bajarish.

23 MB li ZIP ni tiklash bir necha daqiqa davom etishi mumkin — bu vaqtda
HTTP ulanish uzilib qoladi (proksi kutmaydi) va foydalanuvchi "serverga
ulanib bo'lmadi" degan xatoni ko'radi. Shuning uchun yuklangan fayl diskka
saqlanadi, tiklash alohida oqimda ketadi, interfeys esa holatni so'rab turadi.

Gunicorn bitta worker bilan ishlaydi (bot holati shuni talab qiladi),
shuning uchun holatni xotirada saqlash yetarli.
"""
import logging
import os
import tempfile
import threading
import uuid
from datetime import datetime, timedelta

from django.db import close_old_connections

logger = logging.getLogger(__name__)

_jobs = {}
_lock = threading.Lock()
JOB_TTL = timedelta(hours=2)


def _cleanup():
    """Eskirgan yozuvlarni tozalaydi."""
    cutoff = datetime.now() - JOB_TTL
    for jid in [k for k, v in _jobs.items() if v['started_at'] < cutoff]:
        _jobs.pop(jid, None)


def save_upload(django_file):
    """Yuklangan faylni bo'laklab diskka yozadi — xotirani band qilmaydi."""
    fd, path = tempfile.mkstemp(suffix='.zip', prefix='shajara-restore-')
    with os.fdopen(fd, 'wb') as out:
        for chunk in django_file.chunks():
            out.write(chunk)
    return path


def start(path, mode, keep_user_ids):
    """Tiklashni boshlaydi va job id qaytaradi."""
    from apps.persons.backup import restore_backup_zip

    job_id = uuid.uuid4().hex[:12]
    with _lock:
        _cleanup()
        _jobs[job_id] = {
            'state': 'running', 'result': None, 'error': None,
            'started_at': datetime.now(), 'mode': mode,
        }

    def run():
        try:
            with open(path, 'rb') as fh:
                result = restore_backup_zip(fh, mode=mode, keep_user_ids=keep_user_ids)
            with _lock:
                _jobs[job_id].update(state='done', result=result)
            logger.info("Tiklash tugadi (%s): %s", job_id, result)
        except Exception as e:
            logger.exception("Tiklash xatosi (%s)", job_id)
            with _lock:
                _jobs[job_id].update(state='error', error=str(e)[:400])
        finally:
            close_old_connections()
            try:
                os.remove(path)
            except OSError:
                pass

    threading.Thread(target=run, daemon=True, name=f'restore-{job_id}').start()
    return job_id


def status(job_id):
    with _lock:
        job = _jobs.get(job_id)
        if not job:
            return None
        return {
            'state': job['state'],
            'mode': job['mode'],
            'result': job['result'],
            'error': job['error'],
            'elapsed': int((datetime.now() - job['started_at']).total_seconds()),
        }
