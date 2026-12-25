"""
Shared business logic — bot va veb ikkalasi ham shu funksiyalarni ishlatadi.
"""
import datetime
from django.utils import timezone


GENDER_ALIASES = {
    'male': 'male', 'erkak': 'male', 'm': 'male', 'e': 'male', 'мужской': 'male', 'м': 'male',
    'female': 'female', 'ayol': 'female', 'f': 'female', 'a': 'female', 'женский': 'female', 'ж': 'female',
}


def normalize_gender(raw):
    """'Ayol', 'erkak', 'F' kabi qiymatlarni 'male'/'female' ga keltiradi; tanilmasa None."""
    return GENDER_ALIASES.get(str(raw or '').strip().lower())


_FEMALE_PATRONYMIC = ('ovna', 'evna', 'yevna', 'qizi')
_MALE_PATRONYMIC   = ('ovich', 'evich', 'yevich', "o'g'li", 'o‘g‘li', "o`g`li", 'ogli', "ug'li", 'ugli')
_FEMALE_SURNAME    = ('ova', 'eva', 'yeva', 'aya')
_MALE_SURNAME      = ('ov', 'ev', 'yev', 'iy')


def guess_gender(last_name='', middle_name=''):
    """Otasining ismi va familiya qo'shimchasidan jinsni taxmin qiladi; aniq bo'lmasa None."""
    mid = str(middle_name or '').strip().lower()
    last = str(last_name or '').strip().lower()
    if mid.endswith(_FEMALE_PATRONYMIC):
        return 'female'
    if mid.endswith(_MALE_PATRONYMIC):
        return 'male'
    if last.endswith(_FEMALE_SURNAME):
        return 'female'
    if last.endswith(_MALE_SURNAME):
        return 'male'
    return None


def is_descendant(candidate, person) -> bool:
    """candidate — person'ning o'zi yoki avlodi bo'lsa True (ota/ona halqasi oldini olish)."""
    from apps.persons.models import Person
    if candidate is None or person is None or person.pk is None:
        return False
    seen, frontier = set(), [candidate.pk]
    while frontier:
        if person.pk in frontier:
            return True
        seen.update(frontier)
        frontier = [
            pid
            for pair in Person.objects.filter(pk__in=frontier).values_list('father_id', 'mother_id')
            for pid in pair
            if pid and pid not in seen
        ]
    return False


def descendant_ids(person_id) -> set:
    """Shaxsning barcha farzand, nevara va h.k. id lari."""
    from apps.persons.models import Person
    from django.db.models import Q
    result, frontier = set(), {person_id}
    while frontier:
        nxt = set(Person.objects.filter(Q(father_id__in=frontier) | Q(mother_id__in=frontier))
                  .values_list('id', flat=True)) - result
        result |= nxt
        frontier = nxt
    return result


def gender_change_error(person, new_gender):
    """Jinsni o'zgartirish farzandlardagi ota/ona bog'lanishini buzsa — xato matni."""
    if not person.pk or new_gender == person.gender:
        return None
    from apps.persons.models import Person
    if new_gender == 'female' and Person.objects.filter(father=person).exists():
        return ("Bu shaxs boshqa shaxslarga ota qilib bog'langan. "
                "Avval o'sha farzandlarda otani o'zgartiring.")
    if new_gender == 'male' and Person.objects.filter(mother=person).exists():
        return ("Bu shaxs boshqa shaxslarga ona qilib bog'langan. "
                "Avval o'sha farzandlarda onani o'zgartiring.")
    return None


def sync_family_roles(person):
    """Jins o'zgargach oilalardagi er/xotin rolini shaxsning jinsiga moslaydi."""
    from apps.persons.models import Family
    wrong_slot = 'wife' if person.gender == 'male' else 'husband'
    for fam in Family.objects.filter(**{wrong_slot: person}):
        fam.husband_id, fam.wife_id = fam.wife_id, fam.husband_id
        fam.save(update_fields=['husband', 'wife'])


def days_until(stored_date, today) -> int:
    """Keyingi yillik uchrashuvga necha kun. Yil-mustaqil."""
    try:
        nd = stored_date.replace(year=today.year)
    except ValueError:
        nd = stored_date.replace(year=today.year, day=28)
    if nd < today:
        try:
            nd = nd.replace(year=today.year + 1)
        except ValueError:
            nd = nd.replace(year=today.year + 1, day=28)
    return (nd - today).days


def next_occurrence(stored_date, today):
    """Keyingi yillik uchrashuv sanasi."""
    try:
        nd = stored_date.replace(year=today.year)
    except ValueError:
        nd = stored_date.replace(year=today.year, day=28)
    if nd < today:
        try:
            nd = nd.replace(year=today.year + 1)
        except ValueError:
            nd = nd.replace(year=today.year + 1, day=28)
    return nd


def get_statistics(today=None):
    """
    Shajara statistikasini dict shaklida qaytaradi.
    Bot va veb bir xil hisoblaydi.
    """
    from .models import Person
    from django.db.models import Q
    today = today or timezone.localdate()
    from django.db.models import Count
    # Oltita alohida COUNT o'rniga bitta so'rov — uzoq bazada sezilarli tez.
    # Alias nomlari maydon nomlari bilan to'qnashmasligi uchun "n_" prefiksi.
    agg = Person.objects.aggregate(
        n_total=Count('id'),
        n_male=Count('id', filter=Q(gender='male')),
        n_female=Count('id', filter=Q(gender='female')),
        n_deceased=Count('id', filter=Q(death_date__isnull=False) | Q(deceased=True)),
        n_alive=Count('id', filter=Q(death_date__isnull=True, deceased=False)),
        n_month=Count('id', filter=Q(birth_date__month=today.month)),
    )
    return {
        'total':    agg['n_total'] or 0,
        'male':     agg['n_male'] or 0,
        'female':   agg['n_female'] or 0,
        'deceased': agg['n_deceased'] or 0,
        'alive':    agg['n_alive'] or 0,
        'this_month_birthdays': agg['n_month'] or 0,
    }


def _yosh_izohi(age: int, vafot_etgan: bool) -> str:
    """
    Tug'ilgan kun eslatmasidagi yosh jumlasi.

    Vafot etgan odam haqida "94 yosh bo'ladi" deyish uni tirikdek
    ko'rsatadi. Tug'ilgan kuni eslatmalarda qoladi — xotira uchun kerak —
    lekin jumla shart maylga o'tadi: "94 yosh bo'lar edi".
    """
    return f"{age} yosh bo'lar edi" if vafot_etgan else f"{age} yosh bo'ladi"


async def collect_reminders(time_f: str, today=None) -> list[dict]:
    """
    Reminder modeli + Person.birth_date fallback.
    Bot va veb bir xil mantiq bilan ishlaydi.
    """
    from .models import Person, Reminder

    today = today or timezone.localdate()
    items: list[dict] = []
    seen_pids: set[int] = set()

    # 1. Reminder modelidan
    async for r in Reminder.objects.filter(is_active=True).select_related('person'):
        p  = r.person
        du = days_until(r.date, today)
        nd = next_occurrence(r.date, today)

        if   time_f == 'today' and du != 0:                     continue
        elif time_f == 'week'  and du > 6:                      continue
        elif time_f == 'month' and r.date.month != today.month: continue

        note = r.note or ''
        if r.type == 'birthday':
            seen_pids.add(p.id)
            age = today.year - r.date.year + (
                0 if (today.month, today.day) <= (r.date.month, r.date.day) else 1
            )
            note = _yosh_izohi(age, p.is_deceased)

        items.append({
            'date':        nd,
            'days_until':  du,
            'type':        r.type,
            'icon':        r.icon,
            'person_id':   p.id,
            'person_name': p.full_name,
            'gender':      p.gender,
            'label':       r.get_type_display(),
            'note':        note,
            # Kunlik bot xabari uchun: `date` keyingi yilgi takrorni
            # ko'rsatadi, asl yil esa yo'qoladi — vafotiga necha yil
            # bo'lganini hisoblash uchun kerak.
            'asl_sana':    r.date,
            'vafot_etgan': p.is_deceased,
        })

    # 2. Person.birth_date (Reminder DB da yo'q bo'lganlari)
    # deceased=False ham shart: vafot sanasi noma'lum, lekin vafot etgani
    # belgilangan odamlar ham bor. Ularsiz bu ro'yxatda "yosh bo'ladi"
    # deb chiqib qolardi.
    async for p in Person.objects.filter(
        birth_date__isnull=False, death_date__isnull=True, deceased=False
    ).only('id', 'last_name', 'first_name', 'middle_name', 'birth_date',
           'gender', 'death_date', 'deceased'):
        if p.id in seen_pids:
            continue
        bd = p.birth_date
        du = days_until(bd, today)
        nd = next_occurrence(bd, today)

        if   time_f == 'today' and du != 0:                continue
        elif time_f == 'week'  and du > 6:                  continue
        elif time_f == 'month' and bd.month != today.month: continue

        age = today.year - bd.year + (
            0 if (today.month, today.day) <= (bd.month, bd.day) else 1
        )
        items.append({
            'date':        nd,
            'days_until':  du,
            'type':        'birthday',
            'icon':        '🎂',
            'person_id':   p.id,
            'person_name': p.full_name,
            'gender':      p.gender,
            'label':       "Tug'ilgan kun",
            'note':        _yosh_izohi(age, p.is_deceased),
            'asl_sana':    bd,
            'vafot_etgan': p.is_deceased,
        })

    items.sort(key=lambda x: (x['days_until'], x['person_name']))
    return items


# ── Nikoh sanasi: yagona manba Family.wedding_date ───────────────
def sync_family_reminders(family, user=None):
    """
    Oiladagi to'y sanasidan ikkala juftga ham 'wedding' eslatmasini yasaydi.

    Nega kerak: to'y sanasi ilgari ikki joyda — Family da va Reminder da —
    alohida saqlanardi. Biri o'zgarsa ikkinchisi eskicha qolib, statistika
    bilan shaxs kartasi bir-biriga zid ma'lumot ko'rsatardi. Endi Family
    yagona manba, eslatmalar esa undan kelib chiqadi.
    """
    from apps.persons.models import Reminder

    pairs = [(family.husband, family.wife), (family.wife, family.husband)]
    date = family.wedding_date if family.is_active else None

    from django.db.models import Q

    for person, partner in pairs:
        if person is None:
            continue
        # Shu oilanikilar va hali hech qaysi oilaga bog'lanmagan eski eslatmalar.
        # Bog'lanmaganini ham olamiz, aks holda eski yozuv yonida ikkinchisi paydo bo'ladi.
        qs = Reminder.objects.filter(
            Q(family_id=family.pk) | Q(family__isnull=True),
            person=person, type='wedding',
        )
        if not date:
            Reminder.objects.filter(person=person, type='wedding',
                                    family_id=family.pk).delete()
            continue
        note = f"To'y — {partner.full_name}" if partner else "To'y"
        row = qs.order_by('id').first()
        if row is None:
            Reminder.objects.create(person=person, type='wedding', date=date,
                                    note=note, is_active=True,
                                    family_id=family.pk, created_by=user)
        else:
            qs.exclude(pk=row.pk).delete()
            Reminder.objects.filter(pk=row.pk).update(
                date=date, note=note, family_id=family.pk, is_active=True)


def adopt_orphan_wedding_reminders(family):
    """
    Eski ma'lumot: to'y sanasi faqat eslatmada bor, oilada yo'q.
    Shunday eslatmani oilaga bog'lab, sanani Family ga ko'chiramiz —
    shundan keyin butun tizim bitta sanadan foydalanadi.
    """
    from apps.persons.models import Reminder

    if family.wedding_date:
        return False
    people = [p for p in (family.husband, family.wife) if p is not None]
    if not people:
        return False
    row = (Reminder.objects
           .filter(person__in=people, type='wedding', family__isnull=True)
           .order_by('date', 'id')
           .first())
    if row is None:
        return False
    family.wedding_date = row.date
    family.save(update_fields=['wedding_date'])
    return True


# ── Bot orqali yozish: veb bilan bir xil iz qoldiradi ────────────
def audit_yoz(user, action, instance, changes=None):
    """Audit jurnaliga yozadi — botda HTTP so'rov yo'q, shuning uchun IP bo'sh."""
    from types import SimpleNamespace
    from .audit import log_action
    log_action(SimpleNamespace(user=user, META={}), action, instance, changes=changes)


def tahrirni_saqla(person, user):
    """Botdagi tahrirni audit va avtomatik eslatmalar bilan birga saqlaydi."""
    from django.db import transaction
    from .audit import _diff, instance_to_dict
    from .models import Person
    from .views_pkg.persons import _sync_person_reminders

    with transaction.atomic():
        eski = instance_to_dict(Person.objects.get(pk=person.pk))
        person.save()
        farq = _diff(eski, instance_to_dict(person))
        if farq:
            audit_yoz(user, 'update', person, farq)
        _sync_person_reminders(person, user)


def farzand_raqami_egasi(raqam, father_id, mother_id, exclude_id=None):
    """
    Shu raqam bir ota-onaning boshqa farzandiga yozilgan bo'lsa
    (shaxs, birinchi bo'sh raqam), aks holda None.

    Ikkinchi ota-onasi boshqa ekani ma'lum bo'lsa (ikki nikoh) aka-uka
    hisoblanmaydi. Saytdagi `utils/childNumber.js` bilan bir xil qoida.
    """
    from django.db.models import Q
    from .models import Person
    if not raqam or not (father_id or mother_id):
        return None
    bir = Q()
    if father_id:
        bir |= Q(father_id=father_id)
    if mother_id:
        bir |= Q(mother_id=mother_id)
    aka_uka = [
        p for p in Person.objects.filter(bir).exclude(pk=exclude_id).order_by('id')
        if not (father_id and p.father_id and p.father_id != father_id)
        and not (mother_id and p.mother_id and p.mother_id != mother_id)
    ]
    egasi = next((p for p in aka_uka if p.child_number == raqam), None)
    if not egasi:
        return None
    band = {p.child_number for p in aka_uka}
    return egasi, next(n for n in range(1, len(band) + 2) if n not in band)


def bot_shaxsini_yarat(d, user):
    """
    Botdan kelgan arizani shaxsga aylantiradi.

    Hammasi bitta tranzaksiyada: o'rtada xato chiqsa yarim yozuv
    qolmaydi va admin arizani qayta tasdiqlay oladi.
    Sana noto'g'ri bo'lsa ValueError.
    """
    from django.db import transaction
    from django.utils.dateparse import parse_date
    from .models import Family, Person
    from .sanalar import sana_xatolari
    from .views_pkg.persons import _sync_person_reminders

    tugilgan = parse_date(d.get('birth_date_iso') or '')
    vafot    = parse_date(d.get('death_date_iso') or '')
    xato = sana_xatolari(tugilgan, vafot)
    if xato:
        raise ValueError(next(iter(xato.values())))

    def bor(pk, jins):
        return pk if pk and Person.objects.filter(pk=pk, gender=jins).exists() else None

    with transaction.atomic():
        person = Person.objects.create(
            first_name=d.get('first_name', ''),
            last_name=d.get('last_name', ''),
            middle_name=d.get('middle_name', ''),
            gender=d.get('gender', 'male'),
            birth_place=d.get('birth_place', ''),
            phone=d.get('phone', ''),
            deceased=d.get('deceased', False),
            birth_date=tugilgan,
            death_date=vafot,
            child_number=d.get('child_number') or None,
            father_id=bor(d.get('father_id'), 'male'),
            mother_id=bor(d.get('mother_id'), 'female'),
            created_by=user,
        )
        audit_yoz(user, 'create', person)
        _sync_person_reminders(person, user)

        juft_jinsi = 'female' if person.gender == 'male' else 'male'
        juft_id = bor(d.get('spouse_id'), juft_jinsi)
        if juft_id:
            er, xotin = (person.pk, juft_id) if person.gender == 'male' else (juft_id, person.pk)
            oila = Family.objects.create(husband_id=er, wife_id=xotin, created_by=user)
            audit_yoz(user, 'create', oila)
    return person
