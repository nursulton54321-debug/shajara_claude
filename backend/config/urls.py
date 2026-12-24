from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from apps.persons.views_pkg.media import serve_media
from django.http import HttpResponse, JsonResponse
from apps.bot.views import telegram_webhook, set_webhook, webhook_info

# Ishlab turgan kod qaysi commit ekani.
#
# Render har servisga RENDER_GIT_COMMIT o'zgaruvchisini beradi. Busiz
# deploy haqiqatan chiqqanini tashqaridan bilib bo'lmasdi: sog'lom
# holatda eski va yangi kod bir xil javob qaytarardi.
#
# Bir marta — modul yuklanganda — o'qiladi: har ping da jarayon
# ochmaslik uchun.
import os as _os

_COMMIT = (_os.environ.get('RENDER_GIT_COMMIT') or '')[:7] or 'local'


class _Kesh(Exception):
    """Ichki belgi: keshdagi natija ishlatildi, bazaga borilmadi."""


# Oxirgi bazadan olingan natija va uning vaqti.
_KESH = {'vaqt': 0.0, 'eslatma': {}}


def health_check(request):
    """
    Ping endpoint — UptimeRobot yoki boshqa monitoring xizmati tomonidan
    har 5 daqiqada chaqiriladi. Bot app ni ham ishga tushiradi (warm-up).

    Bot qurilmagan bo'lsa 503 qaytaradi.

    Ilgari bu yer har doim 200 qaytarardi: _ensure_app() o'z xatosini
    ichida yutib None qaytarsa ham, natija tekshirilmasdi. Natijada bot
    butunlay o'lik turganda ham monitoring "ishlayapti" deb ko'rsatardi —
    10-dekabrdagi nosozlik aynan shu sababdan sezilmay qolgan edi.
    """
    bot_status = 'ok'
    bot_ishlayapti = True

    if not getattr(settings, 'TELEGRAM_BOT_TOKEN', ''):
        # Token yo'q — bot ataylab o'chirilgan (masalan mahalliy ishlab
        # chiqishda). Bu nosozlik emas, shuning uchun 200 qoladi.
        bot_status = 'disabled'
    else:
        try:
            from apps.bot import views as bot_views
            if bot_views._bot_app is None:
                bot_views._ensure_app()
            if bot_views._bot_app is None:
                bot_status = 'qurilmadi'
                bot_ishlayapti = False
        except Exception as e:
            bot_status = f'xato: {str(e)[:80]}'
            bot_ishlayapti = False

    # Monitoring bu manzilni tez-tez chaqiradi. Har chaqiruvda bazaga
    # borish — bepul Postgres'da compute soatini yoqib yuboradi (Neon
    # kvotasi aynan shundan tugadi). Shuning uchun bazaga tegadigan
    # qismlar 15 daqiqada bir marta bajariladi, oradagi so'rovlarga
    # oxirgi natija qaytariladi.
    import time as _time
    yangila = (_time.time() - _KESH['vaqt']) > 900

    if yangila:
        # Zahira nusxa bot holatidan qat'i nazar olinaveradi: bot o'lsa ham
        # ma'lumotni saqlab qolish to'xtamasligi kerak.
        from apps.persons.backup import maybe_auto_backup
        maybe_auto_backup()

    # Django versiyasi ham qaytariladi: deploy haqiqatan yangi kod bilan
    # ko'tarilganini tashqaridan tekshirish uchun yagona ishonchli belgi.
    import django

    # Kunlik eslatma jadvali ko'tarilganmi va oxirgi marta qachon
    # yuborilgan. Bu yer ataylab qo'shilgan: eslatma prodda yillar
    # davomida jimgina ishlamagan va buni hech narsa ko'rsatmagan.
    # Endi tashqaridan bir so'rov bilan ko'rinadi.
    eslatma = _KESH['eslatma']
    try:
        if not yangila:
            raise _Kesh()
        from apps.bot.models import EslatmaYurishi
        oxirgi = EslatmaYurishi.objects.first()
        if oxirgi:
            eslatma['oxirgi_sana'] = oxirgi.sana.isoformat()
            eslatma['oxirgi_xabar'] = oxirgi.yuborilgan
            eslatma['oxirgi_push'] = oxirgi.push_yuborilgan
            eslatma['oxirgi_tugagan'] = oxirgi.tugagan
        from apps.persons.models import PushSubscription
        eslatma['push_obuna'] = PushSubscription.objects.count()
        eslatma.pop('baza', None)
        _KESH['eslatma'] = eslatma
        _KESH['vaqt'] = _time.time()
    except _Kesh:
        pass
    except Exception as e:
        eslatma['baza'] = f'xato: {str(e)[:60]}'
        _KESH['eslatma'] = eslatma
        _KESH['vaqt'] = _time.time()

    # Jadval holati keshlanmaydi (u xotirada). Shu chaqiruvning o'zi
    # to'xtab qolgan jadvalni turtadi va ketmagan eslatmani yuboradi.
    try:
        from apps.bot.scheduler import nazorat
        holat, keyingi = nazorat()
        eslatma['jadval'] = holat
        eslatma['keyingi'] = keyingi.isoformat() if keyingi else None
    except Exception as e:
        eslatma['jadval'] = f'xato: {str(e)[:60]}'

    # Sozlama ogohlantirishlari: muhit o'zgaruvchisi tushib qolsa sayt
    # ishlayveradi, lekin buni bilmay qolmaslik kerak.
    ogohlantirish = []
    if getattr(settings, 'SECRET_KEY_VAQTINCHA', False):
        ogohlantirish.append('SECRET_KEY yo\'q — vaqtincha kalit')
    if not settings.DEBUG and not getattr(settings, 'CRON_SECRET', ''):
        ogohlantirish.append('CRON_SECRET yo\'q — cron o\'chiq')
    if not getattr(settings, 'VAPID_PRIVATE_KEY', ''):
        ogohlantirish.append('VAPID kalitlari yo\'q — push o\'chiq')

    javob = {
        'status': 'ok' if bot_ishlayapti else 'degraded',
        'bot': bot_status,
        'eslatma': eslatma,
        'django': django.get_version(),
        'commit': _COMMIT,
        # gthread ishlayaptimi: False bo'lsa bitta sekin so'rov saytni to'xtatadi
        'oqimli': bool(request.META.get('wsgi.multithread')),
    }
    if ogohlantirish:
        javob['ogohlantirish'] = ogohlantirish

    return JsonResponse(javob, status=200 if bot_ishlayapti else 503)


def admin_kirish(request, *a, **k):
    """
    /django-admin/ login — IP boshiga 10 daqiqada 10 urinish.

    DRF cheklovi bu sahifaga tegmaydi, parolni cheksiz terish mumkin edi.
    """
    if request.method == 'POST':
        from django.core.cache import cache
        from apps.users.auth import IpScopedThrottle
        kalit = f'admin-kirish:{IpScopedThrottle().get_ident(request)}'
        cache.add(kalit, 0, 600)
        try:
            urinish = cache.incr(kalit)
        except ValueError:      # shu lahzada muddati tugagan
            urinish = 1
        if urinish > 10:
            return HttpResponse("Juda ko'p urinish. 10 daqiqadan keyin qayta kiring.",
                                status=429, content_type='text/plain; charset=utf-8')
    return admin.site.login(request, *a, **k)


urlpatterns = [
    path('django-admin/login/', admin_kirish),
    path('api/health/', health_check),
    path('django-admin/', admin.site.urls),
    path('api/auth/', include('apps.users.urls')),
    path('api/persons/', include('apps.persons.urls')),
    path('api/bot/webhook/', telegram_webhook),
    path('api/bot/set-webhook/', set_webhook),
    path('api/bot/webhook-info/', webhook_info),
    # Rasmlar bazada saqlanadi — DEBUG=False da ham uzatiladi
    re_path(r'^media/(?P<path>.+)$', serve_media, name='media'),
]
