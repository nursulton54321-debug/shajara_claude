from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone
import random, string

class SiteSetting(models.Model):
    """Sayt sozlamalari — yagona qator (singleton)."""
    site_pin = models.CharField(max_length=20, default='2026')

    class Meta:
        verbose_name = 'Sayt sozlamasi'

    def __str__(self):
        return 'Sayt sozlamalari'

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class OTPCode(models.Model):
    """Telegram orqali yuborilgan bir martalik kod."""
    phone      = models.CharField(max_length=30)
    code       = models.CharField(max_length=4)
    created_at = models.DateTimeField(auto_now_add=True)
    is_used    = models.BooleanField(default=False)

    class Meta:
        ordering = ['-created_at']

    def is_valid(self):
        elapsed = (timezone.now() - self.created_at).total_seconds()
        return not self.is_used and elapsed < 60

    @classmethod
    def generate(cls, phone):
        cls.objects.filter(phone=phone).delete()          # eskisini o'chir
        code = ''.join(random.choices(string.digits, k=4))
        return cls.objects.create(phone=phone, code=code)

    def __str__(self):
        return f"{self.phone} → {self.code}"


class TelegramChat(models.Model):
    """Foydalanuvchi telefon raqami → Telegram chat_id xaritalash."""
    phone      = models.CharField(max_length=30, unique=True)
    chat_id    = models.CharField(max_length=30)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Telegram Chat'

    def __str__(self):
        return f"{self.phone} → {self.chat_id}"


class User(AbstractUser):
    ROLE_ADMIN     = 'admin'
    ROLE_MODERATOR = 'moderator'
    ROLE_USER      = 'user'
    ROLE_CHOICES = [
        (ROLE_ADMIN,     'Admin'),
        (ROLE_MODERATOR, 'Moderator'),
        (ROLE_USER,      'Foydalanuvchi'),
    ]
    role  = models.CharField(max_length=16, choices=ROLE_CHOICES, default=ROLE_USER)
    phone = models.CharField(max_length=20, blank=True)
    # 4.1 — qaysi invite orqali ro'yxatdan o'tgan
    invite_token = models.CharField(max_length=64, blank=True)
    # Bot orqali tasdiqlangan Telegram akkaunti (telegram_ulash.py). telegram_id
    # bo'lmasa, telegram maydonidagi yozuv tekshirilmagan — ko'rsatilmaydi.
    telegram_id = models.BigIntegerField(null=True, blank=True, unique=True)
    telegram_ism = models.CharField(max_length=130, blank=True, default='')
    telegram = models.CharField(max_length=40, blank=True, default='')
    avatar = models.ImageField(upload_to='avatars/', blank=True, default='')
    # Shajaradan o'zini tanlagan, admin hali tasdiqlamagan shaxs
    sorov_shaxs = models.ForeignKey('persons.Person', null=True, blank=True,
                                    on_delete=models.SET_NULL, related_name='egalik_sorovlari')
    # O'zi ro'yxatdan o'tgan va admin hali ro'yxatda ko'rmagan
    yangi = models.BooleanField(default=False)

    @property
    def is_admin(self):
        """To'liq huquq: rol admin yoki superuser."""
        return self.role == self.ROLE_ADMIN or self.is_superuser

    @property
    def is_moderator(self):
        return self.role == self.ROLE_MODERATOR

    @property
    def can_edit(self):
        """Shajara ma'lumotlarini tahrirlay oladimi (admin yoki moderator)."""
        return self.is_admin or self.is_moderator

    @property
    def role_label(self):
        if self.is_superuser:
            return 'Super admin'
        return dict(self.ROLE_CHOICES).get(self.role, 'Foydalanuvchi')

    def __str__(self):
        return f"{self.get_full_name()} ({self.role})"
