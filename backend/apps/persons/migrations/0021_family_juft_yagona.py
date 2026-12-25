"""
Bitta juft — bitta oila yozuvi.

Takrorlangan yozuvlar bitta qilinadi: to'y sanasi, ajralish va izoh
yo'qolmasligi uchun qoladigan yozuvga ko'chiriladi, eslatmalar ham.
"""
from collections import defaultdict

from django.db import migrations, models


def takrorlarni_birlashtir(apps, schema_editor):
    Family = apps.get_model('persons', 'Family')
    Reminder = apps.get_model('persons', 'Reminder')
    juftlar = defaultdict(list)
    for f in Family.objects.order_by('id'):
        juftlar[(f.husband_id, f.wife_id)].append(f)
    for oilalar in juftlar.values():
        asosiy, *ortiqcha = oilalar
        if not ortiqcha:
            continue
        for f in ortiqcha:
            for maydon in ('wedding_date', 'divorce_date', 'note'):
                if not getattr(asosiy, maydon) and getattr(f, maydon):
                    setattr(asosiy, maydon, getattr(f, maydon))
            asosiy.is_active = asosiy.is_active or f.is_active
        asosiy.save()
        for f in ortiqcha:
            for r in Reminder.objects.filter(family_id=f.id):
                bor = Reminder.objects.filter(
                    family_id=asosiy.id, person_id=r.person_id, type=r.type, date=r.date).exists()
                if bor:
                    r.delete()
                else:
                    r.family_id = asosiy.id
                    r.save(update_fields=['family'])
            f.delete()


class Migration(migrations.Migration):
    # Ma'lumot va cheklov alohida: PostgreSQL bitta tranzaksiyada
    # o'zgargan jadvalga cheklov qo'yishdan bosh tortishi mumkin
    atomic = False

    dependencies = [('persons', '0020_eskirgan_eslatmalar')]

    operations = [
        migrations.RunPython(takrorlarni_birlashtir, migrations.RunPython.noop, atomic=True),
        migrations.AddConstraint(
            model_name='family',
            constraint=models.UniqueConstraint(fields=('husband', 'wife'), name='family_juft_yagona'),
        ),
    ]
