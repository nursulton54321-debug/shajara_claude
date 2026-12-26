"""Mustaqil ro'yxatdan o'tish: hisob savoli va adminga xabar."""
import html
import logging
import random
import secrets
import threading

from django.conf import settings
from django.core import signing
from django.core.cache import cache
from django.db import connections, transaction
from django.db.models import Q
from django.utils.crypto import constant_time_compare, salted_hmac

logger = logging.getLogger(__name__)

SAVOL_MUDDATI = 10 * 60
_TUZ = 'royxat-hisob-savoli'
SAYT = 'https://shajara-frontend.onrender.com'


# ── Hisob savoli ─────────────────────────────────────────────────

def _imzo(nonce, javob):
    return salted_hmac(_TUZ, f'{nonce}:{javob}').hexdigest()


def savol_yarat() -> dict:
    """
    Kichik misol va uning kaliti. Javob kalit ichida ochiq turmaydi:
    unda faqat SECRET_KEY bilan olingan izi bor.
    """
    amal = random.choice('+-×')
    if amal == '×':
        a, b = random.randint(2, 9), random.randint(2, 5)
        javob = a * b
    else:
        a, b = random.randint(5, 20), random.randint(1, 9)
        if amal == '-' and b > a:
            a, b = b, a
        javob = a + b if amal == '+' else a - b
    nonce = secrets.token_hex(8)
    return {
        'savol': f'{a} {amal} {b}',
        'kalit': signing.dumps([nonce, _imzo(nonce, javob)], salt=_TUZ),
    }


def javob_togri(kalit, javob) -> bool:
    """Har bir savolga bir marta urinish: kalit birinchi tekshiruvda sarflanadi."""
    try:
        nonce, imzo = signing.loads(str(kalit or ''), salt=_TUZ, max_age=SAVOL_MUDDATI)
        javob = int(str(javob).strip())
    except (signing.BadSignature, ValueError, TypeError):
        return False
    if not cache.add(f'royxat-savol:{nonce}', 1, SAVOL_MUDDATI):
        return False
    return constant_time_compare(_imzo(nonce, javob), imzo)


# ── Adminga xabar ────────────────────────────────────────────────

def _fonda(ish):
    """Telegram va push xizmatlari sekin javob bersa, foydalanuvchi kutmasin."""
    def yur():
        try:
            ish()
        except Exception as e:
            logger.error("[Royxat] adminga xabar yuborilmadi: %s", type(e).__name__)
        finally:
            connections.close_all()
    threading.Thread(target=yur, daemon=True).start()


def _telegram(sarlavha, matn, url):
    import requests
    from apps.persons.backup import _admin_chat_ids

    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        return
    for chat_id in _admin_chat_ids():
        try:
            res = requests.post(f'https://api.telegram.org/bot{token}/sendMessage', json={
                'chat_id': chat_id, 'parse_mode': 'HTML',
                'text': f'<b>{html.escape(sarlavha)}</b>\n\n{html.escape(matn)}',
                'reply_markup': {'inline_keyboard': [[
                    {'text': "👥 Saytda ko'rish", 'url': f'{SAYT}{url}'},
                ]]},
            }, timeout=15)
            if not res.ok:
                logger.warning("[Royxat] Telegram xabari o'tmadi: %s", res.status_code)
        except requests.RequestException as e:
            # Xato matnida token bor manzil bo'ladi — faqat turi yoziladi
            logger.warning("[Royxat] Telegram xabari o'tmadi: %s", type(e).__name__)


def _push(sarlavha, matn, url):
    from apps.persons.push import hammaga_yubor
    from .models import User

    adminlar = User.objects.filter(is_active=True).filter(Q(is_superuser=True) | Q(role=User.ROLE_ADMIN))
    for admin in adminlar:
        hammaga_yubor([{'title': sarlavha, 'body': matn, 'url': url}], user=admin)


def adminga_xabar(sarlavha, matn, url='/admin/users'):
    """Barcha adminlarga Telegram va brauzer bildirishnomasi (yozuv saqlangach)."""
    def yubor():
        for kanal in (_telegram, _push):
            try:
                kanal(sarlavha, matn, url)
            except Exception as e:
                logger.error("[Royxat] %s xatosi: %s", kanal.__name__, type(e).__name__)
    transaction.on_commit(lambda: _fonda(yubor))


def yangi_azo_xabari(user):
    ism = user.get_full_name().strip() or user.username
    # Login oldiga @ qo'yilmaydi: Telegram uni begona odamning akkauntiga havola qilib yuboradi
    adminga_xabar("👤 Yangi foydalanuvchi", f"{ism} saytda ro'yxatdan o'tdi.\nSayt logini: {user.username}")
