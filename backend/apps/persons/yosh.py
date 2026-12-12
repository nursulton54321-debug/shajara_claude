"""
Yosh hisobi — bitta joyda.

Ilgari har joyda `(oxiri - boshi).days // 365` yozilgan edi. Bu
kabisa kunlari tufayli yoshni tug'ilgan kundan OLDIN bir yil ko'p
ko'rsatadi: 1900-01-01 da tug'ilgan odam 1904-12-31 da 5 yoshda
chiqardi (to'g'risi 4). Tekshirdim — tug'ilgan kun oldidagi 60 kun
oynasida holatlarning 20.6% ida xato bo'lgan.

Frontend esa buning aksi bilan — o'rtacha yil uzunligi (365.25)
bilan — hisoblab, tug'ilgan kunining o'zida bir yil KAM ko'rsatardi.
Ya'ni bir odamning yoshi sayt va bot orasida farq qilardi.

To'g'ri usul — kalendar: yillar ayirmasi, so'ng tug'ilgan kun shu
yilda kelgan-kelmaganiga qarab bir yil olib tashlash.
"""
from __future__ import annotations

from datetime import date


def yosh_hisobla(boshi: date | None, oxiri: date | None) -> int | None:
    """`boshi` dan `oxiri` gacha to'liq yillar soni."""
    if not boshi or not oxiri:
        return None
    return oxiri.year - boshi.year - ((oxiri.month, oxiri.day) < (boshi.month, boshi.day))
