from django.db import transaction
from rest_framework import generics, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth import authenticate
from decouple import config as env_config
from .models import User, SiteSetting, OTPCode
from .serializers import RegisterSerializer, LoginSerializer, UserSerializer, ChangePasswordSerializer
from .permissions import IsAdmin
from .auth import MEHMON
from apps.persons.models import Invite, Person
from .telegram_otp import send_otp as _send_telegram_otp
from .sms_otp import send_sms
from apps.persons.audit import log_action

# Ochiq ro'yxatdan o'tish yopildi: ilgari istalgan odam o'zini qo'shib,
# token olib, shajarani tahrirlay olardi. Oilaga qo'shilish yo'li —
# taklif havolasi (InviteRegisterView). Kerak bo'lsa muhit o'zgaruvchisi
# REGISTRATION_OPEN=True bilan qaytarib ochiladi.
REGISTRATION_OPEN = env_config('REGISTRATION_OPEN', default=False, cast=bool)

_YOPIQ = {
    'detail': "Ro'yxatdan o'tish yopiq. Hisob ochish uchun adminga murojaat qiling.",
    'code': 'registration_closed',
}


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_scope = 'kirish'

    def create(self, request, *args, **kwargs):
        # Admin paneli yangi hisobni shu manzil orqali ochadi — unga ruxsat.
        admin = request.user.is_authenticated and request.user.is_admin
        if not REGISTRATION_OPEN and not admin:
            return Response(_YOPIQ, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response({
            'access':  str(refresh.access_token),
            'refresh': str(refresh),
            'user':    UserSerializer(user).data,
        }, status=status.HTTP_201_CREATED)

class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'kirish'

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data
        refresh = RefreshToken.for_user(user)
        return Response({
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'user': UserSerializer(user).data
        })

class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

class UserListView(generics.ListAPIView):
    queryset = User.objects.select_related('linked_person').order_by('-is_superuser', 'role', 'username')
    serializer_class = UserSerializer
    permission_classes = [IsAdmin]


class UserDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Foydalanuvchini ko'rish / tahrirlash / o'chirish — himoya qoidalari bilan."""
    queryset = User.objects.select_related('linked_person')
    serializer_class = UserSerializer
    permission_classes = [IsAdmin]

    def _guard(self, target, *, deleting=False):
        """Ruxsat berilmagan amal uchun xato matni, aks holda None."""
        me = self.request.user
        if target.pk == me.pk:
            return "O'z hisobingizni o'zgartira olmaysiz — boshqa admin buni qilishi kerak."
        if target.is_superuser and not me.is_superuser:
            return "Bosh adminni faqat bosh adminning o'zi o'zgartira oladi."
        if deleting and target.is_admin:
            # Zahira va eslatmalar shu hisob orqali Telegramga boradi
            tg = getattr(target, 'telegram_profile', None)
            if tg and tg.is_approved:
                return ("Bu hisob Telegram bot adminiga bog'langan — o'chirilsa "
                        "bot va avtomatik zahira ishlamay qoladi.")
        return None

    def update(self, request, *args, **kwargs):
        target = self.get_object()
        err = self._guard(target)
        if err:
            return Response({'detail': err}, status=status.HTTP_403_FORBIDDEN)

        new_role = request.data.get('role')
        if new_role and new_role not in dict(User.ROLE_CHOICES):
            return Response({'role': "Noma'lum rol"}, status=status.HTTP_400_BAD_REQUEST)
        # Oxirgi admin rolini tushirib yuborishdan saqlanamiz
        if new_role and new_role != 'admin' and target.role == 'admin':
            others = User.objects.filter(role='admin', is_active=True).exclude(pk=target.pk).count()
            if others == 0 and not User.objects.filter(is_superuser=True, is_active=True).exclude(pk=target.pk).exists():
                return Response({'detail': "Saytda kamida bitta admin qolishi kerak."},
                                status=status.HTTP_400_BAD_REQUEST)

        response = super().update(request, *args, **kwargs)
        if new_role:
            log_action(request, 'update', target, model_name='User',
                       changes={'role': [target.role, new_role]})
        return response

    def destroy(self, request, *args, **kwargs):
        target = self.get_object()
        err = self._guard(target, deleting=True)
        if err:
            return Response({'detail': err}, status=status.HTTP_403_FORBIDDEN)
        # Ulashish va taklif havolalari egasi bilan birga o'chib ketardi
        # (CASCADE) — oilaga tarqatilgan havolalar ishlashda davom etsin.
        with transaction.atomic():
            target.share_links.update(created_by=request.user)
            target.invites_sent.update(created_by=request.user)
            log_action(request, 'delete', model_name='User', changes={'repr': target.username})
            return super().destroy(request, *args, **kwargs)


class UserRolesView(APIView):
    """Mavjud rollar ro'yxati — UI tanlovi uchun."""
    permission_classes = [IsAdmin]

    def get(self, request):
        descriptions = {
            'admin': "To'liq huquq: sozlamalar, foydalanuvchilar, zahira nusxa",
            'moderator': "Shajarani tahrirlaydi: shaxs qo'shish, o'zgartirish, bog'lash",
            'user': "Faqat ko'radi — o'zgartira olmaydi",
        }
        return Response([
            {'value': v, 'label': l, 'description': descriptions.get(v, '')}
            for v, l in User.ROLE_CHOICES
        ])


class MeUpdateView(APIView):
    """Foydalanuvchi o'z profilini yangilaydi."""
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user
        allowed = ['first_name', 'last_name', 'email', 'phone']
        for k in allowed:
            if k in request.data:
                setattr(user, k, request.data[k])
        user.save()
        return Response(UserSerializer(user).data)


class ChangePasswordView(APIView):
    """Parol o'zgartirish — eski parol talab qilinadi."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = request.user
        # Eski parolni tekshirish
        if not authenticate(username=user.username, password=serializer.validated_data['old_password']):
            return Response({'old_password': ['Eski parol noto\'g\'ri.']}, status=status.HTTP_400_BAD_REQUEST)

        # Yangi parolni o'rnatish (set_password ichida hash qilinadi)
        user.set_password(serializer.validated_data['new_password'])
        user.save()
        return Response({'detail': 'Parol muvaffaqiyatli o\'zgartirildi.'}, status=status.HTTP_200_OK)


class InviteRegisterView(APIView):
    """4.1 — Invite token orqali ro'yxatdan o'tish."""
    permission_classes = [AllowAny]

    def post(self, request):
        token    = request.data.get('token')
        username = request.data.get('username', '').strip()
        password = request.data.get('password', '')
        first_name = request.data.get('first_name', '').strip()
        last_name  = request.data.get('last_name', '').strip()

        if not all([token, username, password]):
            return Response({'error': 'token, username, password majburiy'}, status=400)

        try:
            invite = Invite.objects.select_related('person').get(token=token)
        except Invite.DoesNotExist:
            return Response({'error': 'Invite topilmadi'}, status=404)

        if not invite.is_valid:
            return Response({'error': "Invite muddati o'tgan yoki allaqachon ishlatilgan"}, status=400)

        if User.objects.filter(username=username).exists():
            return Response({'error': 'Bu username band'}, status=400)

        user = User.objects.create_user(
            username=username, password=password,
            first_name=first_name, last_name=last_name,
            invite_token=str(token),
        )

        # Shaxsga bog'lash
        if invite.person:
            invite.person.linked_user = user
            invite.person.save(update_fields=['linked_user'])

        invite.used    = True
        invite.used_by = user
        invite.save(update_fields=['used', 'used_by'])

        refresh = RefreshToken.for_user(user)
        return Response({
            'access':  str(refresh.access_token),
            'refresh': str(refresh),
            'user':    UserSerializer(user).data,
        }, status=201)


# ── Site PIN ────────────────────────────────────────────────────

def _mehmon_hisobi():
    """
    PIN bilan kirgan mehmon uchun faqat o'qiydigan hisob.

    Paroli yo'q — bu hisob bilan login qilib bo'lmaydi, token faqat
    to'g'ri PIN kiritilganda beriladi.
    """
    user, yangi = User.objects.get_or_create(
        username=MEHMON,
        defaults={'first_name': 'Mehmon', 'role': User.ROLE_USER},
    )
    if yangi or user.has_usable_password():
        user.set_unusable_password()
        user.role = User.ROLE_USER
        user.is_staff = False
        user.is_superuser = False
        user.save(update_fields=['password', 'role', 'is_staff', 'is_superuser'])
    return user


class VerifyPinView(APIView):
    """Sayt kirish PIN kodini tekshiradi."""
    permission_classes = [AllowAny]
    throttle_scope = 'pin'

    def post(self, request):
        import hmac
        pin = str(request.data.get('pin', '')).strip()
        try:
            setting = SiteSetting.get()
            correct_pin = setting.site_pin
        except Exception:
            correct_pin = env_config('SITE_PIN', default='2026')
        # compare_digest: oddiy `==` birinchi farqli belgida to'xtaydi va
        # javob vaqti bo'yicha kodni harfma-harf topsa bo'ladi.
        if hmac.compare_digest(pin, str(correct_pin)):
            # PIN to'g'ri bo'lsa "mehmon" tokeni beriladi.
            #
            # Nega: sayt mehmonga shajarani ko'rishga ruxsat beradi
            # ("Mehmon sifatida ko'rish" tugmasi), lekin API endi loginsiz
            # javob bermaydi. PIN — oilaning umumiy siri; uni bilgan odam
            # shu token bilan faqat o'qiy oladi (rol = user, tahrir yo'q).
            mehmon = _mehmon_hisobi()
            refresh = RefreshToken.for_user(mehmon)
            return Response({
                'ok': True,
                'access':  str(refresh.access_token),
                'refresh': str(refresh),
            })
        return Response({'ok': False, 'detail': "PIN noto'g'ri."}, status=400)


class SiteSettingView(APIView):
    """Superadmin PIN va sayt sozlamalarini o'zgartiradi."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not request.user.is_superuser:
            return Response({'detail': 'Ruxsat yo\'q.'}, status=403)
        s = SiteSetting.get()
        return Response({'site_pin': s.site_pin})

    def patch(self, request):
        if not request.user.is_superuser:
            return Response({'detail': 'Ruxsat yo\'q.'}, status=403)
        s = SiteSetting.get()
        new_pin = str(request.data.get('site_pin', '')).strip()
        if len(new_pin) < 4:
            return Response({'detail': "PIN kamida 4 raqam bo'lishi kerak."}, status=400)
        s.site_pin = new_pin
        s.save()
        return Response({'site_pin': s.site_pin})


# ── Telegram OTP ────────────────────────────────────────────────

def _deliver_otp(phone: str, code: str) -> bool:
    """SMS → Telegram ketma-ketlikda yuboradi. Dev rejimda console."""
    from django.conf import settings
    # 1. SMS (Eskiz.uz)
    if send_sms(phone, code):
        return True
    # 2. Telegram (DB da chat_id bo'lsa)
    if _send_telegram_otp(phone, code):
        return True
    # Dev rejimda server consolega chiqar — frontend ko'rmaydi
    if settings.DEBUG:
        print(f'[DEV OTP] {phone} → {code}')
    return False


class SendOTPView(APIView):
    """Telefon raqamga SMS yoki Telegram orqali OTP yuboradi."""
    permission_classes = [AllowAny]
    throttle_scope = 'otp'

    def post(self, request):
        if not REGISTRATION_OPEN:
            return Response(_YOPIQ, status=status.HTTP_403_FORBIDDEN)
        phone = str(request.data.get('phone', '')).strip()
        if not phone:
            return Response({'detail': 'Telefon raqam kiritilmagan.'}, status=400)

        # Bitta raqam bittadan ortiq ro'yxatdan o'tolmaydi
        if User.objects.filter(phone=phone).exists():
            return Response(
                {'detail': 'Bu telefon raqam allaqachon ro\'yxatdan o\'tgan.'},
                status=400,
            )

        otp = OTPCode.generate(phone)
        _deliver_otp(phone, otp.code)

        return Response({'detail': "Kod yuborildi. 1 daqiqa ichida kiriting."})


class VerifyOTPView(APIView):
    """OTP kodni tekshiradi — to'g'ri bo'lsa register qiladi."""
    permission_classes = [AllowAny]
    throttle_scope = 'otp'

    def post(self, request):
        # Bu ham ro'yxatdan o'tish yo'li edi: kod to'g'ri bo'lsa yangi
        # foydalanuvchi yaratardi. RegisterView bilan birga yopiladi,
        # aks holda yopiq eshik yonida ochiq deraza qolardi.
        if not REGISTRATION_OPEN:
            return Response(_YOPIQ, status=status.HTTP_403_FORBIDDEN)
        phone    = str(request.data.get('phone', '')).strip()
        code     = str(request.data.get('code', '')).strip()
        username = str(request.data.get('username', '')).strip()
        password = str(request.data.get('password', '')).strip()
        first_name = str(request.data.get('first_name', '')).strip()
        last_name  = str(request.data.get('last_name', '')).strip()

        try:
            otp = OTPCode.objects.filter(phone=phone, code=code, is_used=False).latest('created_at')
        except OTPCode.DoesNotExist:
            return Response({'detail': "Kod noto'g'ri."}, status=400)

        if not otp.is_valid():
            return Response({'detail': "Kod muddati tugagan. Qayta yuboring."}, status=400)

        otp.is_used = True
        otp.save()

        # Foydalanuvchi yaratish
        if User.objects.filter(username=username).exists():
            return Response({'detail': "Bu username band."}, status=400)

        if phone and User.objects.filter(phone=phone).exists():
            return Response({'detail': "Bu telefon raqam allaqachon ro'yxatdan o'tgan."}, status=400)

        user = User.objects.create_user(
            username=username, password=password,
            first_name=first_name, last_name=last_name,
            phone=phone,
        )
        refresh = RefreshToken.for_user(user)
        return Response({
            'access':  str(refresh.access_token),
            'refresh': str(refresh),
            'user':    UserSerializer(user).data,
        }, status=201)
