from pathlib import Path
from decouple import config, Csv

BASE_DIR = Path(__file__).resolve().parent.parent

# Xavfsizlik uchun muhim: bu uchtasining "qulay" qiymati prodda xavfli.
# Ilgari SECRET_KEY ning zaxira qiymati kodda yozilgan edi — Render'da
# o'zgaruvchi yo'qolsa, JWT imzosini hamma biladigan kalit bilan
# soxtalashtirish mumkin bo'lardi. Endi: ishlab chiqishda tasodifiy
# kalit, prodda esa kalitsiz umuman ishga tushmaydi.
DEBUG = config('DEBUG', default=False, cast=bool)

SECRET_KEY = config('SECRET_KEY', default='')
SECRET_KEY_VAQTINCHA = not SECRET_KEY
if SECRET_KEY_VAQTINCHA:
    # Kalit berilmagan: tasodifiy kalit yasaymiz. Saytni to'xtatib
    # qo'ymaydi, lekin har qayta ishga tushishda tokenlar bekor bo'ladi —
    # shuning uchun /api/health/ buni ochiq ko'rsatadi.
    from django.core.management.utils import get_random_secret_key
    SECRET_KEY = get_random_secret_key()
    if not DEBUG:
        import logging as _logging
        _logging.getLogger('django').critical(
            "SECRET_KEY o'rnatilmagan! Render → Environment bo'limida qo'shing. "
            "Hozircha vaqtincha kalit ishlatilmoqda — har qayta ishga "
            "tushganda hamma qaytadan login qilishi kerak bo'ladi."
        )

ALLOWED_HOSTS = config('ALLOWED_HOSTS', default='localhost,127.0.0.1,.onrender.com', cast=Csv())

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework_simplejwt',
    'corsheaders',
    'apps.users',
    'apps.persons',
    'apps.bot',
]

# ── Telegram Bot ────────────────────────────────────────────────
TELEGRAM_BOT_TOKEN = config('TELEGRAM_BOT_TOKEN', default='')
WEB_BASE_URL       = config('WEB_BASE_URL', default='https://shajara.uz')
BACKEND_URL        = config('BACKEND_URL', default='')

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [{'BACKEND': 'django.template.backends.django.DjangoTemplates',
               'DIRS': [], 'APP_DIRS': True,
               'OPTIONS': {'context_processors': [
                   'django.template.context_processors.debug',
                   'django.template.context_processors.request',
                   'django.contrib.auth.context_processors.auth',
                   'django.contrib.messages.context_processors.messages',
               ]}}]

_db_url = config('DATABASE_URL', default='')
if _db_url:
    import dj_database_url
    DATABASES = {'default': dj_database_url.parse(_db_url, conn_max_age=0)}
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
            # Boshqa ulanish yozayotgan bo'lsa darhol xato bermay, kutib tursin.
            'OPTIONS': {'timeout': 20},
            # Test bazasi fayl bo'lsin.
            #
            # Django SQLite testlarini xotirada (:memory:) bajaradi va
            # TransactionTestCase threadlar bilan ishlaganda umumiy kesh
            # rejimiga o'tadi. Umumiy keshda ikki thread bir jadvalga
            # tegsa SQLite darhol "database table is locked" beradi va
            # buni 'timeout' ham to'xtata olmaydi — natijada fon rejimida
            # tiklash testlari goh o'tib, goh yiqilardi.
            #
            # Fayl bazasida har ulanish mustaqil bo'ladi, bloklanish esa
            # oddiy "busy" holatiga aylanadi — uni yuqoridagi timeout
            # hal qiladi.
            #
            # Bu faqat SQLite ga tegishli: prodda DATABASE_URL orqali
            # PostgreSQL ishlaydi va u yerda bunday cheklov yo'q.
            'TEST': {'NAME': BASE_DIR / 'test_db.sqlite3'},
        }
    }

AUTH_USER_MODEL = 'users.User'

# Ro'yxat bo'sh bo'lsa validate_password() hech narsani tekshirmaydi
# va "12345678" ham o'tib ketadi. Uzunlikni serializerning o'zi tekshiradi.
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'apps.users.auth.MehmonJWTAuthentication',
    ),
    # Ilgari IsAuthenticatedOrReadOnly edi: u faqat yozishni himoya qilardi,
    # o'qish esa hammaga ochiq edi. Ya'ni loginsiz `GET /api/persons/` butun
    # oilaning ismi, sanasi va telefon raqamini qaytarardi. Endi standart —
    # yopiq; ochiq qolishi kerak bo'lgan har bir view o'zida AllowAny yozadi
    # (login, taklif havolasi, /p/ va /s/ ommaviy sahifalari).
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    # Parol, PIN va OTP ni cheksiz taxmin qilib bo'lmasin.
    'DEFAULT_THROTTLE_CLASSES': (
        'apps.users.auth.IpScopedThrottle',
    ),
    'DEFAULT_THROTTLE_RATES': {
        'kirish': '10/min',    # login
        'pin':    '10/min',    # sayt PIN kodi
        'otp':    '5/min',     # SMS / Telegram kodi
        'ai':     '30/hour',   # pullik AI chaqiruvlari
    },
}

from datetime import timedelta
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(days=1),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
}

if DEBUG:
    CORS_ALLOW_ALL_ORIGINS = True
else:
    CORS_ALLOWED_ORIGINS = config('CORS_ALLOWED_ORIGINS', default='', cast=Csv())
    CORS_ALLOW_CREDENTIALS = True
    CSRF_TRUSTED_ORIGINS = config(
        'CSRF_TRUSTED_ORIGINS',
        default='https://*.onrender.com,https://shajara.uz,https://www.shajara.uz',
        cast=Csv(),
    )

# ── 4.4 VAPID (Web Push Notifications) ─────────────────────────
# Kalitlar bu yerda ochiq yozilgan edi, repo esa public — ya'ni istalgan
# odam shu saytning nomidan push xabar yuborishi mumkin edi. Endi faqat
# muhit o'zgaruvchisidan olinadi; bo'lmasa push shunchaki ishlamaydi.
VAPID_PRIVATE_KEY  = config('VAPID_PRIVATE_KEY',  default='')
VAPID_PUBLIC_KEY   = config('VAPID_PUBLIC_KEY',   default='')
VAPID_CLAIMS_EMAIL = config('VAPID_CLAIMS_EMAIL', default='admin@shajara.app')
# 11. Cron job secret key (X-Cron-Secret header)
# Zaxira qiymati yo'q: bo'lmasa cron endpoint'i o'chadi, ochiq qolmaydi.
CRON_SECRET = config('CRON_SECRET', default='')
# Telegram webhook sirli kaliti. Berilmasa bot tokenidan hosil qilinadi —
# tokenni bilmagan odam uni topa olmaydi, ya'ni alohida sozlashsiz ham
# webhook yopiq bo'ladi.
TELEGRAM_WEBHOOK_SECRET = config('TELEGRAM_WEBHOOK_SECRET', default='')
if not TELEGRAM_WEBHOOK_SECRET and TELEGRAM_BOT_TOKEN:
    import hashlib
    TELEGRAM_WEBHOOK_SECRET = hashlib.sha256(
        f'shajara-webhook:{TELEGRAM_BOT_TOKEN}'.encode()
    ).hexdigest()[:48]
# 15/16. Google Gemini API (bepul: https://aistudio.google.com/app/apikey)
GEMINI_API_KEY = config('GEMINI_API_KEY', default='')
# Groq AI (bepul fallback: https://console.groq.com/keys)
GROQ_API_KEY   = config('GROQ_API_KEY',   default='')
# OpenAI ChatGPT (https://platform.openai.com/api-keys)
OPENAI_API_KEY = config('OPENAI_API_KEY', default='')

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# ImageKit
IMAGEKIT_PRIVATE_KEY = config('IMAGEKIT_PRIVATE_KEY', default='')
IMAGEKIT_PUBLIC_KEY  = config('IMAGEKIT_PUBLIC_KEY',  default='')
IMAGEKIT_URL_ENDPOINT = config('IMAGEKIT_URL_ENDPOINT', default='')

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
# Yuklangan rasmlar bazada saqlanadi — Render diski vaqtinchalik
STORAGES = {
    'default': {'BACKEND': 'apps.persons.storage.DatabaseStorage'},
    'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage'},
}

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
LANGUAGE_CODE = 'uz'
TIME_ZONE = 'Asia/Tashkent'
USE_TZ = True

# ── Production xavfsizlik sozlamalari ───────────────────────────
# Testlar `manage.py test` orqali ishlaydi va DEBUG=False bo'lsa
# SECURE_SSL_REDIRECT har bir so'rovni 301 bilan https ga jo'natadi —
# test mijozi hech qachon view'ga yetib bormaydi. Shuning uchun
# yo'naltirish test paytida o'chiriladi; qolgan himoya o'z holicha.
import sys as _sys
_TEST = 'test' in _sys.argv

if not DEBUG:
    SECURE_PROXY_SSL_HEADER     = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT         = not _TEST
    SESSION_COOKIE_SECURE       = True
    CSRF_COOKIE_SECURE          = True
    SECURE_HSTS_SECONDS         = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD         = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS             = 'DENY'

# ── Logging ──────────────────────────────────────────────────────
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {'format': '{levelname} {asctime} {module} {message}', 'style': '{'},
    },
    'handlers': {
        'console': {'class': 'logging.StreamHandler', 'formatter': 'verbose'},
    },
    'root': {'handlers': ['console'], 'level': 'INFO'},
    'loggers': {
        'django': {'handlers': ['console'], 'level': 'WARNING', 'propagate': False},
        'apps':   {'handlers': ['console'], 'level': 'INFO',    'propagate': False},
    },
}

# ── Zahira ZIP yuklash uchun chegaralar ──────────────────────────
# To'liq zahira nusxasi rasmlar bilan birga o'nlab megabayt bo'lishi mumkin.
DATA_UPLOAD_MAX_MEMORY_SIZE = 200 * 1024 * 1024   # 200 MB
FILE_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024     # 5 MB dan kattasi vaqtincha faylga
DATA_UPLOAD_MAX_NUMBER_FIELDS = 10000
