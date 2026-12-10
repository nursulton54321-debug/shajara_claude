"""
Mavjud ma'lumotdagi to'y sanalarini bitta manbaga keltiradi.

Ilgari sana Family.wedding_date da ham, 'wedding' turidagi Reminder da ham
alohida yotardi. Bog'lanmagani uchun Statistika bo'limi (Family dan o'qiydi)
bilan shaxs kartasi (eslatmadan o'qiydi) har xil ma'lumot ko'rsatardi.
Bu migratsiya deploy paytida o'zi ishlaydi.
"""
from django.db import migrations


def link(apps, schema_editor):
    Family = apps.get_model('persons', 'Family')
    Reminder = apps.get_model('persons', 'Reminder')

    def full_name(p):
        if p is None:
            return ''
        parts = [p.last_name, p.first_name, p.middle_name]
        return ' '.join(x for x in parts if x).strip()

    for fam in Family.objects.select_related('husband', 'wife'):
        people = [p for p in (fam.husband, fam.wife) if p is not None]
        if not people:
            continue

        # 1) Sana faqat eslatmada qolgan bo'lsa — oilaga ko'chiramiz
        if not fam.wedding_date:
            row = (Reminder.objects
                   .filter(person__in=people, type='wedding', family__isnull=True)
                   .order_by('date', 'id').first())
            if row is not None:
                fam.wedding_date = row.date
                fam.save(update_fields=['wedding_date'])

        if not fam.wedding_date or not fam.is_active:
            continue

        # 2) Ikkala juftga ham bitta, oilaga bog'langan eslatma qoldiramiz
        for person, partner in ((fam.husband, fam.wife), (fam.wife, fam.husband)):
            if person is None:
                continue
            note = f"To'y — {full_name(partner)}" if partner else "To'y"
            qs = Reminder.objects.filter(person=person, type='wedding').order_by('id')
            first = qs.first()
            if first is None:
                Reminder.objects.create(person=person, type='wedding',
                                        date=fam.wedding_date, note=note,
                                        is_active=True, family=fam)
            else:
                qs.exclude(pk=first.pk).delete()
                Reminder.objects.filter(pk=first.pk).update(
                    date=fam.wedding_date, note=note, family=fam, is_active=True)

    # 3) Hech qaysi oilaga tegishli bo'lmay qolgan to'y eslatmalari
    Reminder.objects.filter(type='wedding', family__isnull=True).delete()


def noop(apps, schema_editor):
    """Orqaga qaytarishda hech narsa o'zgartirilmaydi — ma'lumot yo'qolmasin."""


class Migration(migrations.Migration):

    dependencies = [('persons', '0016_reminder_family')]

    operations = [migrations.RunPython(link, noop)]
