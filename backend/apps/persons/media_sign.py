"""
Rasm havolalarini imzolash.

Nega kerak: rasmlar `/media/<nom>` orqali uzatiladi va ilgari bu manzil
hammaga ochiq edi — nomni topgan odam oila suratlarini ko'ra olardi.
Oddiy "login talab qilamiz" yechimi bu yerda ishlamaydi: brauzerdagi
`<img src=...>` so'roviga JWT sarlavhasi qo'shilmaydi.

Shuning uchun manzilning o'ziga qisqa imzo qo'shiladi. Imzoni faqat
SECRET_KEY ni biladigan server yasay oladi, ya'ni havola API orqali
berilgandagina ishlaydi.

Muddati hafta chegarasiga yaxlitlanadi: shu muddat davomida havola
o'zgarmaydi, brauzer va service worker rasmni keshlab turaveradi.
"""
import hashlib
import hmac
import time

from django.conf import settings

# Imzo necha muddatga yaroqli (soniya). Yaxlitlash tufayli amalda
# 7-14 kun orasida bo'ladi.
MUDDAT = 7 * 24 * 60 * 60


def _oyna(hozir: float | None = None) -> int:
    """Muddat tugash vaqti — hafta chegarasiga yaxlitlangan."""
    hozir = time.time() if hozir is None else hozir
    return int(hozir // MUDDAT + 2) * MUDDAT


def _hisobla(nom: str, tugash: int) -> str:
    xom = f'{nom}:{tugash}'.encode()
    kalit = settings.SECRET_KEY.encode()
    return hmac.new(kalit, xom, hashlib.sha256).hexdigest()[:32]


def imzola(nom: str, hozir: float | None = None) -> str:
    """`<tugash>.<imzo>` qatorini qaytaradi."""
    tugash = _oyna(hozir)
    return f'{tugash}.{_hisobla(nom, tugash)}'


def tekshir(nom: str, qiymat: str, hozir: float | None = None) -> bool:
    """Imzo shu rasmga tegishli va muddati o'tmaganmi."""
    if not qiymat or '.' not in qiymat:
        return False
    tugash_str, _, imzo = qiymat.partition('.')
    try:
        tugash = int(tugash_str)
    except ValueError:
        return False
    hozir = time.time() if hozir is None else hozir
    if tugash < hozir:
        return False
    return hmac.compare_digest(imzo, _hisobla(nom, tugash))
