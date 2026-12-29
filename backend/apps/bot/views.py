"""
Telegram webhook view — polling o'rniga webhook rejimi.
Global persistent app + background event loop — ConversationHandler holati saqlanadi.
"""
import hmac
import json
import logging
import asyncio
import threading
import time

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from django.conf import settings

logger = logging.getLogger(__name__)

# ── Global bot event loop va app (bir marta yaratiladi) ──────────────────────
_bot_loop: asyncio.AbstractEventLoop | None = None
_bot_loop_thread: threading.Thread | None = None
_bot_app = None
_bot_lock = threading.Lock()

# ── Yuklanish nazorati ──────────────────────────────────────────────────────
#
# Webhook endi natijani KUTMAYDI (pastda sababi bor), shuning uchun
# navbatning cheksiz o'sib ketmasligini o'zimiz kuzatamiz. Chegaradan
# oshsa 429 qaytaramiz: Telegram keyinroq qayta yuboradi.
NAVBAT_CHEGARASI = 50
_navbat = 0
_navbat_lock = threading.Lock()

# App init yiqilsa (noto'g'ri token, Telegram javob bermasa) har
# webhook'da qaytadan urinish saytni muzlatadi — shuning uchun
# yiqilgandan keyin bir muddat urinmaymiz.
INIT_KUTISH = 60.0
_init_xato_vaqti = 0.0

# Xabarlar KELGAN TARTIBDA ishlanishi kerak: ConversationHandler
# holati shunga bog'liq ("ismni kiriting" -> javob -> "sanani kiriting").
# Ilgari tartib worker'ni bloklash hisobiga saqlanardi; endi bloklash
# yo'q, shuning uchun tartibni aniq lock bilan ta'minlaymiz.
# Lock bot loop'ida yaratiladi (loop bitta thread — poyga yo'q).
_ishlov_lock = None


def _get_bot_loop() -> asyncio.AbstractEventLoop:
    """Fon threadda doimiy ishlaydigan event loop. Thread o'lsa qayta yaratadi."""
    global _bot_loop, _bot_loop_thread, _bot_app
    if (_bot_loop is None or _bot_loop.is_closed()
            or _bot_loop_thread is None or not _bot_loop_thread.is_alive()):
        if _bot_loop and not _bot_loop.is_closed():
            try:
                _bot_loop.call_soon_threadsafe(_bot_loop.stop)
            except Exception:
                pass
        _bot_loop = asyncio.new_event_loop()
        _bot_loop_thread = threading.Thread(target=_bot_loop.run_forever, daemon=True, name='bot-loop')
        _bot_loop_thread.start()
        _bot_app = None  # loop yangilandi — app ham qayta yaratilsin
        global _ishlov_lock
        _ishlov_lock = None  # eski loop'ning lock'i yangisida ishlamaydi
        logger.info("[Bot] background event loop (re)started")
    return _bot_loop


def _ensure_app():
    """
    Global Application — bir marta init, keyin qayta ishlatiladi.

    Init yiqilgan bo'lsa darhol qayta urinmaymiz: noto'g'ri token yoki
    Telegram javob bermayotgan holatda har webhook 15 sekund kutib,
    yagona gunicorn worker'ini band qilib turardi.
    """
    global _bot_app, _init_xato_vaqti
    if _bot_app is not None:
        return _bot_app
    if time.monotonic() - _init_xato_vaqti < INIT_KUTISH:
        return None
    with _bot_lock:
        if _bot_app is not None:
            return _bot_app
        if time.monotonic() - _init_xato_vaqti < INIT_KUTISH:
            return None
        from telegram.ext import Application

        async def _build():
            token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
            # Holat bazaga yoziladi: Render uxlab qolsa ham yarmida
            # qolgan ish yo'qolmaydi (apps/bot/holat.py).
            from apps.bot.holat import BazaHolati
            app = (
                Application.builder()
                .token(token)
                .updater(None)
                .job_queue(None)
                .persistence(BazaHolati())
                .build()
            )
            _register_handlers(app)
            await app.initialize()
            logger.info("[Bot] global app initialized")
            return app

        loop = _get_bot_loop()
        future = asyncio.run_coroutine_threadsafe(_build(), loop)
        try:
            _bot_app = future.result(timeout=15)
        except Exception as e:
            logger.error(f"[Bot] app init xato: {e}", exc_info=True)
            _bot_app = None
            _init_xato_vaqti = time.monotonic()
    return _bot_app


def _sir_togrimi(request) -> bool:
    """
    So'rov haqiqatan Telegramdanmi.

    `setWebhook` ga `secret_token` berilgan bo'lsa, Telegram har bir
    so'rovda shu kalitni `X-Telegram-Bot-Api-Secret-Token` sarlavhasida
    qaytaradi. Ilgari hech qanday tekshiruv yo'q edi: manzilni bilgan
    istalgan odam bot nomidan soxta xabar yuborishi mumkin edi.
    """
    kutilgan = getattr(settings, 'TELEGRAM_WEBHOOK_SECRET', '')
    if not kutilgan:
        # Kalit yo'q bo'lsa tekshirib bo'lmaydi (masalan lokal sinov).
        return True
    kelgan = request.headers.get('X-Telegram-Bot-Api-Secret-Token', '')
    return hmac.compare_digest(kelgan, kutilgan)


@csrf_exempt
@require_POST
def telegram_webhook(request):
    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        return JsonResponse({'error': 'token yo\'q'}, status=400)

    if not _sir_togrimi(request):
        logger.warning('[Bot] webhook: sirli kalit mos emas')
        return JsonResponse({'error': 'Ruxsat yo\'q'}, status=403)

    try:
        data = json.loads(request.body)
    except Exception:
        return JsonResponse({'error': 'JSON xato'}, status=400)

    try:
        from telegram import Update

        app = _ensure_app()
        if app is None:
            return JsonResponse({'error': 'bot ishga tushmadi'}, status=500)

        loop = _get_bot_loop()

        async def process():
            global _ishlov_lock
            if _ishlov_lock is None:
                _ishlov_lock = asyncio.Lock()
            # Navbatma-navbat: suhbat holati tartibga bog'liq
            async with _ishlov_lock:
                # ORM bot loop'da yagona executor thread'ida ishlaydi — Django
                # u yerdagi ulanishni o'zi yopmaydi, Neon esa bo'sh ulanishni
                # uzib qo'yadi.
                from asgiref.sync import sync_to_async
                from django.db import close_old_connections
                await sync_to_async(close_old_connections)()
                try:
                    update = Update.de_json(data, app.bot)
                    await app.process_update(update)
                    # Webhook rejimida `app.start()` chaqirilmaydi, ya'ni
                    # PTB ning davriy saqlash jobi ishlamaydi. Shuning
                    # uchun har xabardan keyin o'zimiz yozamiz: jarayon
                    # keyingi daqiqada o'lib qolishi mumkin.
                    await app.update_persistence()
                finally:
                    await sync_to_async(close_old_connections)()

        # ── Natijani KUTMAYMIZ ──────────────────────────────────────
        #
        # Ilgari shu yerda `future.result(timeout=30)` turardi.
        # gunicorn.conf.py da `workers = 1`, ya'ni bot bitta xabarni
        # ishlagancha BUTUN SAYT javob bermasdi. Ishlov 30 sekunddan
        # oshsa esa 500 qaytarardi va Telegram xabarni qaytadan
        # yuborardi — natijada bir xabar ikki marta ishlanardi.
        #
        # Telegram'ga 200 yetarli: u xabarni qabul qilingan deb
        # hisoblaydi. Ishlov bot loop'ida davom etadi, xatosi esa
        # logga tushadi.
        global _navbat
        with _navbat_lock:
            if _navbat >= NAVBAT_CHEGARASI:
                logger.warning('[Bot] navbat to\'lib ketdi (%d) — 429', _navbat)
                # 429: Telegram keyinroq qayta yuboradi
                return JsonResponse({'error': 'navbat to\'la'}, status=429)
            _navbat += 1

        def _tugadi(f):
            global _navbat
            with _navbat_lock:
                _navbat -= 1
            try:
                f.result()
            except Exception as e:
                logger.error('[Bot] update ishlovida xato: %s', e, exc_info=True)

        try:
            future = asyncio.run_coroutine_threadsafe(process(), loop)
        except Exception:
            # Navbatga qo'shib bo'lmadi — hisoblagichni qaytaramiz,
            # aks holda u o'sib borib hamma webhook'ni to'sib qo'yadi
            with _navbat_lock:
                _navbat -= 1
            raise
        future.add_done_callback(_tugadi)

    except Exception as e:
        logger.error(f"[Bot] update xato: {e}", exc_info=True)
        return JsonResponse({'error': str(e)[:200]}, status=500)

    return JsonResponse({'ok': True})


def _register_handlers(app):
    """Barcha handlerlarni ro'yxatdan o'tkazish."""
    from telegram.ext import CallbackQueryHandler, MessageHandler, filters
    from apps.bot.handlers.ulash import ulash_callback
    from apps.bot.handlers.start import get_start_conversation, approve_callback, reject_callback
    from apps.bot.handlers.add_person import (
        get_add_person_conversation, addp_approve_callback, addp_reject_callback,
    )
    from apps.bot.handlers.menu import (
        persons_page_callback, person_detail_callback,
        persons_filter_open_callback, persons_filter_callback, _persons_list_msg as persons_filter_list,
        edit_select_callback, edit_field_callback, edit_val_callback, edit_field_text_handler, edit_cancel_callback,
        delete_person_callback, confirm_delete_callback,
        back_main_callback, back_persons_callback,
        user_msg_callback, user_warn_callback, user_block_callback,
        user_send_msg_text_handler,
        edit_photo_handler, edit_photo_delete_callback,
        reminders_filter_callback, reminders_person_callback,
    )

    from apps.bot.handlers.admin_tools import (
        backup_make_callback, backup_restore_callback, backup_mode_callback,
        backup_document_handler, cancel_restore,
        role_open_callback, role_set_callback, role_back_callback,
    )

    from telegram.ext import CommandHandler as CmdHandler

    # Xato ishlovchisi birinchi bo'lib ulanadi: handlerlardagi
    # har qanday xato endi jim yo'qolmay, adminga yetib boradi.
    from apps.bot.handlers.errors import register as register_errors
    register_errors(app)

    # Guruhlar va Yangi yil tabrigi (apps/bot/bayram — vaqtincha)
    from telegram.ext import ChatMemberHandler
    from apps.bot.handlers.guruh import bot_holati, guruh_buyrugi
    from apps.bot.bayram.handlers import tabrik_korish, tilak_callback
    app.add_handler(ChatMemberHandler(bot_holati, ChatMemberHandler.MY_CHAT_MEMBER))
    app.add_handler(CmdHandler('guruh', guruh_buyrugi))
    app.add_handler(CmdHandler('tabrik', tabrik_korish))
    app.add_handler(CallbackQueryHandler(tilak_callback, pattern=r'^tilak$'))

    app.add_handler(get_start_conversation())
    app.add_handler(get_add_person_conversation())
    app.add_handler(CmdHandler('fix_photos', _fix_photos_cmd))
    app.add_handler(CallbackQueryHandler(approve_callback,       pattern=r'^approve_\d+$'))
    app.add_handler(CallbackQueryHandler(ulash_callback,         pattern=r'^ulash_'))
    app.add_handler(CallbackQueryHandler(reject_callback,        pattern=r'^reject_\d+$'))
    app.add_handler(CallbackQueryHandler(addp_approve_callback,  pattern=r'^addp_approve_'))
    app.add_handler(CallbackQueryHandler(addp_reject_callback,   pattern=r'^addp_reject_'))
    app.add_handler(CallbackQueryHandler(persons_page_callback,        pattern=r'^persons_page_\d+$'))
    app.add_handler(CallbackQueryHandler(person_detail_callback,       pattern=r'^person_\d+$'))
    app.add_handler(CallbackQueryHandler(persons_filter_open_callback, pattern=r'^pf_open$'))
    app.add_handler(CallbackQueryHandler(persons_filter_callback,      pattern=r'^pf_'))
    app.add_handler(CallbackQueryHandler(edit_select_callback,   pattern=r'^edit_select_\d+$'))
    app.add_handler(CallbackQueryHandler(edit_field_callback,    pattern=r'^edit_field_\d+_'))
    app.add_handler(CallbackQueryHandler(edit_val_callback,      pattern=r'^edit_val_\d+_'))
    app.add_handler(CallbackQueryHandler(edit_cancel_callback,   pattern=r'^edit_cancel_\d+$'))
    app.add_handler(CallbackQueryHandler(delete_person_callback,  pattern=r'^delete_\d+$'))
    app.add_handler(CallbackQueryHandler(confirm_delete_callback, pattern=r'^confirm_delete_\d+$'))
    app.add_handler(CallbackQueryHandler(back_main_callback,    pattern=r'^back_main$'))
    app.add_handler(CallbackQueryHandler(back_persons_callback, pattern=r'^back_persons$'))
    app.add_handler(CallbackQueryHandler(edit_photo_delete_callback, pattern=r'^edit_photo_del_\d+$'))
    app.add_handler(CallbackQueryHandler(reminders_filter_callback, pattern=r'^remf_'))
    app.add_handler(CallbackQueryHandler(reminders_person_callback, pattern=r'^remp_'))
    app.add_handler(CallbackQueryHandler(user_msg_callback,   pattern=r'^umsg_\d+$'))
    app.add_handler(CallbackQueryHandler(user_warn_callback,  pattern=r'^uwarn_\d+$'))
    app.add_handler(CallbackQueryHandler(user_block_callback, pattern=r'^ublock_\d+$'))

    # Admin vositalari — zahira nusxa va rollar
    app.add_handler(CmdHandler('cancel_restore', cancel_restore))
    app.add_handler(CallbackQueryHandler(backup_make_callback,    pattern=r'^bk_make$'))
    app.add_handler(CallbackQueryHandler(backup_restore_callback, pattern=r'^bk_restore$'))
    app.add_handler(CallbackQueryHandler(backup_mode_callback,    pattern=r'^bkrest_'))
    app.add_handler(CallbackQueryHandler(role_back_callback,      pattern=r'^urole_back$'))
    app.add_handler(CallbackQueryHandler(role_open_callback,      pattern=r'^urole_\d+$'))
    app.add_handler(CallbackQueryHandler(role_set_callback,       pattern=r'^usetrole_\d+_'))

    # Statistika bo'limlari va PDF hujjatlar
    from apps.bot.handlers.hujjat import pdf_callback
    from apps.bot.handlers.statistika import stat_callback
    app.add_handler(CallbackQueryHandler(stat_callback, pattern=r'^st_'))
    app.add_handler(CallbackQueryHandler(pdf_callback,  pattern=r'^pdf_(kitob|a4|a3)$'))

    app.add_handler(MessageHandler(filters.Document.ALL, backup_document_handler))
    app.add_handler(MessageHandler(filters.PHOTO, _dispatch_photo))
    app.add_handler(MessageHandler(
        filters.TEXT & ~filters.COMMAND & filters.Regex(r'^(?!.*➕ Shaxs)'),
        _dispatch_text,
    ))


async def _fix_photos_cmd(update, context):
    """
    /fix_photos — faqat admin: photo_url bo'sh, photo bor shaxslarni
    ImageKit ga qayta yuklaydi (bir martalik tuzatish).
    """
    from apps.bot.models import TelegramUser
    from apps.bot.handlers.start import _is_admin
    tg_id = update.effective_user.id
    try:
        tg_user = await TelegramUser.objects.select_related('user').aget(telegram_id=tg_id)
    except TelegramUser.DoesNotExist:
        return
    if not _is_admin(tg_user):
        await update.message.reply_text("❌ Ruxsat yo'q.")
        return

    from apps.persons.models import Person
    from apps.persons.views import _upload_to_imagekit
    import asyncio

    await update.message.reply_text("⏳ Rasmlar ImageKit ga yuklanmoqda...")
    fixed, failed, skipped = 0, 0, 0

    async for person in Person.objects.filter(photo_url='').exclude(photo=''):
        try:
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(None, _upload_to_imagekit, person)
            if person.photo_url:
                fixed += 1
            else:
                failed += 1
        except Exception as e:
            logger.warning(f"fix_photos: person {person.id}: {e}")
            failed += 1

    # photo_url bor bo'lmagan va photo ham bo'lmagan — skip
    skipped = await Person.objects.filter(photo_url='', photo='').acount()

    await update.message.reply_text(
        f"✅ Tuzatildi: {fixed}\n"
        f"❌ Xato: {failed}\n"
        f"⏭️ Rasmsiz: {skipped}"
    )


async def _dispatch_photo(update, context):
    from apps.bot.handlers.menu import edit_photo_handler
    if context.user_data.get('awaiting_photo'):
        await edit_photo_handler(update, context)


async def _dispatch_text(update, context):
    from apps.bot.handlers.menu import (
        _persons_list_msg as persons_filter_list,
        edit_field_text_handler, user_send_msg_text_handler,
    )
    text = update.message.text.strip() if update.message else ''

    # ── Invite orqali ism kutilayotgan foydalanuvchi (DB holati) ──
    tg_id = update.effective_user.id if update.effective_user else None
    if tg_id:
        from apps.bot.models import TelegramUser
        from apps.bot.handlers.start import receive_name_db
        try:
            _tgu = await TelegramUser.objects.aget(telegram_id=tg_id)
            if _tgu.awaiting_name or _tgu.awaiting_invite_token:
                await receive_name_db(update, context)
                return
        except TelegramUser.DoesNotExist:
            pass

    if context.user_data.get('send_msg_to'):
        await user_send_msg_text_handler(update, context); return
    if context.user_data.get('awaiting_edit_text'):
        await edit_field_text_handler(update, context); return
    if context.user_data.get('awaiting_filter_year'):
        context.user_data.pop('awaiting_filter_year')
        if text and text.isdigit() and 1800 <= int(text) <= 2100:
            context.user_data.setdefault('persons_filter', {})['birth_year'] = text
        await persons_filter_list(update, context); return
    if context.user_data.get('awaiting_filter_search'):
        context.user_data.pop('awaiting_filter_search')
        if text:
            context.user_data.setdefault('persons_filter', {})['search'] = text
        await persons_filter_list(update, context); return
    from apps.bot.handlers.tugmalar import tugma_bosildi
    await tugma_bosildi(update, context, text)


def _boshqaruv_ruxsati(request) -> bool:
    """
    Webhook boshqaruvi faqat egasiga.

    Ilgari bu ikki manzil butunlay ochiq edi: begona odam webhook'ni
    o'chirib, botni jim qilib qo'yishi mumkin edi.
    """
    sir = getattr(settings, 'CRON_SECRET', '')
    if sir and hmac.compare_digest(request.headers.get('X-Cron-Secret', ''), sir):
        return True
    user = getattr(request, 'user', None)
    return bool(user and user.is_authenticated and user.is_superuser)


def set_webhook(request):
    """GET /api/bot/set-webhook/ — avval o'chirib, keyin qayta ro'yxatdan o'tkazish."""
    if not _boshqaruv_ruxsati(request):
        return JsonResponse({'error': 'Ruxsat yo\'q'}, status=403)
    from apps.bot.webhook_setup import royxatdan_otkaz
    try:
        natija = royxatdan_otkaz()
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=500)
    if 'error' in natija:
        return JsonResponse(natija, status=400)
    return JsonResponse(natija)


def webhook_info(request):
    """GET /api/bot/webhook-info/ — Telegram dan webhook holati va oxirgi xatoni ko'rish."""
    if not _boshqaruv_ruxsati(request):
        return JsonResponse({'error': 'Ruxsat yo\'q'}, status=403)
    import urllib.request
    token = getattr(settings, 'TELEGRAM_BOT_TOKEN', '')
    if not token:
        return JsonResponse({'error': 'token yo\'q'}, status=400)
    try:
        url = f"https://api.telegram.org/bot{token}/getWebhookInfo"
        with urllib.request.urlopen(url, timeout=10) as r:
            result = json.loads(r.read())
        return JsonResponse(result)
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=500)
