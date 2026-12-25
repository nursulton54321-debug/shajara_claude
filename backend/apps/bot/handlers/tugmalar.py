"""
Asosiy menyu tugmalari — webhook ham, polling ham shu ro'yxatdan o'qiydi.
"""
from apps.bot.handlers.admin_tools import handle_backup, handle_roles
from apps.bot.handlers.hujjat import handle_a3, handle_a4, handle_kitob
from apps.bot.handlers.menu import (
    handle_dashboard, handle_my_profile, handle_persons, handle_reminders,
    handle_tree, handle_users, handle_web,
)
from apps.bot.handlers.start import _get_tg_user, _is_admin
from apps.bot.handlers.statistika import handle_stats
from apps.bot.keyboards import admin_menu_keyboard, main_menu_keyboard

TUGMALAR = {
    '👥 Shaxslar':      handle_persons,
    '🌳 Daraxt':        handle_tree,
    '📈 Statistika':    handle_stats,
    '🔔 Eslatma':       handle_reminders,
    '👤 Profilim':      handle_my_profile,
    '📖 Kitob':         handle_kitob,
    '📄 A4 varaq':      handle_a4,
    '🗺️ A3 varaq':      handle_a3,
    '🌐 Saytni ochish': handle_web,
    '📊 Dashboard':     handle_dashboard,
    "🔑 A'zolar":       handle_users,
    '🎭 Rollar':        handle_roles,
    '🛡️ Zahira':        handle_backup,
}

# Telegram eski menyuni foydalanuvchida o'zi yangilamaydi. Eski nom
# bosilganda bo'lim ochiladi va yangi menyu ham yuboriladi.
ESKI_NOMLAR = {
    '🌳 Shajara daraxti':   '🌳 Daraxt',
    '🔔 Eslatmalar':        '🔔 Eslatma',
    '👤 Mening profilim':   '👤 Profilim',
    '👤 Foydalanuvchilar':  "🔑 A'zolar",
    '🛡️ Zahira nusxa':      '🛡️ Zahira',
    "🌐 Veb saytga o'tish": '🌐 Saytni ochish',
}

async def _yangi_menyu(update):
    tg_user = await _get_tg_user(update.effective_user.id)
    if not tg_user or not tg_user.is_approved:
        return
    kb = admin_menu_keyboard() if _is_admin(tg_user) else main_menu_keyboard()
    await update.message.reply_text(
        "✨ Menyu yangilandi: 📖 Kitob, 📄 A4 va 🗺️ A3 varaq qo'shildi.", reply_markup=kb)


async def tugma_bosildi(update, context, text: str):
    nom = ESKI_NOMLAR.get(text, text)
    fn = TUGMALAR.get(nom)
    if not fn:
        return
    if nom != text:
        await _yangi_menyu(update)
    await fn(update, context)
