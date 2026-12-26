"""Hisobga Telegram akkauntini bog'lash kaliti va yozuvi (bot tomoni: apps/bot/handlers/ulash.py)."""
import re
import time

from django.db import IntegrityError, transaction
from django.utils.crypto import constant_time_compare, salted_hmac

from .auth import MEHMON
from .models import User

BOSHI = 'ulash_'
MUDDAT = 60 * 60
# Bosh admin havolani odamga yuboradi — u darhol ochmasligi mumkin
MUDDAT_ADMIN = 24 * 60 * 60


def _imzo(user, muddat):
    # telegram_id imzoga kiradi: bog'langach (yoki uzilgach) eski havola o'zi bekor bo'ladi
    return salted_hmac('telegram-ulash', f'{user.pk}:{muddat}:{user.telegram_id}').hexdigest()[:32]


def kalit_yarat(user, amal_qiladi=MUDDAT) -> str:
    """Telegram /start parametri uchun: 64 belgidan qisqa, faqat [A-Za-z0-9_-]."""
    muddat = int(time.time()) + amal_qiladi
    return f'{user.pk}_{muddat}_{_imzo(user, muddat)}'


def hisobni_top(kalit):
    m = re.fullmatch(r'(\d{1,9})_(\d{10})_([0-9a-f]{32})', kalit or '')
    if not m or int(m[2]) < time.time():
        return None
    user = User.objects.filter(pk=m[1], is_active=True).exclude(username=MEHMON).first()
    if not user or not constant_time_compare(m[3], _imzo(user, m[2])):
        return None
    return user


def ulash(kalit, telegram_id, username, ism) -> str:
    """'ok' | 'band' (bu Telegram boshqa hisobda) | 'eskirgan'."""
    user = hisobni_top(kalit)
    if not user:
        return 'eskirgan'
    user.telegram_id = telegram_id
    user.telegram = f'@{username}' if username else ''
    user.telegram_ism = ism[:130]
    try:
        with transaction.atomic():
            user.save(update_fields=['telegram_id', 'telegram', 'telegram_ism'])
    except IntegrityError:
        return 'band'
    return 'ok'
