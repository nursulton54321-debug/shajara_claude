from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth import authenticate
from decouple import config as env_config
from .models import User, SiteSetting, OTPCode
from .serializers import RegisterSerializer, LoginSerializer, UserSerializer, ChangePasswordSerializer, MeSerializer
from .permissions import IsAdmin, IsBoshAdmin
from .auth import MEHMON
from .telegram_ulash import BOSHI, MUDDAT_ADMIN, kalit_yarat
from .royxat import javob_togri, savol_yarat, yangi_azo_xabari
from apps.persons.models import Invite, Person
from .telegram_otp import send_otp as _send_telegram_otp
from .sms_otp import send_sms
from apps.persons.audit import log_action

# Ro'yxatdan o'tish faqat saytga kira olganlarga ochiq: PIN to'g'ri bo'lganda
# berilgan mehmon tokeni talab qilinadi. PIN'siz ochilsa, istalgan odam API
# orqali hisob ochib, butun oila ma'lumotini o'qib olardi.
# REGISTRATION_OPEN=True bu talabni ham olib tashlaydi.
REGISTRATION_OPEN = env_config('REGISTRATION_OPEN', default=False, cast=bool)

_YOPIQ = {
    'detail': "Ro'yxatdan o'tish uchun avval sayt PIN kodini kiriting.",
    'code': 'registration_closed',
}


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_scope = 'kirish'

    def create(self, request, *args, **kwargs):
        # Admin paneli yangi hisobni shu manzil orqali ochadi — unga ruxsat.
        admin = request.user.is_authenticated and request.user.is_admin
        mehmon = request.user.is_authenticated and request.user.username == MEHMON
        if not (admin or mehmon or REGISTRATION_OPEN):
            return Response(_YOPIQ, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Savol oxirida tekshiriladi: login band chiqsa, to'g'ri javob bekor ketmasin
        if not admin and not javob_togri(request.data.get('kalit'), request.data.get('javob')):
            return Response({'javob': ["Hisob noto'g'ri. Yangi misolni yeching."]},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            with transaction.atomic():
                user = serializer.save(yangi=not admin)
        except IntegrityError:      # bir vaqtda ikkita bir xil login
            return Response({'username': ["Bu login band. Boshqasini tanlang."]},
                            status=status.HTTP_400_BAD_REQUEST)
        if not admin:
            yangi_azo_xabari(user)
        refresh = RefreshToken.for_user(user)
        return Response({
            'access':  str(refresh.access_token),
            'refresh': str(refresh),
            'user':    UserSerializer(user).data,
        }, status=status.HTTP_201_CREATED)

class HisobSavoliView(APIView):
    """Ro'yxatdan o'tishdagi kichik misol."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(savol_yarat())


class MehmonTokenView(APIView):
    """Akkauntdan chiqqan odam mehmon bo'lib qolsin — PIN qayta so'ralmaydi."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        refresh = RefreshToken.for_user(_mehmon_hisobi())
        return Response({'access': str(refresh.access_token), 'refresh': str(refresh)})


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
            'user': UserSerializer(user, context={'request': request}).data
        })

class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user, context={'request': request}).data)

class UserListView(generics.ListAPIView):
    queryset = User.objects.select_related('linked_person', 'sorov_shaxs').order_by('-is_superuser', 'role', 'username')
    serializer_class = UserSerializer
    permission_classes = [IsAdmin]


class UserDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Foydalanuvchini ko'rish / tahrirlash / o'chirish — himoya qoidalari bilan."""
    queryset = User.objects.select_related('linked_person', 'sorov_shaxs')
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
            if target.avatar:
                target.avatar.delete(save=False)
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
        serializer = MeSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user, context={'request': request}).data)


def _telegramni_uz(user):
    user.telegram_id, user.telegram, user.telegram_ism = None, '', ''
    user.save(update_fields=['telegram_id', 'telegram', 'telegram_ism'])


class TelegramUlashView(APIView):
    """GET — botga olib boradigan havola parametri, DELETE — bog'liqlikni uzish."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if request.user.username == MEHMON:
            return Response({'detail': "Avval hisobingizga kiring."}, status=403)
        return Response({'start': BOSHI + kalit_yarat(request.user)})

    def delete(self, request):
        user = request.user
        _telegramni_uz(user)
        return Response(UserSerializer(user, context={'request': request}).data)


class KabinetView(APIView):
    """
    Bosh admin boshqa odamning kabinetini to'ldiradi: rasm, ism, aloqa.

    Odam nomidan kirilmaydi — har bir o'zgarish audit jurnalida bosh admin
    nomi bilan qoladi. Login va parol UserDetailView orqali o'zgaradi.
    """
    permission_classes = [IsBoshAdmin]

    def _hisob(self):
        return get_object_or_404(User.objects.exclude(username=MEHMON), pk=self.kwargs['pk'])

    def _javob(self, pk):
        user = User.objects.select_related('linked_person', 'sorov_shaxs').get(pk=pk)
        return Response(UserSerializer(user, context={'request': self.request}).data)

    def _jurnal(self, user, maydonlar):
        log_action(self.request, 'update', user, model_name='User', changes={'kabinet': maydonlar})

    def get(self, request, pk):
        return self._javob(self._hisob().pk)

    def patch(self, request, pk):
        user = self._hisob()
        serializer = MeSerializer(user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        self._jurnal(user, sorted(set(request.data) & set(MeSerializer.Meta.fields)))
        return self._javob(pk)


class KabinetShaxsView(KabinetView):
    """Hisobni shajaradagi shaxsga bog'lash; person_id bo'sh bo'lsa uzish."""
    http_method_names = ['post', 'options']

    def post(self, request, pk):
        user = self._hisob()
        person_id = request.data.get('person_id')
        shaxs = get_object_or_404(Person, pk=person_id) if person_id else None
        if shaxs and shaxs.linked_user_id and shaxs.linked_user_id != user.pk:
            return Response({'error': "Bu shaxs boshqa hisobga bog'langan."}, status=409)
        with transaction.atomic():
            Person.objects.filter(linked_user=user).update(linked_user=None)
            if shaxs:
                Person.objects.filter(pk=shaxs.pk).update(linked_user=user)
            User.objects.filter(pk=user.pk).update(sorov_shaxs=None)
            self._jurnal(user, ['shaxs'])
        return self._javob(pk)


class KabinetTelegramView(KabinetView):
    """GET — odamga yuboriladigan bog'lash havolasi, DELETE — uzish."""
    http_method_names = ['get', 'delete', 'options']

    def get(self, request, pk):
        return Response({'start': BOSHI + kalit_yarat(self._hisob(), MUDDAT_ADMIN)})

    def delete(self, request, pk):
        user = self._hisob()
        _telegramni_uz(user)
        self._jurnal(user, ['telegram'])
        return self._javob(pk)


class YangiAzolarView(APIView):
    """Admin e'tiborini kutayotganlar: yangi hisoblar va shaxsga bog'lash so'rovlari."""
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response({'soni': User.objects.filter(
            Q(yangi=True) | Q(sorov_shaxs__isnull=False)).count()})

    def post(self, request):
        User.objects.filter(yangi=True).update(yangi=False)
        return Response({'ok': True})


class ShaxsSorovView(APIView):
    """Admin foydalanuvchining "bu — men" so'rovini tasdiqlaydi yoki rad etadi."""
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        user = User.objects.select_related('sorov_shaxs').filter(pk=pk).first()
        if not user or not user.sorov_shaxs:
            return Response({'detail': "So'rov topilmadi."}, status=404)
        shaxs = user.sorov_shaxs
        with transaction.atomic():
            if request.data.get('tasdiq') is True:
                if shaxs.linked_user_id and shaxs.linked_user_id != user.pk:
                    return Response({'detail': "Bu shaxs boshqa hisobga bog'langan."}, status=409)
                Person.objects.filter(linked_user=user).update(linked_user=None)
                Person.objects.filter(pk=shaxs.pk).update(linked_user=user)
                log_action(request, 'update', shaxs, changes={'linked_user': [None, user.username]})
            user.sorov_shaxs = None
            user.save(update_fields=['sorov_shaxs'])
        user = User.objects.select_related('linked_person').get(pk=pk)
        return Response(UserSerializer(user, context={'request': request}).data)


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
        User.objects.filter(pk=user.pk).update(yangi=True)
        yangi_azo_xabari(user)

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
