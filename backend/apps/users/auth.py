"""Mehmon hisobi uchun autentifikatsiya va IP bo'yicha tezlik cheklovi."""
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.authentication import JWTAuthentication

# PIN bilan kirganlarning umumiy hisobi (views._mehmon_hisobi).
MEHMON = 'mehmon'

# Mehmon POST qila oladigan manzillar: kirish yo'llari va hech narsa
# saqlamaydigan AI savollari. Qolgan hamma yozish so'rovi rad etiladi.
MEHMON_POST = (
    '/api/auth/login/', '/api/auth/register/', '/api/auth/invite-register/',
    '/api/auth/verify-pin/', '/api/auth/send-otp/', '/api/auth/verify-otp/',
    '/api/persons/ai/explain/', '/api/persons/ai/chat/',
)


class MehmonJWTAuthentication(JWTAuthentication):
    """
    Oddiy JWT, lekin mehmon tokeni faqat o'qiydi.

    Tekshiruv har view'da emas, shu yerda: ko'p view'lar shunchaki
    IsAuthenticated ishlatadi va yangi view qo'shilganda cheklovni
    unutib qo'yish oson.
    """

    def authenticate(self, request):
        natija = super().authenticate(request)
        if (natija is not None
                and natija[0].username == MEHMON
                and request.method not in SAFE_METHODS
                and not request.path.startswith(MEHMON_POST)):
            raise PermissionDenied("Mehmon faqat ko'ra oladi. Tahrirlash uchun hisobingizga kiring.")
        return natija


class IpScopedThrottle(ScopedRateThrottle):
    """
    Cheklovni mijozning haqiqiy IP manziliga bog'laydi.

    DRF standarti X-Forwarded-For ga ishonadi, uni esa mijoz o'zi yozadi:
    har so'rovda boshqa qiymat yuborib PIN'ni cheksiz terish mumkin edi.
    Render Cloudflare ortida turadi, CF-Connecting-IP ni Cloudflare
    o'zi qo'yadi va mijoz yuborgan qiymatni almashtiradi.
    """

    def get_ident(self, request):
        return (request.META.get('HTTP_CF_CONNECTING_IP')
                or request.META.get('REMOTE_ADDR') or '')

    def get_cache_key(self, request, view):
        user = request.user
        # AI kvotasi har a'zoga alohida; mehmonlar bitta hisobni bo'lishgani
        # uchun ularda va kirish yo'llarida IP ishlatiladi.
        if self.scope == 'ai' and user.is_authenticated and user.username != MEHMON:
            return super().get_cache_key(request, view)
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}
