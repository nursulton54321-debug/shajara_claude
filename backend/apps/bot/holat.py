"""
Bot holatini bazada saqlash.

Muammo: `context.user_data` va `bot_data` faqat RAM da edi. Render
bepul tarifida server tinch turganda uxlab qoladi va uyg'onganda
jarayon noldan boshlanadi. Natijada yarmida qolgan ish yo'qolardi:
odam "Shaxs qo'shish" ni boshlab, o'n qadamni to'ldirib qo'yadi,
keyin bot "qaysi qadam" ekanini butunlay unutadi va javoblar
menyuga tushib ketadi.

PTB ning tayyor `PicklePersistence` i bu yerda yaramaydi — u faylga
yozadi, Render diski esa o'tkinchi: qayta ishga tushganda fayl ham
yo'qoladi. Shuning uchun holat Postgres ga yoziladi.

Qiymatlar JSON ko'rinishida saqlanadi (pickle emas): bazadagi
ma'lumot o'qiladigan bo'lib qoladi va pickle ning xavfi yo'q.
Bot saqlayotgan hamma narsa — bool, son, satr, lug'at — JSON ga
sig'adi.
"""
import json
import logging
from typing import Any, Optional

from asgiref.sync import sync_to_async
from telegram.ext import BasePersistence, PersistenceInput

logger = logging.getLogger(__name__)

# Bu kalitlar saqlanmaydi:
#   persons_cache — shaxslar ro'yxatining keshi. Qayta yuklash arzon,
#                   eskisini saqlash esa zararli: o'zgargan ma'lumot
#                   ko'rsatiladi.
#   backup_raw    — yuklangan ZIP ning baytlari. JSON ga sig'maydi va
#                   o'nlab megabayt bo'lishi mumkin.
TEGMASLIK_KALITLAR = {'persons_cache', 'backup_raw'}


def _tozala(data: dict) -> dict:
    """Saqlanmaydigan va JSON ga sig'maydigan kalitlarni chiqarib tashlaydi."""
    natija = {}
    for k, v in (data or {}).items():
        if k in TEGMASLIK_KALITLAR:
            continue
        try:
            json.dumps(v)
        except (TypeError, ValueError):
            # Bitta kalit tufayli butun holat yo'qolmasligi kerak
            logger.warning("[Holat] '%s' JSON ga sig'madi — saqlanmadi", k)
            continue
        natija[k] = v
    return natija


class BazaHolati(BasePersistence):
    """Holatni apps.bot.models.BotHolat jadvalida saqlaydi."""

    def __init__(self, update_interval: float = 60):
        super().__init__(
            store_data=PersistenceInput(
                bot_data=True,
                chat_data=True,
                user_data=True,
                # callback_data saqlanmaydi: bot arbitrary_callback_data
                # ishlatmaydi, hamma tugma oddiy satr yuboradi.
                callback_data=False,
            ),
            update_interval=update_interval,
        )

    # ── Bazaga kirish (sinxron qism) ────────────────────────────────

    @staticmethod
    def _oqi(tur: str) -> dict:
        from apps.bot.models import BotHolat
        return {
            q.kalit: q.qiymat
            for q in BotHolat.objects.filter(tur=tur)
        }

    @staticmethod
    def _yoz(tur: str, kalit: str, qiymat: Any) -> None:
        from apps.bot.models import BotHolat
        BotHolat.objects.update_or_create(
            tur=tur, kalit=str(kalit), defaults={'qiymat': qiymat})

    @staticmethod
    def _ochir(tur: str, kalit: str) -> None:
        from apps.bot.models import BotHolat
        BotHolat.objects.filter(tur=tur, kalit=str(kalit)).delete()

    # ── user_data ───────────────────────────────────────────────────

    async def get_user_data(self) -> dict:
        xom = await sync_to_async(self._oqi)('user')
        return {int(k): v for k, v in xom.items() if str(k).lstrip('-').isdigit()}

    async def update_user_data(self, user_id: int, data: dict) -> None:
        await sync_to_async(self._yoz)('user', user_id, _tozala(data))

    async def drop_user_data(self, user_id: int) -> None:
        await sync_to_async(self._ochir)('user', user_id)

    async def refresh_user_data(self, user_id: int, user_data: dict) -> None:
        # Holatni faqat shu jarayon o'zgartiradi (gunicorn workers = 1),
        # shuning uchun qayta o'qishning hojati yo'q.
        return None

    # ── chat_data ───────────────────────────────────────────────────

    async def get_chat_data(self) -> dict:
        xom = await sync_to_async(self._oqi)('chat')
        return {int(k): v for k, v in xom.items() if str(k).lstrip('-').isdigit()}

    async def update_chat_data(self, chat_id: int, data: dict) -> None:
        await sync_to_async(self._yoz)('chat', chat_id, _tozala(data))

    async def drop_chat_data(self, chat_id: int) -> None:
        await sync_to_async(self._ochir)('chat', chat_id)

    async def refresh_chat_data(self, chat_id: int, chat_data: dict) -> None:
        return None

    # ── bot_data ────────────────────────────────────────────────────

    async def get_bot_data(self) -> dict:
        xom = await sync_to_async(self._oqi)('bot')
        return xom.get('bot_data') or {}

    async def update_bot_data(self, data: dict) -> None:
        await sync_to_async(self._yoz)('bot', 'bot_data', _tozala(data))

    async def refresh_bot_data(self, bot_data: dict) -> None:
        return None

    # ── Suhbat holatlari ────────────────────────────────────────────
    #
    # Kalit — tuple (chat_id, user_id). JSON da tuple yo'q, shuning
    # uchun ro'yxat sifatida yoziladi va o'qishda qaytarib tuple
    # qilinadi: PTB kalitni aynan tuple deb izlaydi.

    async def get_conversations(self, name: str) -> dict:
        xom = await sync_to_async(self._oqi)('suhbat')
        saqlangan = xom.get(name) or {}
        natija = {}
        for k, holat in saqlangan.items():
            try:
                natija[tuple(json.loads(k))] = holat
            except (TypeError, ValueError):
                logger.warning("[Holat] suhbat kaliti o'qilmadi: %r", k)
        return natija

    async def update_conversation(self, name: str, key: tuple,
                                  new_state: Optional[object]) -> None:
        def ishla():
            from apps.bot.models import BotHolat
            yozuv, _ = BotHolat.objects.get_or_create(
                tur='suhbat', kalit=name, defaults={'qiymat': {}})
            holatlar = dict(yozuv.qiymat or {})
            jk = json.dumps(list(key))
            if new_state is None:
                holatlar.pop(jk, None)
            else:
                holatlar[jk] = new_state
            yozuv.qiymat = holatlar
            yozuv.save(update_fields=['qiymat', 'yangilangan'])

        await sync_to_async(ishla)()

    # ── callback_data (ishlatilmaydi) ───────────────────────────────

    async def get_callback_data(self):
        return None

    async def update_callback_data(self, data) -> None:
        return None

    # ── flush ───────────────────────────────────────────────────────

    async def flush(self) -> None:
        # Har yozuv darhol bazaga ketadi — yig'ib turilgan narsa yo'q.
        return None
