import io
import re
import secrets

from rest_framework import serializers
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.base import ContentFile
from .auth import MEHMON
from .models import User


AVATAR_MAX = 10 * 1024 * 1024


def telefon_tozala(qiymat):
    """Faqat raqamlar qoladi: '90 123 45 67' -> '+998901234567'."""
    qiymat = (qiymat or '').strip()
    if not qiymat:
        return ''
    if not re.fullmatch(r'[\d\s()+-]+', qiymat):
        raise serializers.ValidationError("Telefonga faqat raqam yoziladi.")
    raqam = re.sub(r'\D', '', qiymat)
    if len(raqam) == 9:
        raqam = '998' + raqam
    if not 10 <= len(raqam) <= 15:
        raise serializers.ValidationError("Telefon raqami to'liq emas.")
    return '+' + raqam


def telegram_tozala(qiymat):
    """'@username' yoki raqamli ID."""
    qiymat = re.sub(r'^(https?://)?t\.me/', '', (qiymat or '').strip())
    if not qiymat:
        return ''
    if re.fullmatch(r'\d{5,15}', qiymat):
        return qiymat
    nom = qiymat.lstrip('@')
    if not re.fullmatch(r'[A-Za-z]\w{4,31}', nom, re.ASCII):
        raise serializers.ValidationError(
            "Telegram: @username (kamida 5 belgi) yoki raqamli ID yozing.")
    return '@' + nom


def _band_emasmi(xabar, instance, **filtr):
    qs = User.objects.filter(**filtr)
    if instance:
        qs = qs.exclude(pk=instance.pk)
    if qs.exists():
        raise serializers.ValidationError(xabar)


class AloqaMixin:
    """Aloqa maydonlari bir xil ko'rinishda saqlanadi va takrorlanmaydi."""

    def validate_phone(self, value):
        value = telefon_tozala(value)
        if value:
            # Eski yozuvlarda raqam bo'shliq bilan saqlangan bo'lishi mumkin
            boshqa = User.objects.exclude(phone='')
            if self.instance:
                boshqa = boshqa.exclude(pk=self.instance.pk)
            if any(re.sub(r'\D', '', p) == value[1:] for p in boshqa.values_list('phone', flat=True)):
                raise serializers.ValidationError("Bu telefon raqami boshqa hisobda bor.")
        return value

    def validate_telegram(self, value):
        value = telegram_tozala(value)
        if value:
            _band_emasmi("Bu Telegram boshqa hisobda bor.", self.instance, telegram__iexact=value)
        return value

    def validate_email(self, value):
        value = (value or '').strip()
        if value:
            _band_emasmi("Bu email boshqa hisobda bor.", self.instance, email__iexact=value)
        return value


_PAROL_XATO = {
    'password_too_similar': "Parol login yoki ismingizga juda o'xshash.",
    'password_too_common': "Bu parol juda ko'p ishlatiladi, oson topiladi.",
    'password_entirely_numeric': "Parol faqat raqamdan iborat bo'lmasin.",
}


def _validate_password_strength(password, user=None):
    """
    Django's built-in validators + qo'shimcha tekshiruvlar:
      - kamida 8 belgi
      - faqat raqamdan iborat bo'lmasin
      - oddiy parollar (django.contrib.auth validators)
    """
    if len(password) < 8:
        raise serializers.ValidationError(
            "Parol kamida 8 belgidan iborat bo'lishi kerak."
        )
    try:
        validate_password(password, user)
    except DjangoValidationError as e:
        raise serializers.ValidationError(
            [_PAROL_XATO.get(x.code) or x.messages[0] for x in e.error_list])


class RegisterSerializer(AloqaMixin, serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'password', 'role', 'phone']
        read_only_fields = ['role']
        # Standart tekshiruv xabari inglizcha va katta-kichik harfni farqlaydi;
        # o'rnini validate_username bosadi.
        extra_kwargs = {'username': {'validators': []}}

    def validate_username(self, value):
        value = value.strip()
        if not re.fullmatch(r'[A-Za-z0-9_.-]{3,30}', value):
            raise serializers.ValidationError(
                "Login 3-30 belgi: lotin harflari, raqam, nuqta, chiziqcha.")
        if value.lower() == MEHMON:
            raise serializers.ValidationError("Bu login band. Boshqasini tanlang.")
        _band_emasmi("Bu login band. Boshqasini tanlang.", None, username__iexact=value)
        return value

    def validate(self, data):
        try:
            _validate_password_strength(data['password'], User(
                **{k: data.get(k, '') for k in ('username', 'first_name', 'last_name', 'email')}))
        except serializers.ValidationError as e:
            raise serializers.ValidationError({'password': e.detail})
        return data

    def create(self, validated_data):
        # create_user parolni avtomatik hash qiladi (set_password ichida)
        return User.objects.create_user(**validated_data)


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField()

    def validate(self, data):
        user = authenticate(**data)
        if not user:
            raise serializers.ValidationError("Login yoki parol xato!")
        if not user.is_active:
            raise serializers.ValidationError("Hisob o'chirilgan.")
        return user


class UserSerializer(AloqaMixin, serializers.ModelSerializer):
    role_label = serializers.ReadOnlyField()
    can_edit = serializers.ReadOnlyField()
    linked_person_name = serializers.SerializerMethodField()
    linked_person_id = serializers.SerializerMethodField()
    sorov_shaxs_name = serializers.CharField(source='sorov_shaxs.full_name', read_only=True, default=None)
    avatar_url = serializers.SerializerMethodField()
    # Admin boshqa hisobga yangi parol qo'yishi uchun (eski parol talab qilinmaydi).
    # Faqat yozish uchun — hech qachon javobda qaytmaydi.
    password = serializers.CharField(write_only=True, required=False,
                                     allow_blank=True, min_length=8,
                                     style={'input_type': 'password'})

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'role', 'role_label',
                  'can_edit', 'phone', 'date_joined', 'last_login', 'is_active', 'is_superuser',
                  'linked_person_name', 'linked_person_id', 'sorov_shaxs', 'sorov_shaxs_name',
                  'telegram', 'avatar_url', 'yangi', 'password']
        read_only_fields = ['is_superuser', 'date_joined', 'last_login', 'sorov_shaxs', 'yangi']

    def get_linked_person_name(self, obj):
        person = getattr(obj, 'linked_person', None)
        return person.full_name if person else None

    def get_linked_person_id(self, obj):
        person = getattr(obj, 'linked_person', None)
        return person.pk if person else None

    def get_avatar_url(self, obj):
        if not obj.avatar:
            return None
        from apps.persons.media_sign import imzola
        url = f'{obj.avatar.url}?sig={imzola(obj.avatar.name)}'
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url

    def validate_password(self, value):
        if value:
            _validate_password_strength(value)
        return value

    def validate_username(self, value):
        value = (value or '').strip()
        if not value:
            raise serializers.ValidationError("Login bo'sh bo'lishi mumkin emas")
        qs = User.objects.filter(username__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bu login allaqachon band")
        return value

    def update(self, instance, validated_data):
        raw = validated_data.pop('password', None)
        user = super().update(instance, validated_data)
        if raw:
            user.set_password(raw)
            user.save(update_fields=['password'])
        return user


class MeSerializer(AloqaMixin, serializers.ModelSerializer):
    """Hisob egasi o'zi o'zgartira oladigan maydonlar."""
    avatar = serializers.ImageField(required=False, write_only=True)
    clear_avatar = serializers.BooleanField(required=False, write_only=True, default=False)

    class Meta:
        model = User
        fields = ['first_name', 'last_name', 'email', 'phone', 'telegram', 'avatar', 'clear_avatar']

    def validate_avatar(self, fayl):
        """Kvadrat WebP: asl fayl (va undagi joylashuv ma'lumoti) saqlanmaydi."""
        from PIL import Image, ImageOps
        if fayl.size > AVATAR_MAX:
            raise serializers.ValidationError("Rasm 10 MB dan kichik bo'lsin.")
        try:
            fayl.seek(0)
            rasm = ImageOps.fit(ImageOps.exif_transpose(Image.open(fayl)).convert('RGB'), (400, 400))
        except Exception:
            raise serializers.ValidationError("Rasmni o'qib bo'lmadi. JPG yoki PNG tanlang.")
        buf = io.BytesIO()
        rasm.save(buf, format='WEBP', quality=85)
        return ContentFile(buf.getvalue(), name=f'{secrets.token_hex(12)}.webp')

    def update(self, instance, validated_data):
        tozala = validated_data.pop('clear_avatar', False)
        eski = instance.avatar.name if instance.avatar else ''
        if tozala and 'avatar' not in validated_data:
            validated_data['avatar'] = ''
        user = super().update(instance, validated_data)
        if eski and 'avatar' in validated_data:
            user._meta.get_field('avatar').storage.delete(eski)
        return user


class ChangePasswordSerializer(serializers.Serializer):
    """Parol o'zgartirish uchun — eski parol talab qilinadi."""
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_new_password(self, value):
        _validate_password_strength(value)
        return value
