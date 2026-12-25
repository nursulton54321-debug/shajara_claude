import threading
from datetime import timedelta

from django.db.models import Prefetch
from ._base import *
from apps.persons.audit import _diff  # `import *` pastki chiziqli nomlarni olib kelmaydi


def _imagekit_upload_now(person_id):
    """ImageKit ga yuklash — fon oqimida chaqiriladi."""
    import io as _io, logging, requests as _req
    from django.db import close_old_connections
    log = logging.getLogger(__name__)
    try:
        person = Person.objects.filter(pk=person_id).first()
        if not person or not person.photo:
            return
        with person.photo.open('rb') as fh:
            with PilImage.open(fh) as img:
                img = img.convert('RGB')
                img.thumbnail((800, 800), PilImage.LANCZOS)
                buf = _io.BytesIO()
                img.save(buf, 'JPEG', quality=85, optimize=True)
        fname = f"person_{person.pk}.jpg"
        resp = _req.post(
            'https://upload.imagekit.io/api/v1/files/upload',
            auth=(settings.IMAGEKIT_PRIVATE_KEY, ''),
            files={'file': (fname, buf.getvalue(), 'image/jpeg')},
            data={'fileName': fname, 'folder': '/shajara/photos/'},
            timeout=30,
        )
        if resp.status_code == 200:
            url = resp.json().get('url', '')
            if url:
                Person.objects.filter(pk=person.pk).update(photo_url=url)
                log.info("[ImageKit] OK: %s", url)
        else:
            log.warning("[ImageKit] status=%s %s", resp.status_code, resp.text[:200])
    except Exception as e:
        log.warning("[ImageKit] xato: %s", e)
    finally:
        close_old_connections()


def _upload_to_imagekit(instance):
    """
    CDN ga yuklashni fon oqimiga beradi.

    Ilgari bu yerda 30 soniyagacha davom etadigan tashqi so'rov
    to'g'ridan-to'g'ri bajarilardi — shu sababli shaxsni saqlash
    juda sekin ishlardi. Endi javob darhol qaytadi.
    """
    if not instance.photo:
        return
    if not (getattr(settings, 'IMAGEKIT_PRIVATE_KEY', '')
            and getattr(settings, 'IMAGEKIT_PUBLIC_KEY', '')
            and getattr(settings, 'IMAGEKIT_URL_ENDPOINT', '')):
        return
    threading.Thread(target=_imagekit_upload_now, args=(instance.pk,),
                     daemon=True, name=f'imagekit-{instance.pk}').start()


def _sync_one_reminder(person, kind, when, note, user):
    """
    Shaxsning avtomatik eslatmasini bitta holatga keltiradi.

    get_or_create() ishlatib bo'lmaydi: zahiradan tiklanganda yoki eski
    ma'lumotlarda bitta shaxsda bir xil turdagi ikkita eslatma bo'lishi
    mumkin — u holda get_or_create MultipleObjectsReturned bilan qulaydi
    va tahrirlash 500 xato beradi.
    """
    qs = Reminder.objects.filter(person=person, type=kind).order_by('id')
    if not when:
        return
    first = qs.first()
    if first is None:
        Reminder.objects.create(person=person, type=kind, date=when,
                                note=note, is_active=True, created_by=user)
        return
    # takrorlari bo'lsa — faqat birinchisi qoladi
    extra = list(qs[1:])
    if extra:
        Reminder.objects.filter(pk__in=[r.pk for r in extra]).delete()
    if first.date != when:
        Reminder.objects.filter(pk=first.pk).update(date=when)


def _sync_person_reminders(person, user):
    _sync_one_reminder(person, 'birthday', person.birth_date,
                       f"{person.full_name}ning tug'ilgan kuni", user)
    _sync_one_reminder(person, 'death', person.death_date,
                       f"{person.full_name} vafot etgan sana", user)


# Server bitta jarayonda ishlaydi (gunicorn workers=1), shuning uchun qulf yetarli
_yaratish_qulfi = threading.Lock()


class PersonListCreateView(generics.ListCreateAPIView):
    serializer_class = PersonShortSerializer
    # O'qish — faqat kirgan a'zoga, yozish — moderator/adminga.
    permission_classes = [IsEditorOrAuthenticatedReadOnly]

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return PersonSerializer
        return PersonShortSerializer

    def create(self, request, *args, **kwargs):
        """
        Aynan bir xil ma'lumot bir daqiqada ikkinchi marta kelsa, bu yangi
        odam emas: tugma ikki marta bosilgan yoki so'rov takrorlangan.
        Yangi yozuv o'rniga borini qaytaramiz.
        """
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with _yaratish_qulfi:
            bor = self._hozirgina_yaratilgan(serializer.validated_data)
            if not bor:
                serializer.save(created_by=request.user)
        if bor:
            return Response(self.get_serializer(bor).data, status=status.HTTP_201_CREATED)
        self._yakunla(serializer.instance)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def _hozirgina_yaratilgan(self, d):
        maydonlar = ('first_name', 'last_name', 'middle_name', 'gender', 'child_number',
                     'birth_date', 'death_date', 'father', 'mother')
        return Person.objects.filter(
            created_by=self.request.user,
            created_at__gte=timezone.now() - timedelta(minutes=1),
            **{m: d.get(m) if d.get(m) is not None else Person._meta.get_field(m).get_default()
               for m in maydonlar},
        ).order_by('id').first()

    def _yakunla(self, instance):
        _upload_to_imagekit(instance)
        log_action(self.request, 'create', instance)
        _sync_person_reminders(instance, self.request.user)

    def get_queryset(self):
        # Oilalarni oldindan yuklaymiz — aks holda har bir shaxs uchun
        # alohida so'rov ketadi va ro'yxat juda sekin ochiladi
        qs = Person.objects.prefetch_related(
            Prefetch('families_as_husband',
                     queryset=Family.objects.filter(is_active=True).select_related('wife')),
            Prefetch('families_as_wife',
                     queryset=Family.objects.filter(is_active=True).select_related('husband')),
        )
        search = self.request.query_params.get('search')
        gender = self.request.query_params.get('gender')
        if search:
            qs = qs.filter(
                Q(first_name__icontains=search) |
                Q(last_name__icontains=search) |
                Q(middle_name__icontains=search)
            )
        if gender:
            qs = qs.filter(gender=gender)
        return qs


class PersonDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PersonSerializer
    permission_classes = [IsEditorOrAuthenticatedReadOnly]
    queryset = Person.objects.all()

    def get_permissions(self):
        if self.request.method == 'DELETE':
            return [IsAdmin()]
        if self.request.method in ('PUT', 'PATCH'):
            # Ilgari IsAuthenticated edi — ya'ni ro'yxatdan o'tgan har
            # qanday odam istalgan shaxsni tahrirlay olardi.
            return [IsModeratorOrAdmin()]
        return [IsEditorOrAuthenticatedReadOnly()]

    def perform_update(self, serializer):
        old = instance_to_dict(serializer.instance)
        instance = serializer.save()
        _upload_to_imagekit(instance)
        new = instance_to_dict(instance)
        changes = _diff(old, new)
        if changes:
            log_action(self.request, 'update', instance, changes=changes)
        _sync_person_reminders(instance, self.request.user)

    def perform_destroy(self, instance):
        log_action(self.request, 'delete', instance, changes={'repr': str(instance)})
        instance.delete()


class PersonTreeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        # Oilalarni oldindan yuklaymiz (N+1 oldini olish)
        persons = Person.objects.prefetch_related(
            Prefetch('families_as_husband', queryset=Family.objects.filter(is_active=True)),
            Prefetch('families_as_wife',    queryset=Family.objects.filter(is_active=True)),
        )
        data = PersonTreeSerializer(persons, many=True, context={'request': request}).data
        nodes, edges = [], []
        for p in data:
            nodes.append({'id': str(p['id']), 'type': 'personNode', 'data': p, 'position': {'x': 0, 'y': 0}})
            if p['father_id']:
                edges.append({'id': f"f-{p['id']}", 'source': str(p['father_id']), 'target': str(p['id']), 'type': 'smoothstep'})
            if p['mother_id']:
                edges.append({'id': f"m-{p['id']}", 'source': str(p['mother_id']), 'target': str(p['id']), 'type': 'smoothstep'})
        return Response({'nodes': nodes, 'edges': edges})


class StatisticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.persons.services import get_statistics
        return Response(get_statistics())


class BirthdaysView(APIView):
    # Ilgari AllowAny edi: loginsiz butun oilaning tug'ilgan sanalari
    # va ismlari ko'rinardi.
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        persons = Person.objects.filter(birth_date__month=today.month,
                                        death_date__isnull=True, deceased=False)
        data = PersonShortSerializer(persons, many=True, context={'request': request}).data
        return Response(data)
