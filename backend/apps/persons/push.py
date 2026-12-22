"""Brauzer bildirishnomalari (Web Push) — kunlik eslatma shu yerdan yuboriladi."""
import json
import logging

from django.conf import settings

logger = logging.getLogger(__name__)

# Telefon soat 08:00 da o'chiq bo'lsa, xabar shu vaqtgacha kutib turadi.
# Berilmasa push xizmati oflayn qurilmaga xabarni umuman yetkazmaydi.
TTL = 12 * 60 * 60


def hammaga_yubor(xabarlar, user=None) -> tuple[int, int]:
    """
    Xabarlarni barcha obunalarga yuboradi (`user` berilsa — faqat unikiga).

    @param xabarlar  [{'title', 'body', 'url'}, ...]
    @returns (yuborilgan, xatolar)
    """
    from .models import PushSubscription

    if not xabarlar:
        return 0, 0
    if not settings.VAPID_PRIVATE_KEY:
        logger.warning("[Push] VAPID_PRIVATE_KEY yo'q — yuborilmadi")
        return 0, 0

    from pywebpush import WebPushException, webpush

    yuborilgan = xatolar = 0
    obunalar = PushSubscription.objects.filter(user__is_active=True)
    if user is not None:
        obunalar = obunalar.filter(user=user)
    for sub in obunalar:
        for x in xabarlar:
            try:
                webpush(
                    subscription_info={'endpoint': sub.endpoint,
                                       'keys': {'p256dh': sub.p256dh, 'auth': sub.auth}},
                    data=json.dumps(x),
                    vapid_private_key=settings.VAPID_PRIVATE_KEY,
                    # webpush lug'atni o'zgartiradi — har safar yangisi kerak
                    vapid_claims={'sub': f'mailto:{settings.VAPID_CLAIMS_EMAIL}'},
                    ttl=TTL,
                    # Uyqudagi Android telefonni ham uyg'otadi
                    headers={'Urgency': 'high'},
                    timeout=10,
                )
                yuborilgan += 1
            except Exception as e:
                # Bitta qurilmadagi xato qolganlarni to'xtatmasin
                xatolar += 1
                javob = e.response if isinstance(e, WebPushException) else None
                kod = getattr(javob, 'status_code', None)
                logger.warning("[Push] obuna #%s ga yuborilmadi: %s", sub.pk, kod or type(e).__name__)
                if kod in (404, 410):      # obuna bekor qilingan
                    sub.delete()
                break
    return yuborilgan, xatolar
