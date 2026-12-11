from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from apps.persons.views_pkg.media import serve_media
from django.http import JsonResponse
from apps.bot.views import telegram_webhook, set_webhook, webhook_info


def health_check(request):
    """
    Ping endpoint — UptimeRobot yoki boshqa monitoring xizmati tomonidan
    har 5 daqiqada chaqiriladi. Bot app ni ham ishga tushiradi (warm-up).
    """
    bot_status = 'ok'
    try:
        from apps.bot.views import _ensure_app, _bot_app
        if _bot_app is None:
            _ensure_app()
            bot_status = 'warmed_up'
    except Exception as e:
        bot_status = f'warn:{str(e)[:60]}'
    from apps.persons.backup import maybe_auto_backup
    maybe_auto_backup()
    # Django versiyasi ham qaytariladi: deploy haqiqatan yangi kod bilan
    # ko'tarilganini tashqaridan tekshirish uchun yagona ishonchli belgi.
    import django
    return JsonResponse({
        'status': 'ok',
        'bot': bot_status,
        'django': django.get_version(),
    })


urlpatterns = [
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
