"""
Zahira nusxa: butun bazani ZIP ga yig'ish, admin(lar)ning Telegramiga yuborish va tiklash.

Format v3 — `data.json` ichida Django serializer formatidagi TO'LIQ dump
(barcha jadvallar, ID lar saqlanadi) + `photos/` ichida rasm fayllari.
Eski v2 ZIP lar ham tiklanadi (persons.json / families.json / reminders.json).

Avtomatik zahira /api/health/ ga ulangan: keep-alive cron har 5 daqiqada uradi,
oxirgi muvaffaqiyatli zahiradan AUTO_INTERVAL o'tgan bo'lsa fonda yangisi olinadi.
"""
import io
import json
import logging
import os
import re
import threading
import zipfile
from datetime import timedelta

from django.apps import apps
from django.conf import settings
from django.core import serializers
from django.db import close_old_connections, transaction
from django.utils import timezone

logger = logging.getLogger(__name__)

FORMAT_VERSION = 3
AUTO_INTERVAL = timedelta(hours=24)
MAX_TELEGRAM_HAJMI = 49 * 1024 * 1024   # bot 50 MB dan katta fayl yubora olmaydi
RETRY_AFTER = timedelta(hours=1)
_auto_lock = threading.Lock()

# Zahiraga tushadigan jadvallar — tiklash shu tartibda bajariladi (bog'liqlik tartibi).
BACKUP_MODELS = [
    'users.SiteSetting',
    'users.User',
    'persons.Person',
    'persons.Family',
    'persons.Reminder',
    'persons.Invite',
    'persons.ShareLink',
    'bot.TelegramUser',
    'bot.BotInvite',
    'users.TelegramChat',
    'persons.AuditLog',
]
# Qayta tiklashda mazmuni yo'q (vaqtinchalik yoki qurilmaga bog'liq) jadvallar
# zahiraga umuman qo'shilmaydi: OTPCode, PushSubscription, BackupLog, Session.

# Yagona qatorli (singleton) jadvallar — tiklashda har doim ustiga yoziladi.
SINGLETON_MODELS = {'users.SiteSetting'}

# AuditLog juda katta bo'lib ketmasligi uchun oxirgi shuncha yozuv olinadi.
AUDIT_LIMIT = 5000

# "Replace" rejimida tozalanadigan jadvallar (teskari tartibda o'chiriladi).
# User atayin yo'q — hisoblar o'chirilmaydi, faqat yangilanadi/qo'shiladi.
SAVE_CHUNK = 200       # bitta savepoint ichida yoziladigan qatorlar soni

REPLACE_CLEAR_MODELS = [
    'persons.AuditLog',
    'persons.ShareLink',
    'persons.Invite',
    'persons.Reminder',
    'persons.Family',
    'persons.Person',
]


def _d(v):
    return v.isoformat() if v else None


def _qs(label):
    model = apps.get_model(label)
    qs = model.objects.all()
    if label == 'persons.AuditLog':
        ids = list(model.objects.order_by('-id').values_list('id', flat=True)[:AUDIT_LIMIT])
        qs = model.objects.filter(id__in=ids)
    return qs.order_by('pk')


# ── ZIP yaratish ─────────────────────────────────────────────────
def build_backup_zip(parollar=True, rasmlar=True):
    """
    (zip_bytes, meta) — barcha jadvallar, rasm fayllari va o'qish uchun qulay persons.json.

    parollar=False — Telegramga ketadigan nusxa: chatda qoladigan faylda
    parol xeshlari bo'lmaydi. Bunday nusxadan YANGI yaratilgan hisobga
    admin parol qo'yib beradi; bazada bor hisoblar parolini saqlaydi.
    """
    from apps.persons.models import Person, Family, Reminder

    counts, dump = {}, []
    for label in BACKUP_MODELS:
        try:
            rows = json.loads(serializers.serialize('json', _qs(label)))
        except Exception as e:  # jadval hali yaratilmagan bo'lsa ham zahira to'xtamasin
            logger.warning("Zahira: %s o'tkazib yuborildi (%s)", label, e)
            continue
        if label == 'users.User' and not parollar:
            for row in rows:
                row['fields']['password'] = ''
        counts[label] = len(rows)
        dump.extend(rows)

    persons = list(Person.objects.all().order_by('id'))
    photo_names = {}
    for p in persons:
        if p.photo:
            try:
                photo_names[p.id] = p.photo.name
            except Exception:
                pass

    # Inson o'qiy oladigan qisqa ko'rinish (v2 bilan mos — eski tiklagichlar ham o'qiydi)
    persons_data = [{
        'id': p.id, 'first_name': p.first_name, 'last_name': p.last_name,
        'middle_name': p.middle_name, 'full_name': p.full_name, 'gender': p.gender,
        'birth_date': _d(p.birth_date), 'death_date': _d(p.death_date),
        'deceased': p.deceased, 'birth_place': p.birth_place, 'phone': p.phone,
        'child_number': p.child_number, 'father_id': p.father_id, 'mother_id': p.mother_id,
        'photo_url': p.photo_url, 'photo_file': photo_names.get(p.id),
    } for p in persons]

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
        'format_version': FORMAT_VERSION,
        'created_at': now.isoformat(),
        'persons': len(persons_data),
        'families': len(families_data),
        'reminders': len(reminders_data),
        'users': counts.get('users.User', 0),
        'rows': len(dump),
        'counts': counts,
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('meta.json', json.dumps(meta, ensure_ascii=False, indent=2))
        zf.writestr('data.json', json.dumps(dump, ensure_ascii=False, indent=1))
        zf.writestr('persons.json', json.dumps(persons_data, ensure_ascii=False, indent=2))
        zf.writestr('families.json', json.dumps(families_data, ensure_ascii=False, indent=2))
        zf.writestr('reminders.json', json.dumps(reminders_data, ensure_ascii=False, indent=2))

        written = set()
        for p in (persons if rasmlar else ()):
            name = photo_names.get(p.id)
            if not name or name in written:
                continue
            try:
                with p.photo.open('rb') as fh:
                    # Katta rasm 800x800 gacha kichraytiriladi: nusxa yengil
                    # bo'ladi, yuklash tez kechadi va Telegram botga ham sig'adi
                    zf.writestr(f"photos/{name}", _shrink(fh.read(), name))
                written.add(name)
            except Exception:
                pass

        for user in (_qs('users.User').exclude(avatar='') if rasmlar else ()):
            try:
                with user.avatar.open('rb') as fh:
                    zf.writestr(f"photos/{user.avatar.name}", fh.read())
                written.add(user.avatar.name)
            except Exception:
                logger.warning("Zahira: hisob rasmi topilmadi (#%s)", user.pk)

        rows_txt = '\n'.join(f"  {k:24s} {v}" for k, v in counts.items())
        zf.writestr('README.txt', (
            f"Shajara — to'liq zahira nusxasi\n{'=' * 44}\n"
            f"Sana: {now:%Y-%m-%d %H:%M}\nFormat: v{FORMAT_VERSION}\n\n"
            f"data.json — bazaning to'liq nusxasi (ID lar saqlangan):\n{rows_txt}\n\n"
            f"photos/   — {len(written)} ta rasm fayli\n\n"
            f"TIKLASH: Sayt → Admin panel → Sozlamalar → Zahira → \"ZIP dan tiklash\".\n"
            f"  • Qo'shish (merge) — yo'q ma'lumotlar qo'shiladi, borlari tegilmaydi.\n"
            f"  • To'liq tiklash (replace) — shajara ma'lumotlari shu nusxadagi holatga qaytariladi.\n\n"
            f"DIQQAT: fayl ichida shaxsiy ma'lumotlar va foydalanuvchi hisoblari bor"
            f"{' (parol xeshlari bilan)' if parollar else ' (parollarsiz)'}.\n"
            f"Uni boshqalarga yubormang.\n"
        ))
    return buf.getvalue(), meta


# ── Telegramga yuborish ──────────────────────────────────────────
def _admin_chat_ids():
    from apps.bot.models import TelegramUser
    from django.db.models import Q
    return list(
        TelegramUser.objects.filter(status=TelegramUser.STATUS_APPROVED, user__isnull=False)
        .filter(Q(user__is_superuser=True) | Q(user__role='admin'))
        .values_list('telegram_id', flat=True)
    )


def send_to_telegram(data: bytes, meta: dict, chat_ids, izoh='') -> int:
    import requests
    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN sozlanmagan")
    created = meta['created_at'][:16].replace('T', ' ')
    fname = f"shajara-backup-{meta['created_at'][:10]}.zip"
    caption = (
        f"🗄 Shajara to'liq zahira nusxasi\n📅 {created}\n"
        f"👥 {meta['persons']} shaxs · 💍 {meta['families']} oila · "
        f"🔔 {meta['reminders']} eslatma · 🔑 {meta.get('users', 0)} hisob\n\n"
        f"Shu faylni saqlab qo'ying — undan butun shajarani tiklash mumkin.\n"
        f"Tiklash: Admin panel → Sozlamalar → Zahira."
        f"{izoh}"
    )
    sent, last_err = 0, ''
    for chat_id in chat_ids:
        try:
            r = requests.post(
                f"https://api.telegram.org/bot{token}/sendDocument",
                data={'chat_id': chat_id, 'caption': caption},
                files={'document': (fname, data, 'application/zip')},
                timeout=120,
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
    try:
        data, meta = build_backup_zip(parollar=False)
        izoh = ''
        if len(data) > MAX_TELEGRAM_HAJMI:
            # Rasmlarsiz nusxa hech qanday nusxa bo'lmaganidan yaxshi
            data, meta = build_backup_zip(parollar=False, rasmlar=False)
            izoh = ("\n\n⚠️ Rasmlar sig'madi (Telegram chegarasi 50 MB). "
                    "Rasmlar bilan to'liq nusxani saytdan yuklab oling.")
        chat_ids = _admin_chat_ids()
        if not chat_ids:
            raise RuntimeError("Telegramda tasdiqlangan admin topilmadi")
        sent = send_to_telegram(data, meta, chat_ids, izoh)
        return BackupLog.objects.create(
            trigger=trigger, ok=True, persons=meta['persons'], families=meta['families'],
            size_kb=len(data) // 1024, sent_to=sent,
        )
    except Exception as e:
        logger.exception("Zahira xatosi")
        return BackupLog.objects.create(trigger=trigger, ok=False, error=str(e)[:500])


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


# ── Tiklash ──────────────────────────────────────────────────────
def _parse_date(v):
    from django.utils.dateparse import parse_date
    return parse_date(v) if v else None


def _shrink(raw, name):
    """
    Katta rasmni 800x800 gacha kichraytiradi.

    Fayl nomi ham, formati ham o'zgarmaydi — faqat o'lchami kichrayadi.
    Eski zahiralarda rasmlar siqilmagan holda (bir nechta MB) saqlangan;
    ular bazada joy egallaydi va sahifani sekinlashtiradi.
    """
    if len(raw) <= 220 * 1024:
        return raw
    try:
        from PIL import Image as PILImage
        with PILImage.open(io.BytesIO(raw)) as img:
            fmt = (img.format or '').upper()
            if fmt not in ('JPEG', 'PNG', 'WEBP'):
                return raw
            if img.width <= 800 and img.height <= 800 and len(raw) <= 400 * 1024:
                return raw
            if fmt == 'JPEG':
                # Katta JPEG ni to'liq ochmaymiz — darhol kichraytirib o'qiymiz,
                # aks holda bitta rasm o'nlab megabayt xotira egallaydi
                img.draft('RGB', (800, 800))
            img = img.convert('RGBA' if fmt == 'PNG' else 'RGB')
            img.thumbnail((800, 800), PILImage.LANCZOS)
            buf = io.BytesIO()
            if fmt == 'JPEG':
                img.save(buf, 'JPEG', quality=85, optimize=True)
            elif fmt == 'WEBP':
                img.save(buf, 'WEBP', quality=85, method=6)
            else:
                img.save(buf, 'PNG', optimize=True)
        small = buf.getvalue()
        return small if 0 < len(small) < len(raw) else raw
    except Exception:
        return raw


def _restore_photos(zf, names, say=None):
    """
    ZIP ichidagi photos/… fayllarini saqlashga yozadi (nomi saqlanadi).

    Rasmlar bittalab qayta ishlanadi va darhol xotiradan chiqariladi —
    kichik serverda (512 MB) jarayon xotira yetishmasligidan to'xtab
    qolmasligi uchun. Allaqachon mavjud rasm qayta yozilmaydi, shuning
    uchun uzilib qolgan tiklashni qaytadan boshlasa bo'ladi.
    """
    from django.core.files.storage import default_storage
    from django.core.files.base import ContentFile

    say = say or (lambda *a, **k: None)
    entries = sorted(e for e in names
                     if e.startswith('photos/') and not e.endswith('/'))
    total = len(entries)
    say(f"Rasmlar tiklanmoqda", 0, total)

    saved = 0
    for i, entry in enumerate(entries, 1):
        target = entry[len('photos/'):]
        if not target or '..' in target:
            continue
        try:
            if not default_storage.exists(target):
                raw = _shrink(zf.read(entry), target)
                default_storage.save(target, ContentFile(raw))
                del raw
                saved += 1
        except Exception:
            logger.warning("Rasm tiklanmadi: %s", entry)
        if i % 2 == 0 or i == total:
            say("Rasmlar tiklanmoqda", i, total)
    return saved


@transaction.atomic
def restore_backup_zip(file_obj, mode='merge', keep_user_ids=(), progress=None):
    """
    ZIP dan tiklaydi.

    mode='merge'   — yo'q yozuvlar qo'shiladi, mavjudlari tegilmaydi (xavfsiz).
    mode='replace' — shajara jadvallari tozalanib, nusxadagi holat to'liq tiklanadi.
                     Foydalanuvchi hisoblari o'chirilmaydi, faqat yangilanadi/qo'shiladi.
    keep_user_ids  — replace paytida ham o'chirilmaydigan foydalanuvchilar (amalni
                     bajarayotgan admin o'zini yo'qotib qo'ymasligi uchun).
    """
    if mode not in ('merge', 'replace'):
        raise ValueError("mode faqat 'merge' yoki 'replace' bo'lishi mumkin")

    say = progress or (lambda *a, **k: None)

    with zipfile.ZipFile(file_obj, 'r') as zf:
        names = set(zf.namelist())
        say("Ma'lumotlar tiklanmoqda")
        if 'data.json' in names:
            result = _restore_v3(zf, names, mode, keep_user_ids, say)
        elif 'persons.json' in names:
            result = _restore_v2(zf, names, mode)
        else:
            raise ValueError("ZIP ichida data.json ham, persons.json ham topilmadi")
        result['photos'] = _restore_photos(zf, names, say)
    return result


def _model_label(model):
    return f"{model._meta.app_label}.{model.__name__}"


def _sanitize_fks(model, row, resolve):
    """
    Nusxadagi bog'lanish ID larini shu bazadagi haqiqiy ID larga moslaydi.

    Nusxa boshqa bazadan olingan bo'lsa foydalanuvchi ID lari mos kelmaydi, merge
    paytida esa ba'zi yozuvlar o'tkazib yuboriladi — natijada created_by yoki
    father kabi maydonlar "yo'q yozuv" ga ishora qilib qoladi va Postgres uni
    foreign key xatosi bilan rad etadi. Bu yerda mos kelmagan bog'lanish bo'sh
    qoldiriladi; maydon majburiy bo'lsa, o'sha qator o'tkazib yuboriladi.

    True — qator yozilishi mumkin, False — o'tkazib yuborilsin.
    """
    for field in model._meta.fields:
        if not field.is_relation or not field.related_model:
            continue
        val = row['fields'].get(field.name)
        if val is None:
            continue
        ok, new_val = resolve(_model_label(field.related_model), val)
        if ok:
            row['fields'][field.name] = new_val
        elif field.null:
            row['fields'][field.name] = None
        else:
            return False
    return True


def sync_sequences():
    """
    PostgreSQL ID hisoblagichlarini jadvaldagi eng katta ID ga moslaydi.

    Tiklash yozuvlarni tayyor ID bilan yozadi, bunda hisoblagich siljimaydi:
    keyingi oddiy qo'shish band ID ni olib, "duplicate key" bilan yiqiladi.
    SQLite da hisoblagich yo'q — u yerda hech narsa qilinmaydi.
    """
    from django.core.management.color import no_style
    from django.db import connection

    models = [apps.get_model(label) for label in BACKUP_MODELS]
    statements = connection.ops.sequence_reset_sql(no_style(), models)
    if statements:
        with connection.cursor() as cursor:
            for sql in statements:
                cursor.execute(sql)
    return len(statements)


def _match_telegram_users(rows):
    """
    Nusxadagi TelegramUser ID → shu bazadagi ID.

    Odamni telegram_id aniqlaydi, qator ID si emas. Yangi bazada kimdir
    tiklashdan oldin /start bossa, uning yozuvi zahiradagi ID ni band qiladi
    va ID bo'yicha solishtirish adminning yozuvini tashlab yuborardi.
    """
    from apps.bot.models import TelegramUser

    by_tg = dict(TelegramUser.objects.values_list('telegram_id', 'pk'))
    band = set(by_tg.values())
    keyingi = max(band | {r['pk'] for r in rows}, default=0) + 1
    xarita = {}
    for row in rows:
        pk = by_tg.get(row['fields'].get('telegram_id'))
        if pk is None:
            pk = row['pk']
            if pk in band:
                pk, keyingi = keyingi, keyingi + 1
        xarita[row['pk']] = pk
    return xarita


def _revive_pending_telegram_user(row):
    """
    Merge: "kutilmoqda" holatidagi yozuvga zahiradagi tasdiqni qaytaradi.

    Tasdiqlangan yoki rad etilgan yozuvga tegilmaydi — u shu bazada
    ongli ravishda qabul qilingan qaror.
    """
    from apps.bot.models import TelegramUser

    fields = row['fields']
    if fields.get('status') != TelegramUser.STATUS_APPROVED:
        return False
    user_id = fields.get('user')
    if user_id and TelegramUser.objects.filter(user_id=user_id).exclude(pk=row['pk']).exists():
        return False
    return bool(TelegramUser.objects.filter(
        pk=row['pk'], status=TelegramUser.STATUS_PENDING,
    ).update(
        status=TelegramUser.STATUS_APPROVED, user_id=user_id,
        full_name=fields.get('full_name') or '', approved_at=fields.get('approved_at'),
        awaiting_name=False, awaiting_invite_token='',
    ))


def _restore_v3(zf, names, mode, keep_user_ids, say=None):
    """To'liq dump (ID lar saqlangan) — eng ishonchli tiklash."""
    from django.contrib.auth import get_user_model
    from django.db import connection

    say = say or (lambda *a, **k: None)

    rows = json.loads(zf.read('data.json').decode('utf-8'))

    by_model = {}
    for row in rows:
        by_model.setdefault(row['model'], []).append(row)

    # Oldingi tiklashdan orqada qolgan hisoblagich yangi hisoblarni yiqitmasin
    sync_sequences()

    tg_rows = by_model.get('bot.telegramuser', [])
    tg_map = _match_telegram_users(tg_rows)
    for row in tg_rows:
        row['pk'] = tg_map[row['pk']]

    before = {}
    for label in BACKUP_MODELS:
        model = apps.get_model(label)
        before[label] = model.objects.count()

    if mode == 'replace':
        for label in reversed(REPLACE_CLEAR_MODELS):
            apps.get_model(label).objects.all().delete()

    User = get_user_model()
    existing_users = {u.username: u for u in User.objects.all()}
    keep = set(keep_user_ids or ())

    # Nusxadagi foydalanuvchi ID → shu bazadagi ID. Boshqa jadvallardagi
    # created_by/linked_user kabi bog'lanishlar shu xarita orqali tuzatiladi.
    user_map = {u.pk: u.pk for u in existing_users.values()}

    # Tiklash tugaganda qaysi ID lar haqiqatan mavjud bo'ladi: bazadagilar +
    # nusxadagilar. Bog'lanishlarni shu ro'yxat bo'yicha tekshiramiz.
    valid_pks = {}
    db_pks = {}          # bazada allaqachon bor PK lar (qator-qator so'ramaslik uchun)
    for label in BACKUP_MODELS:
        model = apps.get_model(label)
        zip_pks = {r['pk'] for r in by_model.get(label.lower(), []) if r.get('pk') is not None}
        db_pks[label] = set(model.objects.values_list('pk', flat=True))
        valid_pks[label] = zip_pks | db_pks[label]

    def resolve(target_label, value):
        """(moslandi?, yangi_id) — noma'lum modelga tegmaymiz."""
        if target_label == 'users.User':
            new = user_map.get(value)
            return (new is not None), new
        if target_label == 'bot.TelegramUser':
            new = tg_map.get(value)
            return (new is not None), new
        if target_label in valid_pks:
            return (value in valid_pks[target_label]), value
        return True, value

    created, updated, skipped = 0, 0, 0

    # Django Postgresda FK larni DEFERRABLE qilib yaratadi: tekshiruvni
    # tranzaksiya oxiriga surib, ota-ona va bola tartibidan qat'i nazar
    # yozishga imkon beradi.
    with connection.constraint_checks_disabled():
        for label in BACKUP_MODELS:
            model_rows = by_model.get(label.lower(), [])
            if not model_rows:
                continue
            model = apps.get_model(label)

            if label == 'users.User':
                bandlar = set(User.objects.exclude(telegram_id=None).values_list('telegram_id', flat=True))
                for row in model_rows:
                    fields = row['fields']
                    # Bitta Telegram bitta hisobda: band bo'lsa bog'liqlik tiklanmaydi
                    tg_boglash = fields.get('telegram_id') and fields['telegram_id'] not in bandlar
                    if tg_boglash:
                        bandlar.add(fields['telegram_id'])
                    else:
                        fields.pop('telegram_id', None)
                    uname = fields.get('username')
                    current = existing_users.get(uname)
                    if current:
                        # Mavjud hisob: parol tegilmaydi; amal bajarayotgan
                        # adminning roli ham o'zgartirilmaydi (o'zini yo'qotmasin).
                        safe = ('first_name', 'last_name', 'email', 'phone')
                        changed = list(safe)
                        if fields.get('avatar') and not current.avatar:
                            current.avatar = fields['avatar']
                            changed.append('avatar')
                        if tg_boglash and not current.telegram_id:
                            for f in ('telegram_id', 'telegram', 'telegram_ism'):
                                setattr(current, f, fields.get(f) or '')
                                changed.append(f)
                        for f in safe:
                            if fields.get(f) is not None and hasattr(current, f):
                                setattr(current, f, fields[f])
                        if current.pk not in keep and fields.get('role'):
                            current.role = fields['role']
                            changed.append('role')
                        changed = [f for f in changed if hasattr(current, f)]
                        try:
                            with transaction.atomic():
                                current.save(update_fields=changed)
                            updated += 1
                        except Exception as e:
                            logger.warning("Hisob yangilanmadi %s: %s", uname, e)
                            skipped += 1
                        user_map[row['pk']] = current.pk
                        continue

                    # groups / user_permissions bu bazada bo'lmasligi mumkin
                    row['fields'].pop('groups', None)
                    row['fields'].pop('user_permissions', None)
                    # Tasdiqlanmagan so'rov: shaxsi bu bazada bo'lmasligi mumkin
                    row['fields'].pop('sorov_shaxs', None)
                    obj = next(serializers.deserialize('json', json.dumps([row]))).object
                    if not obj.password:   # Telegram nusxasida parol yo'q
                        obj.set_unusable_password()
                    obj.pk = None if User.objects.filter(pk=row['pk']).exists() else row['pk']
                    try:
                        with transaction.atomic():
                            obj.save()
                        existing_users[uname] = obj
                        user_map[row['pk']] = obj.pk
                        created += 1
                    except Exception as e:
                        logger.warning("Hisob tiklanmadi %s: %s", uname, e)
                        skipped += 1
                continue

            # Sozlamalar — yagona qator: merge paytida ham har doim tiklanadi
            always_overwrite = label in SINGLETON_MODELS

            # Yoziladigan qatorlarni oldindan tayyorlaymiz.
            # Muhim: "bu qator bazada bormi?" degan savolni har safar
            # so'ramaymiz — mavjud PK lar ro'yxati yuqorida bir marta olingan.
            # Uzoqdagi bazada har bir so'rov ~30 ms turadi, shuning uchun
            # qator-qator so'rash minglab qatorda daqiqalarga aylanardi.
            here = db_pks.get(label, set())
            batch = []
            for row in model_rows:
                if not _sanitize_fks(model, row, resolve):
                    skipped += 1
                    continue
                if label == 'persons.Person' and not re.fullmatch(
                        r'[0-9a-f]{32}', row['fields'].get('slug') or ''):
                    # Eski zahirada slug ismdan yasalgan — uni qaytarmaymiz
                    from apps.persons.models import yangi_slug
                    row['fields']['slug'] = yangi_slug()
                exists = row.get('pk') in here
                if exists and mode == 'merge' and not always_overwrite:
                    if label == 'bot.TelegramUser' and _revive_pending_telegram_user(row):
                        updated += 1
                    else:
                        skipped += 1
                    continue
                try:
                    deserialized = next(serializers.deserialize('json', json.dumps([row])))
                except Exception:
                    skipped += 1
                    continue
                batch.append((deserialized, exists, row.get('pk')))

            # Yangi qatorlarni to'plab yozamiz (bitta so'rovda 200 tagacha).
            # Modellarda signal yo'q, shuning uchun bulk_create xavfsiz va
            # uzoqdagi bazada bu qator-qator yozishdan o'nlab marta tez.
            new_rows = [d for d, ex, _pk in batch if not ex]
            old_rows = [(d, pk) for d, ex, pk in batch if ex]

            for start in range(0, len(new_rows), SAVE_CHUNK):
                chunk = new_rows[start:start + SAVE_CHUNK]
                try:
                    with transaction.atomic():
                        model.objects.bulk_create([d.object for d in chunk])
                    created += len(chunk)
                except Exception:
                    # To'plamda aybdor qator bor — bittalab yozib, uni topamiz
                    for des in chunk:
                        try:
                            with transaction.atomic():
                                des.save(force_insert=True)
                            created += 1
                        except Exception as e:
                            logger.warning("Tiklashda o'tkazib yuborildi %s#%s: %s",
                                           label, des.object.pk, e)
                            skipped += 1
                say(f"{label} tiklanmoqda", start + len(chunk), len(batch))

            for des, pk in old_rows:
                try:
                    with transaction.atomic():
                        des.save()
                    updated += 1
                except Exception as e:
                    logger.warning("Tiklashda yangilanmadi %s#%s: %s", label, pk, e)
                    skipped += 1

    sync_sequences()

    after = {label: apps.get_model(label).objects.count() for label in BACKUP_MODELS}
    return {
        'format': 3, 'mode': mode,
        'persons': after.get('persons.Person', 0),
        'persons_created': after.get('persons.Person', 0) - (before.get('persons.Person', 0) if mode == 'merge' else 0),
        'families_created': after.get('persons.Family', 0) - (before.get('persons.Family', 0) if mode == 'merge' else 0),
        'reminders_created': after.get('persons.Reminder', 0) - (before.get('persons.Reminder', 0) if mode == 'merge' else 0),
        'users': after.get('users.User', 0),
        'rows_written': created, 'rows_updated': updated, 'rows_skipped': skipped,
        'counts': after,
    }


def _restore_v2(zf, names, mode):
    """Eski format — ism + tug'ilgan sana bo'yicha moslab qo'shadi."""
    from apps.persons.models import Person, Family, Reminder
    from apps.persons.services import normalize_gender

    persons_data = json.loads(zf.read('persons.json').decode('utf-8'))
    families_data = json.loads(zf.read('families.json').decode('utf-8')) if 'families.json' in names else []
    reminders_data = json.loads(zf.read('reminders.json').decode('utf-8')) if 'reminders.json' in names else []

    if mode == 'replace':
        for label in reversed(REPLACE_CLEAR_MODELS):
            apps.get_model(label).objects.all().delete()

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
        'format': 2, 'mode': mode,
        'persons': len(persons_data), 'persons_created': created,
        'families_created': fam_created, 'reminders_created': rem_created,
        'rows_written': created + fam_created + rem_created, 'rows_updated': 0, 'rows_skipped': 0,
    }
