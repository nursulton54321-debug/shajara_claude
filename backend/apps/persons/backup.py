"""
Zahira nusxa: ZIP yaratish, admin(lar)ning Telegramiga yuborish, ZIP dan tiklash.

Avtomatik zahira /api/health/ ga ulangan: keep-alive cron har 5 daqiqada uradi,
oxirgi muvaffaqiyatli zahiradan AUTO_INTERVAL o'tgan bo'lsa fonda yangisi olinadi.
"""
import io
import json
import logging
import os
import threading
import zipfile
from datetime import timedelta

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils import timezone

logger = logging.getLogger(__name__)

FORMAT_VERSION = 2
AUTO_INTERVAL = timedelta(hours=24)
RETRY_AFTER = timedelta(hours=1)
_auto_lock = threading.Lock()


def _d(v):
    return v.isoformat() if v else None


def build_backup_zip():
    """(zip_bytes, stats) — shaxslar, oilalar, eslatmalar va mavjud rasm fayllari."""
    from apps.persons.models import Person, Family, Reminder

    persons = list(Person.objects.all().order_by('id'))
    persons_data = []
    for p in persons:
        photo_file = None
        if p.photo:
            try:
                photo_file = f"photos/{os.path.basename(p.photo.name)}"
            except Exception:
                pass
        persons_data.append({
            'id': p.id, 'first_name': p.first_name, 'last_name': p.last_name,
            'middle_name': p.middle_name, 'full_name': p.full_name, 'gender': p.gender,
            'birth_date': _d(p.birth_date), 'death_date': _d(p.death_date),
            'deceased': p.deceased, 'birth_place': p.birth_place, 'phone': p.phone,
            'child_number': p.child_number, 'father_id': p.father_id, 'mother_id': p.mother_id,
            'photo_url': p.photo_url, 'photo_file': photo_file,
        })

    families_data = [{
        'id': f.id, 'husband_id': f.husband_id, 'wife_id': f.wife_id,
        'husband_name': f.husband.full_name, 'wife_name': f.wife.full_name,
        'wedding_date': _d(f.wedding_date), 'divorce_date': _d(f.divorce_date),
        'order': f.order, 'note': f.note, 'is_active': f.is_active,
    } for f in Family.objects.select_related('husband', 'wife').order_by('id')]

    reminders_data = [{
        'person_id': r.person_id, 'type': r.type, 'date': _d(r.date),
        'note': r.note, 'is_active': r.is_active,
    } for r in Reminder.objects.order_by('id')]

    now = timezone.localtime()
    meta = {
        'format_version': FORMAT_VERSION, 'created_at': now.isoformat(),
        'persons': len(persons_data), 'families': len(families_data), 'reminders': len(reminders_data),
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('meta.json', json.dumps(meta, ensure_ascii=False, indent=2))
        zf.writestr('persons.json', json.dumps(persons_data, ensure_ascii=False, indent=2))
        zf.writestr('families.json', json.dumps(families_data, ensure_ascii=False, indent=2))
        zf.writestr('reminders.json', json.dumps(reminders_data, ensure_ascii=False, indent=2))
        zf.writestr('README.txt', (
            f"Shajara zahira nusxasi — {now:%Y-%m-%d %H:%M}\n{'=' * 40}\n\n"
            f"persons.json   — {len(persons_data)} ta shaxs\n"
            f"families.json  — {len(families_data)} ta oila\n"
            f"reminders.json — {len(reminders_data)} ta eslatma\n"
            f"photos/        — serverda mavjud rasmlar (ImageKit havolalari persons.json da)\n\n"
            f"Tiklash: Admin panel → Sozlamalar → Zahiradan tiklash (shu ZIP ni yuklang).\n"
        ))
        for p in persons:
            if not p.photo:
                continue
            try:
                if os.path.exists(p.photo.path):
                    zf.write(p.photo.path, f"photos/{os.path.basename(p.photo.path)}")
            except Exception:
                pass
    return buf.getvalue(), meta


def _admin_chat_ids():
    from apps.bot.models import TelegramUser
    from django.db.models import Q
    return list(
        TelegramUser.objects.filter(status=TelegramUser.STATUS_APPROVED, user__isnull=False)
        .filter(Q(user__is_superuser=True) | Q(user__role='admin'))
        .values_list('telegram_id', flat=True)
    )


def send_to_telegram(data: bytes, meta: dict, chat_ids) -> int:
    import requests
    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN sozlanmagan")
    created = meta['created_at'][:16].replace('T', ' ')
    fname = f"shajara-backup-{meta['created_at'][:10]}.zip"
    caption = (
        f"🗄 Shajara zahira nusxasi\n📅 {created}\n"
        f"👥 {meta['persons']} shaxs · 💍 {meta['families']} oila · 🔔 {meta['reminders']} eslatma\n\n"
        f"Saqlab qo'ying. Tiklash: Admin panel → Sozlamalar → Zahiradan tiklash."
    )
    sent, last_err = 0, ''
    for chat_id in chat_ids:
        try:
            r = requests.post(
                f"https://api.telegram.org/bot{token}/sendDocument",
                data={'chat_id': chat_id, 'caption': caption},
                files={'document': (fname, data, 'application/zip')},
                timeout=60,
            )
            if r.ok and r.json().get('ok'):
                sent += 1
            else:
                last_err = r.text[:200]
        except Exception as e:
            last_err = str(e)[:200]
    if chat_ids and not sent:
        raise RuntimeError(f"Telegramga yuborilmadi: {last_err}")
    return sent


def run_backup(trigger='auto'):
    """Zahira oladi va adminlarga yuboradi. BackupLog qaytaradi."""
    from apps.persons.models import BackupLog
    log = BackupLog(trigger=trigger)
    try:
        data, meta = build_backup_zip()
        log.persons, log.families, log.size_kb = meta['persons'], meta['families'], len(data) // 1024
        chat_ids = _admin_chat_ids()
        if not chat_ids:
            raise RuntimeError("Telegram'ga ulangan admin topilmadi")
        log.sent_to = send_to_telegram(data, meta, chat_ids)
        log.ok = True
    except Exception as e:
        log.error = str(e)[:500]
        logger.error(f"[Backup] xato: {e}", exc_info=True)
    log.save()
    return log


def backup_due() -> bool:
    from apps.persons.models import BackupLog
    now = timezone.now()
    if BackupLog.objects.filter(ok=True, created_at__gte=now - AUTO_INTERVAL).exists():
        return False
    # Muvaffaqiyatsiz urinishdan keyin har 5 daqiqada qayta urmaslik uchun
    return not BackupLog.objects.filter(created_at__gte=now - RETRY_AFTER).exists()


def maybe_auto_backup():
    """Health ping'dan chaqiriladi; kerak bo'lsa fon threadida zahira oladi."""
    # Lokal ishlab chiqish (SQLite) bazasi haqiqiy admin Telegramiga yuborilmasin
    if settings.DATABASES['default']['ENGINE'].endswith('sqlite3') and not os.environ.get('BACKUP_ALLOW_SQLITE'):
        return
    if not _auto_lock.acquire(blocking=False):
        return
    try:
        if not backup_due():
            _auto_lock.release()
            return
    except Exception:
        _auto_lock.release()
        return

    def _worker():
        try:
            run_backup('auto')
        finally:
            close_old_connections()
            _auto_lock.release()

    threading.Thread(target=_worker, daemon=True, name='auto-backup').start()


def _parse_date(v):
    from django.utils.dateparse import parse_date
    return parse_date(v) if v else None


@transaction.atomic
def restore_backup_zip(file_obj):
    """ZIP dan tiklaydi. Mavjud (ism+familiya+otasining ismi+tug'ilgan sana bir xil) shaxslar takrorlanmaydi."""
    from apps.persons.models import Person, Family, Reminder
    from apps.persons.services import normalize_gender
    from django.core.files.base import ContentFile

    with zipfile.ZipFile(file_obj, 'r') as zf:
        names = set(zf.namelist())
        if 'persons.json' not in names:
            raise ValueError("ZIP ichida persons.json topilmadi")
        persons_data = json.loads(zf.read('persons.json').decode('utf-8'))
        families_data = json.loads(zf.read('families.json').decode('utf-8')) if 'families.json' in names else []
        reminders_data = json.loads(zf.read('reminders.json').decode('utf-8')) if 'reminders.json' in names else []

        id_map, created = {}, 0
        for pd in persons_data:
            gender = normalize_gender(pd.get('gender')) or 'male'
            p, was_created = Person.objects.get_or_create(
                first_name=pd.get('first_name', ''), last_name=pd.get('last_name', ''),
                middle_name=pd.get('middle_name') or '', birth_date=_parse_date(pd.get('birth_date')),
                defaults={
                    'gender': gender,
                    'death_date': _parse_date(pd.get('death_date')),
                    'deceased': bool(pd.get('deceased')) or bool(pd.get('death_date')),
                    'birth_place': pd.get('birth_place') or '',
                    'phone': pd.get('phone') or '',
                    'child_number': pd.get('child_number') or None,
                    'photo_url': pd.get('photo_url') or '',
                },
            )
            created += was_created
            id_map[pd['id']] = p
            photo_name = os.path.basename(pd.get('photo_file') or '')
            if photo_name and not p.photo and f"photos/{photo_name}" in names:
                p.photo.save(photo_name, ContentFile(zf.read(f"photos/{photo_name}")), save=True)

    for pd in persons_data:
        p = id_map[pd['id']]
        father, mother = id_map.get(pd.get('father_id')), id_map.get(pd.get('mother_id'))
        fields = []
        if father and not p.father_id and father.gender == 'male':
            p.father = father; fields.append('father')
        if mother and not p.mother_id and mother.gender == 'female':
            p.mother = mother; fields.append('mother')
        if fields:
            p.save(update_fields=fields)

    fam_created = 0
    for fd in families_data:
        h, w = id_map.get(fd.get('husband_id')), id_map.get(fd.get('wife_id'))
        if not (h and w):
            continue
        _, was_created = Family.objects.get_or_create(
            husband=h, wife=w,
            defaults={
                'wedding_date': _parse_date(fd.get('wedding_date')),
                'divorce_date': _parse_date(fd.get('divorce_date')),
                'order': fd.get('order') or 1, 'note': fd.get('note') or '',
                'is_active': fd.get('is_active', True),
            },
        )
        fam_created += was_created

    rem_created = 0
    for rd in reminders_data:
        p = id_map.get(rd.get('person_id'))
        if not p or not rd.get('date'):
            continue
        _, was_created = Reminder.objects.get_or_create(
            person=p, type=rd.get('type', 'other'), date=_parse_date(rd['date']),
            defaults={'note': rd.get('note') or '', 'is_active': rd.get('is_active', True)},
        )
        rem_created += was_created

    return {
        'persons': len(persons_data), 'persons_created': created,
        'families_created': fam_created, 'reminders_created': rem_created,
    }
