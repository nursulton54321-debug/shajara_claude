import secrets
from django.db import models
from django.utils import timezone
from apps.users.models import User


class TelegramUser(models.Model):
    """Telegram orqali ro'yxatdan o'tgan foydalanuvchi."""
    STATUS_PENDING  = 'pending'
    STATUS_APPROVED = 'approved'
    STATUS_REJECTED = 'rejected'
    STATUS_CHOICES  = [
        (STATUS_PENDING,  'Kutilmoqda'),
        (STATUS_APPROVED, 'Tasdiqlangan'),
        (STATUS_REJECTED, 'Rad etilgan'),
    ]

    telegram_id   = models.BigIntegerField(unique=True, verbose_name='Telegram ID')
    telegram_name = models.CharField(max_length=200, blank=True, verbose_name='Telegram ismi')
    full_name     = models.CharField(max_length=200, blank=True, verbose_name='Kiritilgan ism')
    user          = models.OneToOneField(
        User, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='telegram_profile', verbose_name='Django foydalanuvchi'
    )
    status        = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    awaiting_invite_token = models.CharField(max_length=64, blank=True, default='')
    awaiting_name = models.BooleanField(
        default=False,
        verbose_name='Ism kutilmoqda',
        help_text="Foydalanuvchi /start bosdi, ism javobini kutyapmiz",
    )
    invited_by    = models.ForeignKey(
        'self', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='invited_users', verbose_name='Kim taklif qildi'
    )
    approved_by   = models.ForeignKey(
        'self', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='approvals', verbose_name='Kim tasdiqladi'
    )
    approved_at   = models.DateTimeField(null=True, blank=True)
    created_at    = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'Telegram foydalanuvchi'
        verbose_name_plural = 'Telegram foydalanuvchilar'
        ordering            = ['-created_at']

    def __str__(self):
        return f"{self.full_name or self.telegram_name} ({self.telegram_id})"

    @property
    def is_approved(self):
        return self.status == self.STATUS_APPROVED

    @property
    def is_admin(self):
        return bool(self.user and self.user.is_admin)

    @property
    def is_moderator(self):
        return bool(self.user and self.user.is_moderator)

    @property
    def can_edit(self):
        return bool(self.user and self.user.can_edit)

    @property
    def role_label(self):
        if not self.user:
            return 'user'
        if self.user.is_superuser:
            return 'superadmin'
        return self.user.role

    def approve(self, approved_by=None):
        """Foydalanuvchini tasdiqlash va Django User yaratish (sync)."""
        if self.status == self.STATUS_APPROVED:
            return
        username = f'tg_{self.telegram_id}'
        if not self.user:
            user, _ = User.objects.get_or_create(
                username=username,
                defaults={'first_name': self.full_name, 'role': 'user'},
            )
            self.user = user
        self.status      = self.STATUS_APPROVED
        self.approved_by = approved_by
        self.approved_at = timezone.now()
        self.save()

    async def aapprove(self, approved_by=None):
        """Async versiya."""
        if self.status == self.STATUS_APPROVED:
            return
        username = f'tg_{self.telegram_id}'
        if not self.user:
            user, _ = await User.objects.aget_or_create(
                username=username,
                defaults={'first_name': self.full_name, 'role': 'user'},
            )
            self.user = user
        self.status      = self.STATUS_APPROVED
        self.approved_by = approved_by
        self.approved_at = timezone.now()
        await self.asave()

    def reject(self):
        self.status = self.STATUS_REJECTED
        self.save()

    async def areject(self):
        self.status = self.STATUS_REJECTED
        await self.asave()


class BotInvite(models.Model):
    """Bir martalik invite link."""
    token      = models.CharField(max_length=64, unique=True, default=secrets.token_urlsafe)
    created_by = models.ForeignKey(
        TelegramUser, on_delete=models.CASCADE, related_name='created_invites'
    )
    expires_at = models.DateTimeField()
    used_by    = models.ForeignKey(
        TelegramUser, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='used_invite'
    )
    is_used    = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'Bot invite'
        verbose_name_plural = 'Bot invitelar'
        ordering            = ['-created_at']

    def __str__(self):
        return f"Invite {self.token[:12]}... ({self.created_by})"

    @property
    def is_valid(self):
        return not self.is_used and timezone.now() < self.expires_at

    @classmethod
    def create_for(cls, tg_user, days=7):
        expires = timezone.now() + timezone.timedelta(days=days)
        return cls.objects.create(created_by=tg_user, expires_at=expires)


class EslatmaYurishi(models.Model):
    """
    Kunlik eslatma qaysi kuni yuborilgani.

    Ikki vazifasi bor:

    1. Takrorni to'sadi. `sana` unique, shuning uchun
       `get_or_create` bir kunda ikkinchi yuborishga yo'l qo'ymaydi —
       server qayta ishga tushsa ham.

    2. Uxlab qolgan serverni qutqaradi. Render bepul tarifida
       server kechasi uxlaydi, ya'ni soat 09:00 da hech kim
       turmaydi va cron o'tib ketadi. Shu yozuv bo'lmasa, server
       uyg'onganda "bugun yuborilganmi?" degan savolga javob
       yo'q edi. Endi bor: yo'q bo'lsa — darhol yuboriladi.
    """
    sana         = models.DateField(unique=True, verbose_name='Sana')
    eslatma_soni = models.IntegerField(default=0, verbose_name='Eslatma soni')
    yuborilgan   = models.IntegerField(default=0, verbose_name='Yuborilgan xabar')
    xatolar      = models.IntegerField(default=0, verbose_name='Yuborilmagan')
    push_yuborilgan = models.IntegerField(default=0, verbose_name='Yuborilgan push')
    vaqt         = models.DateTimeField(auto_now_add=True, verbose_name='Yuborilgan vaqt')
    # Yozuv yuborishdan OLDIN yaratiladi (takrorni to'sish uchun). Server shu
    # orada o'chsa, tugagan=False qoladi va yurish qayta bajariladi.
    tugagan      = models.BooleanField(default=False, verbose_name='Oxirigacha bajarilgan')

    class Meta:
        ordering = ['-sana']
        verbose_name        = 'Kunlik eslatma yurishi'
        verbose_name_plural = 'Kunlik eslatma yurishlari'

    def __str__(self):
        return f"{self.sana}: {self.eslatma_soni} eslatma, {self.yuborilgan} xabar"


class BotGuruh(models.Model):
    """Bot xabar yuboradigan guruh (apps/bot/handlers/guruh.py)."""
    chat_id    = models.BigIntegerField(unique=True, verbose_name='Chat ID')
    nomi       = models.CharField(max_length=200, blank=True, default='', verbose_name='Nomi')
    faol       = models.BooleanField(default=True, verbose_name='Faol')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Bot guruhi'
        verbose_name_plural = 'Bot guruhlari'

    def __str__(self):
        return self.nomi or str(self.chat_id)


class TabrikXabari(models.Model):
    """Yangi yil tabrigi shu chatga ketganmi — VAQTINCHA (apps/bot/bayram)."""
    OLINDI, KETDI, XATO = 'olindi', 'ketdi', 'xato'

    yil     = models.PositiveSmallIntegerField()
    chat_id = models.BigIntegerField()
    holat   = models.CharField(max_length=8, default=OLINDI)
    vaqt    = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['yil', 'chat_id'], name='tabrik_yil_chat')]


class BotHolat(models.Model):
    """
    Bot suhbat holati — RAM emas, baza.

    Ilgari holat faqat jarayon ichida edi. Render bepul tarifida
    server uxlab qoladi va uyg'onganda yarmida qolgan ish yo'qolardi:
    odam o'n qadamni to'ldirgan bo'lsa ham, bot "qaysi qadam" ekanini
    unutardi.
    """
    TUR_USER   = 'user'
    TUR_CHAT   = 'chat'
    TUR_BOT    = 'bot'
    TUR_SUHBAT = 'suhbat'
    TUR_TANLOV = [
        (TUR_USER,   'Foydalanuvchi ma\'lumoti'),
        (TUR_CHAT,   'Chat ma\'lumoti'),
        (TUR_BOT,    'Bot ma\'lumoti'),
        (TUR_SUHBAT, 'Suhbat holati'),
    ]

    tur         = models.CharField(max_length=16, choices=TUR_TANLOV, verbose_name='Turi')
    kalit       = models.CharField(max_length=128, verbose_name='Kalit')
    qiymat      = models.JSONField(default=dict, blank=True, verbose_name='Qiymat')
    yangilangan = models.DateTimeField(auto_now=True, verbose_name='Yangilangan')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['tur', 'kalit'], name='bot_holat_tur_kalit'),
        ]
        indexes = [models.Index(fields=['tur'])]
        verbose_name = 'Bot holati'
        verbose_name_plural = 'Bot holatlari'

    def __str__(self):
        return f'{self.tur}:{self.kalit}'
