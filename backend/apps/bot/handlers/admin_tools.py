"""
Telegram bot — admin vositalari: zahira nusxa (olish/tiklash) va rol boshqaruvi.

Saytdagi imkoniyatlar bilan bir xil mantiq ishlatiladi:
  • zahira — apps.persons.backup.build_backup_zip / restore_backup_zip
  • rollar — User.ROLE_CHOICES va saytdagi himoyalarning aynan o'zi
"""
import io
import json
import logging
import zipfile
from datetime import datetime

from asgiref.sync import sync_to_async
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup, InputFile
from telegram.ext import ContextTypes

from apps.bot.matn import esc
from apps.bot.handlers.start import _is_admin
from apps.bot.handlers.menu import _check_approved

logger = logging.getLogger(__name__)

MAX_SEND_MB = 45         # bot yubora oladigan hajm
MAX_DOWNLOAD_MB = 20     # Telegram bot API ga yuklangan faylni O'QISH chegarasi
ROLE_ICON = {'admin': '🛡️', 'moderator': '✍️', 'user': '👤'}


# ─────────────────────────── yordamchilar ───────────────────────────

async def _admin_or_deny(update: Update):
    """Admin bo'lsa TelegramUser qaytaradi, aks holda rad javobini yuboradi."""
    tg_user = await _check_approved(update)
    if not tg_user or not _is_admin(tg_user):
        msg = update.message or (update.callback_query and update.callback_query.message)
        if update.callback_query:
            await update.callback_query.answer("🚫 Faqat adminlar uchun", show_alert=True)
        elif msg:
            await msg.reply_text("🚫 Bu funksiya faqat adminlar uchun.")
        return None
    return tg_user


@sync_to_async
def _build_zip():
    from apps.persons.backup import build_backup_zip
    # Telegramga ketadigan nusxa: parol xeshlarisiz
    return build_backup_zip(parollar=False)


@sync_to_async
def _backup_summary():
    from apps.persons.models import BackupLog, Person, Family
    last_ok = BackupLog.objects.filter(ok=True).first()
    return {
        'persons': Person.objects.count(),
        'families': Family.objects.count(),
        'last_ok_at': last_ok.created_at if last_ok else None,
        'last_size_kb': last_ok.size_kb if last_ok else None,
    }


@sync_to_async
def _restore(raw: bytes, mode: str, keep_user_id: int):
    from apps.persons.backup import restore_backup_zip
    return restore_backup_zip(io.BytesIO(raw), mode=mode, keep_user_ids=(keep_user_id,))


def _preview(raw: bytes):
    """ZIP ichidagi meta ma'lumot — tiklashdan oldin ko'rsatish uchun."""
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = zf.namelist()
        meta = json.loads(zf.read('meta.json')) if 'meta.json' in names else {}
        photos = sum(1 for n in names if n.startswith('photos/') and not n.endswith('/'))
    return {
        'format_version': meta.get('format_version', 2),
        'created_at': meta.get('created_at'),
        'persons': meta.get('persons', 0),
        'families': meta.get('families', 0),
        'reminders': meta.get('reminders', 0),
        'users': meta.get('users', 0),
        'photos': photos,
        'full': 'data.json' in names,
    }


# ─────────────────────────── zahira nusxa ───────────────────────────

BACKUP_KB = InlineKeyboardMarkup([
    [InlineKeyboardButton("📤 Zahira olish va yuborish", callback_data='bk_make')],
    [InlineKeyboardButton("♻️ ZIP dan tiklash", callback_data='bk_restore')],
])


async def handle_backup(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """🛡️ Zahira nusxa menyusi."""
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    s = await _backup_summary()
    last = s['last_ok_at'].strftime('%d.%m.%Y %H:%M') if s['last_ok_at'] else "hali olinmagan"
    await update.message.reply_text(
        "🛡️ <b>ZAHIRA NUSXA</b>\n"
        "━━━━━━━━━━━━━━━━━━━━━━\n"
        f"👥 Bazada: <b>{s['persons']}</b> shaxs · <b>{s['families']}</b> oila\n"
        f"🕒 Oxirgi muvaffaqiyatli zahira: <b>{last}</b>\n"
        + (f"📦 Hajmi: {s['last_size_kb']} KB\n" if s['last_size_kb'] else "")
        + "\n<i>ZIP ichida barcha jadvallar, hisoblar (parolsiz) va rasmlar bo'ladi. "
          "Uni saqlab qo'ying — kerak bo'lganda shu yerga qaytarib yuborib tiklash mumkin.</i>",
        parse_mode='HTML',
        reply_markup=BACKUP_KB,
    )


async def backup_make_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Hozir zahira olib, shu chatga ZIP qilib yuboradi."""
    q = update.callback_query
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    await q.answer("Zahira tayyorlanmoqda…")
    note = await q.message.reply_text("⏳ Zahira tayyorlanmoqda…")
    try:
        raw, meta = await _build_zip()
        mb = len(raw) / 1048576
        if mb > MAX_SEND_MB:
            await note.edit_text(
                f"⚠️ Zahira hajmi {mb:.1f} MB — Telegram orqali yuborish chegarasidan katta.\n"
                "Saytdagi <b>Sozlamalar → Zahira → ZIP yuklab olish</b> bo'limidan oling.",
                parse_mode='HTML')
            return
        name = f"shajara-backup-{datetime.now():%Y%m%d-%H%M}.zip"
        await q.message.reply_document(
            document=InputFile(io.BytesIO(raw), filename=name),
            caption=(
                f"🛡️ <b>Zahira nusxa</b>\n"
                f"👥 {meta.get('persons', 0)} shaxs · 💍 {meta.get('families', 0)} oila · "
                f"🔑 {meta.get('users', 0)} hisob\n"
                f"📦 {mb:.2f} MB · format {meta.get('format_version', 3)}\n\n"
                "<i>Faylni saqlab qo'ying. Tiklash uchun shu yerga qaytarib yuboring.</i>"
            ),
            parse_mode='HTML',
        )
        await note.delete()
    except Exception as e:
        logger.exception("Botda zahira olish xatosi")
        await note.edit_text(f"❌ Zahira olishda xato: {str(e)[:200]}")


async def backup_restore_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Tiklash uchun ZIP faylni kutish holatiga o'tadi."""
    q = update.callback_query
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    context.user_data['awaiting_backup_zip'] = True
    await q.answer()
    await q.message.reply_text(
        "♻️ <b>ZIP dan tiklash</b>\n\n"
        "Zahira ZIP faylini shu yerga yuboring (fayl sifatida, rasm emas).\n"
        "Fayl kelgach ichidagi ma'lumotlar ko'rsatiladi va rejimni tanlaysiz.\n\n"
        "Bekor qilish uchun /cancel_restore",
        parse_mode='HTML',
    )


async def cancel_restore(update: Update, context: ContextTypes.DEFAULT_TYPE):
    context.user_data.pop('awaiting_backup_zip', None)
    context.user_data.pop('backup_raw', None)
    await update.message.reply_text("↩️ Tiklash bekor qilindi.")


async def backup_document_handler(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Yuborilgan ZIP ni tekshirib, rejim tanlashni so'raydi."""
    if not context.user_data.get('awaiting_backup_zip'):
        return
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    doc = update.message.document
    if not doc or not (doc.file_name or '').lower().endswith('.zip'):
        await update.message.reply_text("⚠️ ZIP fayl yuboring.")
        return
    size_mb = (doc.file_size or 0) / 1048576
    if size_mb > MAX_DOWNLOAD_MB:
        await update.message.reply_text(
            f"⚠️ <b>Fayl juda katta: {size_mb:.1f} MB</b>\n\n"
            f"Telegram botlarga {MAX_DOWNLOAD_MB} MB dan katta faylni o'qishga ruxsat bermaydi — "
            "bu bot emas, Telegramning cheklovi.\n\n"
            "Shuning uchun katta nusxani saytdan tiklang:\n"
            "<b>Sozlamalar → Zahira → ZIP dan tiklash</b>",
            parse_mode='HTML')
        context.user_data.pop('awaiting_backup_zip', None)
        return

    note = await update.message.reply_text("⏳ Fayl o'qilmoqda…")
    try:
        tg_file = await doc.get_file()
        raw = bytes(await tg_file.download_as_bytearray())
        info = _preview(raw)
    except zipfile.BadZipFile:
        await note.edit_text("❌ Noto'g'ri ZIP fayl.")
        return
    except Exception as e:
        logger.exception("Botda ZIP o'qish xatosi")
        if 'too big' in str(e).lower():
            await note.edit_text(
                f"⚠️ <b>Faylni Telegram orqali olib bo'lmadi</b>\n\n"
                f"Botlar {MAX_DOWNLOAD_MB} MB dan katta faylni yuklab ololmaydi.\n"
                "Saytdagi <b>Sozlamalar → Zahira → ZIP dan tiklash</b> bo'limidan tiklang.",
                parse_mode='HTML')
        else:
            await note.edit_text(f"❌ Faylni o'qib bo'lmadi: {str(e)[:200]}")
        context.user_data.pop('awaiting_backup_zip', None)
        return

    context.user_data['backup_raw'] = raw
    context.user_data.pop('awaiting_backup_zip', None)

    created = info['created_at'] or '—'
    await note.edit_text(
        "🔍 <b>ZIP ichida nima bor</b>\n"
        "━━━━━━━━━━━━━━━━━━━━━━\n"
        f"📅 Olingan: <code>{created}</code>\n"
        f"👥 Shaxs: <b>{info['persons']}</b>\n"
        f"💍 Oila: <b>{info['families']}</b>\n"
        f"⏰ Eslatma: <b>{info['reminders']}</b>\n"
        f"🔑 Hisob: <b>{info['users']}</b>\n"
        f"🖼️ Rasm: <b>{info['photos']}</b>\n\n"
        + ("✅ To'liq zahira (format 3) — baza aynan shu holatga qaytadi."
           if info['full'] else
           "⚠️ Eski format — faqat shaxs, oila va eslatmalar tiklanadi.")
        + "\n\n<b>Rejimni tanlang:</b>\n"
          "➕ <b>Qo'shish</b> — mavjud ma'lumotlar o'chirilmaydi, yetishmaganlari qo'shiladi.\n"
          "🔄 <b>Almashtirish</b> — hozirgi shajara o'chirilib, ZIP dagi holat tiklanadi.",
        parse_mode='HTML',
        reply_markup=InlineKeyboardMarkup([
            [InlineKeyboardButton("➕ Qo'shib tiklash", callback_data='bkrest_merge')],
            [InlineKeyboardButton("🔄 To'liq almashtirish", callback_data='bkrest_confirm')],
            [InlineKeyboardButton("↩️ Bekor qilish", callback_data='bkrest_cancel')],
        ]),
    )


async def backup_mode_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """merge — darhol; replace — avval tasdiq so'raladi."""
    q = update.callback_query
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    action = q.data.split('_', 1)[1]

    if action == 'cancel':
        context.user_data.pop('backup_raw', None)
        await q.answer()
        await q.edit_message_text("↩️ Tiklash bekor qilindi.")
        return

    if action == 'confirm':
        await q.answer()
        await q.edit_message_text(
            "⚠️ <b>DIQQAT — TO'LIQ ALMASHTIRISH</b>\n\n"
            "Bazadagi hozirgi barcha shaxslar, oilalar, eslatmalar, taklifnomalar va "
            "havolalar <b>o'chiriladi</b> va ZIP dagi holat bilan almashtiriladi.\n"
            "Sizning hisobingiz saqlanadi.\n\n"
            "Bu amalni qaytarib bo'lmaydi. Davom etasizmi?",
            parse_mode='HTML',
            reply_markup=InlineKeyboardMarkup([
                [InlineKeyboardButton("🔄 Ha, almashtirish", callback_data='bkrest_replace')],
                [InlineKeyboardButton("↩️ Yo'q, bekor qilish", callback_data='bkrest_cancel')],
            ]),
        )
        return

    raw = context.user_data.get('backup_raw')
    if not raw:
        await q.answer("Fayl topilmadi — qaytadan yuboring", show_alert=True)
        return

    await q.answer("Tiklanmoqda…")
    await q.edit_message_text("⏳ Tiklanmoqda, biroz kuting…")
    try:
        result = await _restore(raw, action, tg_user.user_id)
    except Exception as e:
        logger.exception("Botda tiklash xatosi")
        await q.edit_message_text(f"❌ Tiklashda xato: {str(e)[:250]}")
        return
    finally:
        context.user_data.pop('backup_raw', None)

    await q.edit_message_text(
        "✅ <b>Tiklash yakunlandi</b>\n"
        "━━━━━━━━━━━━━━━━━━━━━━\n"
        f"Rejim: <b>{'to‘liq almashtirish' if action == 'replace' else 'qo‘shish'}</b> · "
        f"format {result.get('format')}\n"
        f"👥 Bazada: <b>{result.get('persons', 0)}</b> shaxs\n"
        f"📝 Yozilgan: {result.get('rows_written', 0)} · "
        f"yangilangan: {result.get('rows_updated', 0)}",
        parse_mode='HTML',
    )


# ─────────────────────────── rol boshqaruvi ───────────────────────────

@sync_to_async
def _role_rows():
    """Sayt hisoblari — rol bilan birga."""
    from apps.users.models import User
    return [
        {
            'id': u.id, 'username': u.username,
            'name': (f"{u.first_name} {u.last_name}".strip() or u.username),
            'role': u.role, 'role_label': u.role_label, 'is_superuser': u.is_superuser,
        }
        for u in User.objects.order_by('-is_superuser', 'role', 'username')
    ]


@sync_to_async
def _set_role(target_id: int, role: str, actor_id: int):
    """Saytdagi himoyalarning aynan o'zi — xato matni yoki None qaytaradi."""
    from apps.users.models import User
    if role not in dict(User.ROLE_CHOICES):
        return "Noma'lum rol"
    try:
        target = User.objects.get(pk=target_id)
    except User.DoesNotExist:
        return "Foydalanuvchi topilmadi"
    actor = User.objects.get(pk=actor_id)
    if target.pk == actor.pk:
        return "O'z rolingizni o'zgartira olmaysiz"
    if target.is_superuser and not actor.is_superuser:
        return "Bosh adminni faqat bosh admin o'zgartiradi"
    if target.role == User.ROLE_ADMIN and role != User.ROLE_ADMIN:
        others = User.objects.filter(role=User.ROLE_ADMIN).exclude(pk=target.pk).count()
        if others == 0:
            return "Saytda kamida bitta admin qolishi kerak"
    target.role = role
    target.save(update_fields=['role'])
    return None


def _roles_kb(rows):
    kb = []
    for r in rows:
        star = ' ★' if r['is_superuser'] else ''
        kb.append([InlineKeyboardButton(
            f"{ROLE_ICON.get(r['role'], '👤')} {r['name']}{star} — {r['role_label']}",
            callback_data=f"urole_{r['id']}")])
    return InlineKeyboardMarkup(kb or [[InlineKeyboardButton("—", callback_data='back_main')]])


async def handle_roles(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """🎭 Rollar menyusi — sayt hisoblari ro'yxati."""
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    rows = await _role_rows()
    counts = {}
    for r in rows:
        counts[r['role']] = counts.get(r['role'], 0) + 1
    await update.message.reply_text(
        "🎭 <b>ROLLAR</b>\n"
        "━━━━━━━━━━━━━━━━━━━━━━\n"
        f"🛡️ Admin: <b>{counts.get('admin', 0)}</b>  ·  "
        f"✍️ Moderator: <b>{counts.get('moderator', 0)}</b>  ·  "
        f"👤 Foydalanuvchi: <b>{counts.get('user', 0)}</b>\n\n"
        "🛡️ <b>Admin</b> — sozlamalar, foydalanuvchilar, zahira nusxa\n"
        "✍️ <b>Moderator</b> — shajarani tahrirlaydi\n"
        "👤 <b>Foydalanuvchi</b> — faqat ko'radi\n\n"
        "<i>Rolni o'zgartirish uchun hisobni tanlang:</i>",
        parse_mode='HTML',
        reply_markup=_roles_kb(rows),
    )


async def role_open_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Bitta hisob uchun rol tanlash tugmalari."""
    q = update.callback_query
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    uid = int(q.data.split('_')[1])
    rows = await _role_rows()
    row = next((r for r in rows if r['id'] == uid), None)
    if not row:
        await q.answer("Topilmadi", show_alert=True)
        return
    await q.answer()
    from apps.users.models import User
    kb = [[InlineKeyboardButton(
        f"{'◉' if row['role'] == v else '○'} {ROLE_ICON.get(v, '👤')} {label}",
        callback_data=f"usetrole_{uid}_{v}")] for v, label in User.ROLE_CHOICES]
    kb.append([InlineKeyboardButton("↩️ Ro'yxatga qaytish", callback_data='urole_back')])
    await q.edit_message_text(
        f"🎭 <b>{esc(row['name'])}</b>\n"
        f"Login: <code>{esc(row['username'])}</code>\n"
        f"Hozirgi rol: <b>{row['role_label']}</b>"
        + ("\n\n⚠️ Bu — bosh admin hisobi." if row['is_superuser'] else "")
        + "\n\nYangi rolni tanlang:",
        parse_mode='HTML',
        reply_markup=InlineKeyboardMarkup(kb),
    )


async def role_back_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    q = update.callback_query
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    await q.answer()
    rows = await _role_rows()
    await q.edit_message_text(
        "🎭 <b>ROLLAR</b>\n\n<i>Rolni o'zgartirish uchun hisobni tanlang:</i>",
        parse_mode='HTML', reply_markup=_roles_kb(rows))


async def role_set_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Rolni o'zgartiradi — saytdagi himoyalar bilan."""
    q = update.callback_query
    tg_user = await _admin_or_deny(update)
    if not tg_user:
        return
    _, uid, role = q.data.split('_', 2)
    err = await _set_role(int(uid), role, tg_user.user_id)
    if err:
        await q.answer(f"🚫 {err}", show_alert=True)
        return
    await q.answer("✅ Rol o'zgartirildi")
    rows = await _role_rows()
    row = next((r for r in rows if r['id'] == int(uid)), None)
    await q.edit_message_text(
        f"✅ <b>{esc(row['name'] if row else uid)}</b> uchun yangi rol: "
        f"<b>{row['role_label'] if row else role}</b>",
        parse_mode='HTML',
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("↩️ Ro'yxatga qaytish", callback_data='urole_back')]]),
    )
