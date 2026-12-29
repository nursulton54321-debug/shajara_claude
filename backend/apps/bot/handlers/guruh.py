"""
Bot qo'shilgan guruhlarni eslab qolish.

Telegram "bot qaysi guruhlarda" degan ro'yxatni bermaydi, shuning uchun
guruh ikki yo'l bilan yoziladi: botni guruhga qo'shganda o'zi yoki
guruhda /guruh yozilganda (bot oldin qo'shilgan bo'lsa).

Botni begona guruhga istalgan odam qo'sha oladi — faqat botda
tasdiqlangan a'zo ulagan guruh hisobga olinadi.
"""
from apps.bot.matn import esc
from apps.bot.models import BotGuruh, TelegramUser

GURUH = ('group', 'supergroup')


async def _azomi(odam) -> bool:
    return bool(odam) and await TelegramUser.objects.filter(
        telegram_id=odam.id, status=TelegramUser.STATUS_APPROVED).aexists()


async def _yoz(chat):
    await BotGuruh.objects.aupdate_or_create(
        chat_id=chat.id, defaults={'nomi': (chat.title or '')[:200], 'faol': True})


async def bot_holati(update, context):
    """my_chat_member: bot guruhga qo'shildi yoki chiqarildi."""
    z = update.my_chat_member
    if z.chat.type not in GURUH:
        return
    if z.new_chat_member.status in ('left', 'kicked'):
        await BotGuruh.objects.filter(chat_id=z.chat.id).aupdate(faol=False)
    elif await _azomi(z.from_user):
        await _yoz(z.chat)


async def guruh_buyrugi(update, context):
    chat = update.effective_chat
    if chat.type not in GURUH:
        await update.effective_message.reply_text(
            "Bu buyruq guruh ichida yoziladi: shundan keyin bot guruhga ham xabar yuboradi.")
        return
    if not await _azomi(update.effective_user):
        await update.effective_message.reply_text(
            "Guruhni faqat botda tasdiqlangan a'zo ulay oladi. "
            "Anonim admin rejimida yozgan bo'lsangiz, uni o'chirib qayta yozing.")
        return
    await _yoz(chat)
    await update.effective_message.reply_text(
        f"✅ <b>{esc(chat.title)}</b> guruhi ulandi.", parse_mode='HTML')
