from rest_framework import serializers
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from .models import User


def _validate_password_strength(password):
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
        validate_password(password)
    except DjangoValidationError as e:
        raise serializers.ValidationError(list(e.messages))


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'password', 'role', 'phone']
        read_only_fields = ['role']

    def validate_password(self, value):
        _validate_password_strength(value)
        return value

    def validate_username(self, value):
        if len(value) < 3:
            raise serializers.ValidationError("Username kamida 3 belgidan iborat bo'lishi kerak.")
        return value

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


class UserSerializer(serializers.ModelSerializer):
    role_label = serializers.ReadOnlyField()
    can_edit = serializers.ReadOnlyField()
    linked_person_name = serializers.SerializerMethodField()
    # Admin boshqa hisobga yangi parol qo'yishi uchun (eski parol talab qilinmaydi).
    # Faqat yozish uchun — hech qachon javobda qaytmaydi.
    password = serializers.CharField(write_only=True, required=False,
                                     allow_blank=True, min_length=8,
                                     style={'input_type': 'password'})

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'role', 'role_label',
                  'can_edit', 'phone', 'date_joined', 'last_login', 'is_active', 'is_superuser',
                  'linked_person_name', 'password']
        read_only_fields = ['is_superuser', 'date_joined', 'last_login']

    def get_linked_person_name(self, obj):
        person = getattr(obj, 'linked_person', None)
        return person.full_name if person else None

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


class ChangePasswordSerializer(serializers.Serializer):
    """Parol o'zgartirish uchun — eski parol talab qilinadi."""
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_new_password(self, value):
        _validate_password_strength(value)
        return value
