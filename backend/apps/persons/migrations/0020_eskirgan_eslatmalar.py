from django.db import migrations


def eskirganini_ochir(apps, schema_editor):
    """
    Sanasi olib tashlangan shaxslarda qolib ketgan avtomatik eslatmalar.

    Yozuv o'chirilmaydi, faqat faolligi olinadi: admin sahifasida ko'rinib
    turadi va kerak bo'lsa qayta yoqiladi. Qo'lda yozilganlarga tegilmaydi.
    """
    Reminder = apps.get_model('persons', 'Reminder')
    Reminder.objects.filter(type='birthday', person__birth_date__isnull=True,
                            note__endswith="ning tug'ilgan kuni").update(is_active=False)
    Reminder.objects.filter(type='death', person__death_date__isnull=True,
                            note__endswith=' vafot etgan sana').update(is_active=False)


class Migration(migrations.Migration):

    dependencies = [
        ('persons', '0019_tasodifiy_slug'),
    ]

    operations = [
        migrations.RunPython(eskirganini_ochir, migrations.RunPython.noop),
    ]
