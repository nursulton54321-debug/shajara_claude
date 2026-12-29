"""
Telegram webhook'ini sirli kalit bilan ro'yxatdan o'tkazish.

Nega alohida modul: webhook manzilini ikki joy o'rnatadi — qo'lda
chaqiriladigan `/api/bot/set-webhook/` va server ko'tarilganda avtomatik
ishlaydigan `BotConfig.ready()`. Kalit ikkalasida bir xil bo'lishi shart,
aks holda bot xabar qabul qilmay qoladi.
"""
import json
import logging
import os
import urllib.parse
import urllib.request

from django.conf import settings

logger = logging.getLogger(__name__)


def backend_manzili() -> str:
    return (
        getattr(settings, 'BACKEND_URL', '')
        or os.environ.get('RENDER_EXTERNAL_URL', '')
        or os.environ.get('BACKEND_URL', '')
    ).rstrip('/')


def royxatdan_otkaz(drop_pending: bool = True) -> dict:
    """
    setWebhook chaqiradi va sirli kalitni ham yuboradi.

    Shundan keyin Telegram har bir so'rovda
    `X-Telegram-Bot-Api-Secret-Token` sarlavhasini qo'shadi —
    `telegram_webhook` o'sha sarlavhani tekshiradi.
    """
    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        return {'error': "TELEGRAM_BOT_TOKEN yo'q"}

    backend_url = backend_manzili()
    if not backend_url:
        return {'error': 'BACKEND_URL topilmadi'}

    webhook_url = f'{backend_url}/api/bot/webhook/'
    api = f'https://api.telegram.org/bot{token}'
    sir = getattr(settings, 'TELEGRAM_WEBHOOK_SECRET', '')

    natija = {}
    if drop_pending:
        with urllib.request.urlopen(
            f'{api}/deleteWebhook?drop_pending_updates=true', timeout=10
        ) as r:
            logger.info('[Bot] deleteWebhook: %s', json.loads(r.read()))

    so_rov = (
        f'{api}/setWebhook'
        f"?url={urllib.parse.quote(webhook_url, safe='')}"
        # my_chat_member — bot guruhga qo'shilgani yoki chiqarilgani
        '&allowed_updates=%5B%22message%22%2C%22callback_query%22%2C%22my_chat_member%22%5D'
    )
    if drop_pending:
        so_rov += '&drop_pending_updates=true'
    if sir:
        so_rov += f"&secret_token={urllib.parse.quote(sir, safe='')}"

    with urllib.request.urlopen(so_rov, timeout=10) as r:
        natija = json.loads(r.read())
    logger.info('[Bot] setWebhook: %s → %s (sir: %s)',
                natija, webhook_url, 'bor' if sir else "yo'q")
    natija['webhook_url'] = webhook_url
    natija['secret'] = bool(sir)
    return natija


def fonda_royxatdan_otkaz():
    """
    Server ko'tarilganda webhook'ni jimgina qayta ro'yxatdan o'tkazadi.

    Buni qilmasak eski webhook kalitsiz qolardi: Telegram sarlavha
    yubormasdi, `telegram_webhook` esa uni rad etardi — ya'ni yangi
    himoya o'rnatilgan zahoti bot gapirmay qolardi.
    """
    import threading

    def ishla():
        try:
            royxatdan_otkaz(drop_pending=False)
        except Exception as e:
            logger.warning('[Bot] webhook qayta ro\'yxatdan o\'tmadi: %s', e)

    threading.Thread(target=ishla, daemon=True).start()
