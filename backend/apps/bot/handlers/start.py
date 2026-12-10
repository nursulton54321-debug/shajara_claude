"""
/start handler — ConversationHandler ISHLATILMAYDI.
Holat DB da saqlanadi: TelegramUser.awaiting_invite_token
"""
import logging
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import (
    ContextTypes, ConversationHandler, CommandHandler,
    MessageHandler, filters, CallbackQueryHandler,
)

from apps.bot.models import TelegramUser, BotInvite
from apps.bot.keyboards import main_menu_keyboard, admin_menu_keyboard

logger = logging.getLogger(__name__)

WAITING_NAME = 1  # saqlanadi — add_person uchun kerak bo'lishi mumkin


async def _get_tg_user(telegram_id: int):
    try:
        return await TelegramUser.objects.select_related('user').aget(
            telegram_id=telegram_id
        )
    except TelegramUser.DoesNotExist:
        return None


def _is_admin(tg_user: TelegramUser) -> bool:
    """To'liq huquqli admin (rol = admin yoki superuser)."""
    if not tg_user or not tg_user.user:
        return False
    return tg_user.user.is_admin


def _can_edit(tg_user: TelegramUser) -> bool:
    """Shajarani tahrirlay oladimi — admin yoki moderator."""
    if not tg_user or not tg_user.user:
        return False
    return tg_user.user.can_edit


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    tg_id   = update.effective_user.id
    tg_name = update.effective_user.full_name or update.effective_user.username or ''

    tg_user = await _get_tg_user(tg_id)

    # ── Allaqachon tasdiqlangan ──────────────────────────────────
    if tg_user and tg_user.is_approved:
        is_admin  = _is_admin(tg_user)
        kb        = admin_menu_keyboard() if is_admin else main_menu_keyboard()
        role_icon = "👑 Admin" if is_admin else "👤 A'zo"
        await update.message.reply_text(
            f"🌳 *Shajara Botiga Xush Kelibsiz!*\n\n"
            f"Salom, *{tg_user.full_name}*!\n"
            f"Rol: {role_icon}\n\n"
            f"_Quyidagi bo'limlardan birini tanlang:_",
            parse_mode='Markdown',
            reply_markup=kb,
        )
        # Yarim qolgan yozuv borligini eslatish
        draft = context.bot_data.get('drafts', {}).get(tg_id)
        if draft:
            d          = draft.get('data', {})
            step_n     = draft.get('step_n', 1)
            step_label = draft.get('step_label', '')
            partial    = f"{d.get('last_name', '')} {d.get('first_name', '')}".strip() or "Noma'lum"
            from telegram import InlineKeyboardButton, InlineKeyboardMarkup
            kb2 = InlineKeyboardMarkup([[
                InlineKeyboardButton("▶️ Davom ettirish", callback_data='draft_resume_start'),
            ]])
            await update.message.reply_text(
                f"⏸ <b>Sizda to'ldirilmagan yozuv bor!</b>\n"
                f"👤 {partial}  •  <b>{step_n}/14 — {step_label}</b>\n\n"
                f"Davom ettirish uchun «➕ Shaxs qo'shish» tugmasini bosing.",
                parse_mode='HTML',
            )
        return ConversationHandler.END

    # ── Rad etilgan ──────────────────────────────────────────────
    if tg_user and tg_user.status == TelegramUser.STATUS_REJECTED:
        await update.message.reply_text(
            "Sizning so'rovingiz rad etilgan.\n"
            "Qo'shimcha ma'lumot uchun admin bilan bog'laning."
        )
        return ConversationHandler.END

    # ── Kutilmoqda — faqat holat eslatmasi ──────────────────────
    # Ism hali kutilayotgan bo'lsa bu yerga tushmaydi: u odam hali
    # so'rov yubormagan, shuning uchun quyida ism qayta so'raladi.
    if (tg_user and tg_user.status == TelegramUser.STATUS_PENDING
            and not tg_user.awaiting_name and not tg_user.awaiting_invite_token):
        await update.message.reply_text(
            "Sizning so'rovingiz admin tomonidan ko'rib chiqilmoqda.\n"
            "Tasdiqlangach xabar keladi."
        )
        return ConversationHandler.END

    # ── Invite tekshirish ────────────────────────────────────────
    args       = context.args or []
    invite_obj = None

    if args:
        token = args[0]
        if token.startswith('INV_'):
            token = token[4:]
        try:
            invite_obj = await BotInvite.objects.select_related('created_by').aget(
                token=token, is_used=False
            )
            if not invite_obj.is_valid:
                invite_obj = None
        except BotInvite.DoesNotExist:
            invite_obj = None

    # Eskirgan yoki yaroqsiz invite odamni to'xtatib qo'ymaydi —
    # ochiq qo'shilish bilan davom etadi, so'rovni baribir admin ko'radi.
    invite_token = invite_obj.token if invite_obj else ''

    # ── Holatni DB ga yozish ─────────────────────────────────────
    if tg_user is None:
        tg_user = await TelegramUser.objects.acreate(
            telegram_id=tg_id,
            telegram_name=tg_name,
            full_name='',
            status=TelegramUser.STATUS_PENDING,
            awaiting_invite_token=invite_token,
            awaiting_name=True,
        )
    else:
        tg_user.telegram_name         = tg_name
        tg_user.awaiting_invite_token = invite_token
        tg_user.awaiting_name         = True
        await tg_user.asave(update_fields=[
            'telegram_name', 'awaiting_invite_token', 'awaiting_name',
        ])

    first_name = update.effective_user.first_name or tg_name or "Mehmon"

    welcome = (
        "\n\n\n"
        "              🌳\n\n"
        f"*Assalomu alaykum, {first_name}\\!*\n\n"
        "⸻⸻⸻⸻⸻⸻\n\n"
        "         *Xush kelibsiz*\n"
        "  *Matayev & Abdumannonovlar*\n"
        "         *SHAJARASI*ga\\!\n\n"
        "⸻⸻⸻⸻⸻⸻\n\n"
        "👨‍👩‍👧‍👦  _Oila tariximizni birga saqlaymiz_\n\n\n"
        "📝 *Davom etish uchun*\n"
        "to'liq ism va familiyangizni yozing:\n\n"
        "     _Masalan: Nurislom Matayev_\n\n"
        "⚠️  _Haqiqiy ismingizni kiriting —_\n"
        "     _admin tekshiradi_"
    )
    await update.message.reply_text(welcome, parse_mode='MarkdownV2')
    return ConversationHandler.END


async def receive_name_db(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """
    DB dagi awaiting_invite_token bo'lgan foydalanuvchi ismini qabul qiladi.
    ConversationHandler ISHLATILMAYDI — oddiy MessageHandler.
    """
    tg_id = update.effective_user.id
    tg_user = await _get_tg_user(tg_id)

    if not tg_user or not (tg_user.awaiting_name or tg_user.awaiting_invite_token):
        return  # bu handler uchun emas

    full_name = update.message.text.strip()

    if len(full_name) < 3:
        await update.message.reply_text(
            "Ism kamida 3 ta harfdan iborat bo'lishi kerak. Qaytadan kiriting:"
        )
        return

    if len(full_name) > 100:
        await update.message.reply_text("Ism juda uzun. Qaytadan kiriting:")
        return

    # Invite tokenni yuklash — invitesiz (ochiq link orqali) ham bo'lishi mumkin
    invite_obj = None
    if tg_user.awaiting_invite_token:
        try:
            invite_obj = await BotInvite.objects.select_related('created_by').aget(
                token=tg_user.awaiting_invite_token
            )
        except BotInvite.DoesNotExist:
            invite_obj = None

    # TelegramUser yangilash
    tg_user.full_name             = full_name
    tg_user.status                = TelegramUser.STATUS_PENDING
    tg_user.awaiting_invite_token = ''
    tg_user.awaiting_name         = False
    if invite_obj and invite_obj.created_by:
        tg_user.invited_by = invite_obj.created_by
    await tg_user.asave(update_fields=[
        'full_name', 'status', 'awaiting_invite_token', 'awaiting_name', 'invited_by',
    ])

    # Invite ishlatilgan deb belgilash
    if invite_obj:
        invite_obj.is_used = True
        invite_obj.used_by = tg_user
        await invite_obj.asave()

    # Barcha adminlarga xabar yuborish
    yuborildi = await _notify_admins(
        context, tg_user,
        invite_obj=invite_obj,
        username=update.effective_user.username or '',
    )

    if yuborildi:
        await update.message.reply_text(
            f"✅ *So'rovingiz Yuborildi!*\n\n"
            f"Salom, *{full_name}*!\n\n"
            "⏳ Admin tasdiqlashini kuting.\n"
            "Tasdiqlangandan so'ng darhol xabar keladi 🔔",
            parse_mode='Markdown',
        )
    else:
        # Admin topilmasa so'rov jim qolib ketmasin — odam nima qilishni bilsin
        logger.error("[Bot] Yangi so'rov keldi, lekin xabar yuboradigan admin yo'q!")
        await update.message.reply_text(
            f"✅ *So'rovingiz saqlandi.*\n\n"
            f"Salom, *{full_name}*!\n\n"
            "⚠️ Hozir so'rovni ko'radigan admin topilmadi.\n"
            "Oila a'zolaringizdan biriga ayting — u sizni tasdiqlasin.",
            parse_mode='Markdown',
        )


async def _notify_admins(context: ContextTypes.DEFAULT_TYPE, tg_user: TelegramUser,
                         invite_obj=None, username: str = '') -> int:
    """Barcha adminlarga so'rov yuboradi. Nechta adminga yetib borgani qaytadi."""
    if invite_obj and invite_obj.created_by:
        qayerdan = f"✉️ Taklif qildi: {invite_obj.created_by.full_name}"
    elif invite_obj:
        qayerdan = "✉️ Taklif linki orqali"
    else:
        qayerdan = "📥 Umumiy link orqali"

    text = (
        f"🔔 *Yangi A'zolik So'rovi*\n"
        f"━━━━━━━━━━━━━━━\n\n"
        f"👤 Ism: *{tg_user.full_name}*\n"
        f"🆔 Telegram ID: `{tg_user.telegram_id}`"
        # telegram_name — ko'rsatiladigan ism, @ qo'shilmaydi;
        # haqiqiy login faqat username bo'lsa yoziladi
        + (f"\n💬 Telegramda: {tg_user.telegram_name}" if tg_user.telegram_name else "")
        + (f"\n🔗 @{username}" if username else "")
        + f"\n{qayerdan}"
        + f"\n\nBu shaxsni shajara botiga qabul qilasizmi?"
    )
    kb = InlineKeyboardMarkup([[
        InlineKeyboardButton("✅ Tasdiqlash", callback_data=f"approve_{tg_user.telegram_id}"),
        InlineKeyboardButton("❌ Rad etish",  callback_data=f"reject_{tg_user.telegram_id}"),
    ]])

    yuborildi = 0
    async for admin in TelegramUser.objects.select_related('user').filter(
        status=TelegramUser.STATUS_APPROVED
    ):
        if not _is_admin(admin):
            continue
        try:
            await context.bot.send_message(
                chat_id=admin.telegram_id,
                text=text,
                parse_mode='Markdown',
                reply_markup=kb,
            )
            yuborildi += 1
            logger.info(f"[Bot] Admin {admin.telegram_id} ga so'rov xabari yuborildi")
        except Exception as e:
            logger.warning(f"Admin {admin.telegram_id} ga xabar yuborib bo'lmadi: {e}")
    return yuborildi


async def approve_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query        = update.callback_query
    await query.answer()
    admin_tg_id  = query.from_user.id
    target_tg_id = int(query.data.split('_')[1])

    admin_tg_user = await _get_tg_user(admin_tg_id)
    if not admin_tg_user or not _is_admin(admin_tg_user):
        await query.answer("Sizda admin huquqi yo'q.", show_alert=True)
        return

    tg_user = await _get_tg_user(target_tg_id)
    if not tg_user:
        await query.edit_message_text("Foydalanuvchi topilmadi.")
        return

    if tg_user.is_approved:
        await query.edit_message_text(f"{tg_user.full_name} allaqachon tasdiqlangan.")
        return

    await tg_user.aapprove(approved_by=admin_tg_user)

    await query.edit_message_text(
        f"✅ *{tg_user.full_name}* muvaffaqiyatli tasdiqlandi!\n"
        f"👑 Admin: {admin_tg_user.full_name}",
        parse_mode='Markdown',
    )

    try:
        await context.bot.send_message(
            chat_id=target_tg_id,
            text=(
                f"🎉 *Tabriklaymiz, {tg_user.full_name}!*\n\n"
                f"Admin sizni shajara botiga qabul qildi.\n\n"
                f"🌳 Endi oilangiz shajara daraxtini ko'rish,\n"
                f"➕ yangi a'zolar qo'shish va\n"
                f"📊 statistika ko'rish imkoniyatiga egasiz!\n\n"
                f"_Quyidagi menyudan boshlang_ 👇"
            ),
            parse_mode='Markdown',
            reply_markup=main_menu_keyboard(),
        )
    except Exception as e:
        logger.warning(f"Foydalanuvchi {target_tg_id} ga xabar yuborib bo'lmadi: {e}")


async def reject_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query        = update.callback_query
    await query.answer()
    admin_tg_id  = query.from_user.id
    target_tg_id = int(query.data.split('_')[1])

    admin_tg_user = await _get_tg_user(admin_tg_id)
    if not admin_tg_user or not _is_admin(admin_tg_user):
        await query.answer("Sizda admin huquqi yo'q.", show_alert=True)
        return

    tg_user = await _get_tg_user(target_tg_id)
    if not tg_user:
        await query.edit_message_text("Foydalanuvchi topilmadi.")
        return

    await tg_user.areject()

    await query.edit_message_text(
        f"❌ *{tg_user.full_name}* so'rovi rad etildi.\n"
        f"👑 Admin: {admin_tg_user.full_name}",
        parse_mode='Markdown',
    )

    try:
        await context.bot.send_message(
            chat_id=target_tg_id,
            text=(
                "😔 Afsuski, so'rovingiz rad etildi.\n\n"
                "Qo'shimcha ma'lumot yoki savol uchun\n"
                "admin bilan to'g'ridan-to'g'ri bog'laning."
            ),
        )
    except Exception as e:
        logger.warning(f"Rad xabari yuborib bo'lmadi: {e}")


def get_start_conversation():
    """
    ConversationHandler emas — faqat /start CommandHandler qaytaradi.
    Ism qabul qilish receive_name_db orqali (oddiy MessageHandler, DB holati).
    """
    return CommandHandler('start', start)
