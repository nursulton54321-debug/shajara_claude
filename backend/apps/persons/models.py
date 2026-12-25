import io
import os
import uuid
from django.core.files.base import ContentFile
from django.db import models
from apps.users.models import User
from .yosh import yosh_hisobla


def yangi_slug():
    """
    Ommaviy sahifa (/p/<slug>) manzili — tasodifiy, taxmin qilib bo'lmaydi.

    Ilgari slug ism-familiyadan yasalardi: ismni bilgan begona odam
    sahifani PIN'siz topa olardi.
    """
    return uuid.uuid4().hex


class Person(models.Model):
    GENDER_CHOICES = [('male', 'Erkak'), ('female', 'Ayol')]

    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    middle_name = models.CharField(max_length=100, blank=True)
    gender = models.CharField(max_length=10, choices=GENDER_CHOICES)
    child_number = models.PositiveIntegerField(null=True, blank=True, help_text="Nechanchi farzand")

    birth_date  = models.DateField(null=True, blank=True)
    death_date  = models.DateField(null=True, blank=True)
    deceased    = models.BooleanField(default=False, help_text="Vafot etganmi (sana ma'lum bo'lmasa ham)")
    birth_place = models.CharField(max_length=200, blank=True, help_text="Tug'ilgan joy (viloyat, shahar)")

    photo = models.ImageField(upload_to='photos/', null=True, blank=True)
    # Rasm bo'lmaganda ko'rsatiladigan ikonka. Bo'sh bo'lsa — jins bo'yicha
    # avtomatik tanlanadi. Qiymatlar frontenddagi AVATARS ro'yxatiga mos.
    avatar = models.CharField(max_length=20, blank=True, default='')
    photo_url = models.URLField(blank=True, default='')  # ImageKit CDN URL
    phone = models.CharField(max_length=20, blank=True)

    father = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL, related_name='children_as_father')
    mother = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL, related_name='children_as_mother')

    # 4.2 — foydalanuvchi o'z profiliga bog'lanishi
    linked_user = models.OneToOneField(User, null=True, blank=True,
                                       on_delete=models.SET_NULL, related_name='linked_person')
    # 4.3 — public link slug: /p/<slug>
    slug = models.SlugField(max_length=120, unique=True, blank=True, null=True)

    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='persons')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['child_number', 'birth_date']

    @property
    def full_name(self):
        return f"{self.last_name} {self.first_name} {self.middle_name}".strip()

    @property
    def age(self):
        """Vafot etgan bo'lsa — vafotdagi yosh; tirik bo'lsa — hozirgi yosh."""
        if not self.birth_date:
            return None
        if self.deceased and not self.death_date:
            # Vafot sanasi noma'lum — bugungi kungacha sanash yolg'on yosh beradi
            return None
        from django.utils import timezone
        end = self.death_date or timezone.localdate()
        return yosh_hisobla(self.birth_date, end)

    @property
    def age_would_be(self):
        """Vafot etgan bo'lsa — hozir necha yosh bo'lar edi. Tirik bo'lsa None."""
        if not self.birth_date or not self.death_date:
            return None
        from django.utils import timezone
        today = timezone.localdate()
        return yosh_hisobla(self.birth_date, today)

    @property
    def is_deceased(self):
        return self.deceased or self.death_date is not None

    def _optimize_photo(self):
        """6.2 — Rasmni WebP formatiga o'tkazish va max 800×800 ga resize qilish."""
        try:
            from PIL import Image as PILImage
            img = PILImage.open(self.photo)
            img = img.convert('RGB')
            img.thumbnail((800, 800), PILImage.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, format='WEBP', quality=85, method=6)
            buf.seek(0)
            # Faylni .webp kengaytmasi bilan saqlash
            old_name = os.path.basename(self.photo.name)
            previous = self.photo.name
            new_name = os.path.splitext(old_name)[0] + '.webp'
            self.photo.save(new_name, ContentFile(buf.read()), save=False)
            # Siqilmagan asl nusxa endi keraksiz — joy egallamasin
            if previous and previous != self.photo.name:
                try:
                    self.photo.storage.delete(previous)
                except Exception:
                    pass
        except Exception:
            pass  # Optimizatsiya muvaffaqiyatsiz bo'lsa — asl rasm qoladi

    def _sana_eslatmasini_moslash(self, eski):
        """
        Sana olib tashlansa, undan kelib chiqqan eslatma ham ketadi.

        Aks holda adashib kiritilgan vafot sanasi o'chirilgandan keyin ham
        bot tirik odamni har yili "vafot etgan" deb eslataverardi. Boshqa
        sanaga qo'lda qo'yilgan eslatmaga tegilmaydi.
        """
        for tur, oldin, hozir in (('birthday', eski.birth_date, self.birth_date),
                                  ('death', eski.death_date, self.death_date)):
            if oldin and not hozir:
                Reminder.objects.filter(person=self, type=tur, date=oldin).delete()
            elif hozir and not oldin:
                # Eskirgani uchun faolligi olingan eslatma sana bilan birga qaytadi
                Reminder.objects.filter(person=self, type=tur, is_active=False).update(is_active=True)

    def _izohlarda_ismni_yangila(self, eski_ism):
        """
        Avtomatik eslatma izohlaridagi eski ismni yangisiga almashtiradi.

        Faqat dastur o'zi yozgan matnga aynan teng izohlar o'zgaradi —
        odam qo'lda yozgan izohga tegilmaydi.
        """
        for shablon in ("{}ning tug'ilgan kuni", "{} vafot etgan sana"):
            Reminder.objects.filter(person=self, note=shablon.format(eski_ism)).update(
                note=shablon.format(self.full_name))
        # To'y izohida juftining ismi turadi
        Reminder.objects.filter(
            models.Q(family__husband=self) | models.Q(family__wife=self),
            type='wedding', note=f"To'y — {eski_ism}",
        ).exclude(person=self).update(note=f"To'y — {self.full_name}")

    def save(self, *args, **kwargs):
        # death_date kiritilsa, deceased avtomatik True bo'ladi
        if self.death_date:
            self.deceased = True
        # Slug avtomatik generatsiya — bir marta
        if not self.slug:
            self.slug = yangi_slug()

        # 6.2 — Yangi rasm yuklangan bo'lsa optimizatsiya qilamiz
        eski = Person.objects.filter(pk=self.pk).first() if self.pk else None
        _old_photo = eski.photo if eski else None
        super().save(*args, **kwargs)
        if eski and eski.full_name != self.full_name:
            self._izohlarda_ismni_yangila(eski.full_name)
        if eski:
            self._sana_eslatmasini_moslash(eski)
        # Rasm o'zgargan bo'lsa — optimize qilamiz va qayta saqlaymiz
        if self.photo and (not _old_photo or self.photo.name != _old_photo.name):
            if not self.photo.name.endswith('.webp'):
                self._optimize_photo()
                # photo.name o'zgardi — faqat photo fieldni update qilamiz
                Person.objects.filter(pk=self.pk).update(photo=self.photo.name)

    def __str__(self):
        return self.full_name


class MediaFile(models.Model):
    """
    Yuklangan rasm fayli — diskda emas, bazada.

    Render bepul tarifida disk har qayta ishga tushganda tozalanadi,
    shuning uchun rasmlar shu yerda saqlanadi (apps.persons.storage).
    """
    name         = models.CharField(max_length=300, unique=True, db_index=True)
    data         = models.BinaryField()
    content_type = models.CharField(max_length=100, default='application/octet-stream')
    size         = models.PositiveIntegerField(default=0)
    uploaded_at  = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Media fayl'
        verbose_name_plural = 'Media fayllar'

    def __str__(self):
        return f"{self.name} ({self.size // 1024} KB)"


class RestoreJob(models.Model):
    """
    Zahiradan tiklash jarayoni.

    Holat xotirada emas, bazada saqlanadi: server jarayoni qayta ishga
    tushsa ham (Render da xotira tugaganda shunday bo'ladi) interfeys
    natijani yo'qotmaydi va nima bo'lganini ko'rsata oladi.
    """
    STATES = [('running', 'Bajarilmoqda'), ('done', 'Tugadi'), ('error', 'Xato')]

    key         = models.CharField(max_length=32, unique=True, db_index=True)
    state       = models.CharField(max_length=12, choices=STATES, default='running')
    mode        = models.CharField(max_length=10, default='merge')
    step        = models.CharField(max_length=120, default='Boshlanmoqda')
    done_items  = models.PositiveIntegerField(default=0)
    total_items = models.PositiveIntegerField(default=0)
    result      = models.JSONField(null=True, blank=True)
    error       = models.TextField(blank=True, default='')
    started_at  = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-started_at']
        verbose_name = 'Tiklash jarayoni'
        verbose_name_plural = 'Tiklash jarayonlari'

    def __str__(self):
        return f"{self.key} — {self.state}"


class Reminder(models.Model):
    TYPE_CHOICES = [
        ('birthday',     "Tug'ilgan kun"),
        ('wedding',      "To'y / Nikoh"),
        ('school_start', "Maktabga borgan"),
        ('school_end',   "Maktabni tugatgan"),
        ('uni_start',    "O'qishga kirgan"),
        ('uni_end',      "O'qishni tugatgan"),
        ('work_start',   "Ishga kirgan"),
        ('work_end',     "Ishdan ketgan"),
        ('military',     "Harbiy xizmat"),
        ('hajj',         "Haj / Umra"),
        ('award',        "Mukofot / Unvon"),
        ('move',         "Ko'chib o'tgan"),
        ('illness',      "Kasallik / Davolanish"),
        ('travel',       "Sayohat"),
        ('death',        "Vafot etgan kun"),
        ('memorial',     "Xotira kuni"),
        ('other',        "Boshqa voqea"),
    ]

    TYPE_ICONS = {
        'birthday':    '🎂',
        'wedding':     '💍',
        'school_start':'🎒',
        'school_end':  '🎓',
        'uni_start':   '📚',
        'uni_end':     '🎓',
        'work_start':  '💼',
        'work_end':    '🏠',
        'military':    '🎖️',
        'hajj':        '🕌',
        'award':       '🏆',
        'move':        '🏡',
        'illness':     '🏥',
        'travel':      '✈️',
        'death':       '🌿',
        'memorial':    '🕯️',
        'other':       '📌',
    }

    TYPE_COLORS = {
        'birthday':    '#10b981',
        'wedding':     '#f43f5e',
        'school_start':'#6366f1',
        'school_end':  '#8b5cf6',
        'uni_start':   '#7c3aed',
        'uni_end':     '#a855f7',
        'work_start':  '#0ea5e9',
        'work_end':    '#64748b',
        'military':    '#d97706',
        'hajj':        '#059669',
        'award':       '#f59e0b',
        'move':        '#ec4899',
        'illness':     '#ef4444',
        'travel':      '#06b6d4',
        'death':       '#6b7280',
        'memorial':    '#94a3b8',
        'other':       '#a855f7',
    }

    person     = models.ForeignKey(Person, on_delete=models.CASCADE, related_name='reminders')
    # To'y eslatmasi qaysi oiladan kelib chiqqani. Oila o'chsa eslatma ham o'chadi —
    # shunda sana ikki joyda bir-biriga zid bo'lib qolmaydi.
    family     = models.ForeignKey('Family', on_delete=models.CASCADE, null=True, blank=True,
                                   related_name='reminders')
    type       = models.CharField(max_length=30, choices=TYPE_CHOICES)
    date       = models.DateField()
    note       = models.TextField(blank=True)
    is_active  = models.BooleanField(default=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['date']

    @property
    def icon(self):
        return self.TYPE_ICONS.get(self.type, '📌')

    @property
    def color(self):
        return self.TYPE_COLORS.get(self.type, '#a855f7')

    @property
    def days_until(self):
        from django.utils import timezone
        today = timezone.localdate()
        # Next occurrence (this year or next)
        try:
            next_date = self.date.replace(year=today.year)
        except ValueError:
            next_date = self.date.replace(year=today.year, day=28)
        if next_date < today:
            try:
                next_date = next_date.replace(year=today.year + 1)
            except ValueError:
                next_date = next_date.replace(year=today.year + 1, day=28)
        return (next_date - today).days

    def __str__(self):
        return f"{self.person.full_name} — {self.get_type_display()} ({self.date})"


# ── Ko'p oila arxitekturasi ──────────────────────────────────────
class Family(models.Model):
    """
    Bitta er-xotin juftini ifodalaydi.
    Bir shaxs bir nechta Family yozuvida bo'lishi mumkin (ko'p nikoh).
    Farzandlar Person.father / Person.mother orqali biriktirilgan —
    father+mother juftidan qaysi Family ekanini avtomatik aniqlanadi.
    """
    husband     = models.ForeignKey(Person, on_delete=models.CASCADE,
                                    related_name='families_as_husband')
    wife        = models.ForeignKey(Person, on_delete=models.CASCADE,
                                    related_name='families_as_wife')
    wedding_date  = models.DateField(null=True, blank=True, verbose_name="To'y sanasi")
    divorce_date  = models.DateField(null=True, blank=True, verbose_name="Ajralish sanasi")
    order         = models.PositiveSmallIntegerField(default=1, help_text="Nechanchi nikoh (1,2,3…)")
    note          = models.TextField(blank=True, verbose_name="Izoh")
    is_active     = models.BooleanField(default=True)
    created_by    = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='families')
    created_at    = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['wedding_date', 'order']
        constraints = [
            models.UniqueConstraint(fields=['husband', 'wife'], name='family_juft_yagona'),
        ]
        verbose_name = "Oila"
        verbose_name_plural = "Oilalar"

    @property
    def is_divorced(self):
        return self.divorce_date is not None

    @property
    def children(self):
        """Ushbu juftning farzandlari (father+mother orqali)."""
        return Person.objects.filter(father=self.husband, mother=self.wife)


# ── Audit Log ─────────────────────────────────────────────────────
class AuditLog(models.Model):
    ACTION_CHOICES = [
        ('create', 'Qo\'shildi'),
        ('update', 'Yangilandi'),
        ('delete', 'O\'chirildi'),
        ('login',  'Tizimga kirdi'),
        ('export', 'Eksport qildi'),
        ('import', 'Import qildi'),
    ]

    user        = models.ForeignKey(User, on_delete=models.SET_NULL,
                                    null=True, blank=True, related_name='audit_logs')
    action      = models.CharField(max_length=20, choices=ACTION_CHOICES)
    model_name  = models.CharField(max_length=50, blank=True)   # 'Person', 'Family', ...
    object_id   = models.PositiveIntegerField(null=True, blank=True)
    object_repr = models.CharField(max_length=200, blank=True)  # "Matayev Elyor"
    changes     = models.JSONField(default=dict, blank=True)     # {field: [old, new]}
    ip_address  = models.GenericIPAddressField(null=True, blank=True)
    timestamp   = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-timestamp']
        verbose_name = 'Audit Log'

    def __str__(self):
        return f"{self.user} | {self.action} | {self.model_name}:{self.object_id} | {self.timestamp:%Y-%m-%d %H:%M}"


# ── 4.1 Invite ─────────────────────────────────────────────────────
class Invite(models.Model):
    token      = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    person     = models.ForeignKey(Person, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name='invites',
                                   help_text="Ushbu invite qaysi shaxs uchun")
    note       = models.CharField(max_length=200, blank=True, help_text="Kim uchun yuborildi")
    created_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='invites_sent')
    used       = models.BooleanField(default=False)
    used_by    = models.ForeignKey(User, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name='invite_used')
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Invite'

    def __str__(self):
        target = self.person.full_name if self.person else '—'
        return f"Invite → {target} ({self.token})"

    @property
    def is_expired(self):
        if not self.expires_at:
            return False
        from django.utils import timezone
        return timezone.now() > self.expires_at

    @property
    def is_valid(self):
        return not self.used and not self.is_expired


# ── 12. Share Link (public tree) ──────────────────────────────────
class ShareLink(models.Model):
    """
    Vaqtinchalik umumiy havola — login talab qilmasdan shajarani ko'rish uchun.
    Token 7 kun amal qiladi (standart).
    """
    token      = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    created_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='share_links')
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_active  = models.BooleanField(default=True)
    note       = models.CharField(max_length=200, blank=True)
    view_count = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Share Link'

    def save(self, *args, **kwargs):
        if not self.expires_at:
            from django.utils import timezone
            self.expires_at = timezone.now() + timezone.timedelta(days=7)
        super().save(*args, **kwargs)

    @property
    def is_expired(self):
        from django.utils import timezone
        return timezone.now() > self.expires_at

    @property
    def is_valid(self):
        return self.is_active and not self.is_expired

    def __str__(self):
        return f"ShareLink {self.token} ({self.created_by})"


# ── 4.4 Push Subscription ──────────────────────────────────────────
class PushSubscription(models.Model):
    user     = models.ForeignKey(User, on_delete=models.CASCADE, related_name='push_subscriptions')
    endpoint = models.TextField(unique=True)
    p256dh   = models.TextField()
    auth     = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Push Subscription'

    def __str__(self):
        return f"{self.user} — {self.endpoint[:60]}"


class BackupLog(models.Model):
    """Avtomatik/qo'lda olingan zahira nusxalar tarixi."""
    created_at = models.DateTimeField(auto_now_add=True)
    trigger    = models.CharField(max_length=20, default='auto')  # auto | manual
    ok         = models.BooleanField(default=False)
    persons    = models.PositiveIntegerField(default=0)
    families   = models.PositiveIntegerField(default=0)
    size_kb    = models.PositiveIntegerField(default=0)
    sent_to    = models.PositiveIntegerField(default=0, help_text="Nechta adminga Telegram orqali yuborildi")
    error      = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
