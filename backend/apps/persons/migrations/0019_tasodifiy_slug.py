import uuid

from django.db import migrations


def slugni_almashtir(apps, schema_editor):
    """Ismdan yasalgan (taxmin qilinadigan) sluglar tasodifiysiga almashadi."""
    Person = apps.get_model('persons', 'Person')
    for pk in list(Person.objects.values_list('pk', flat=True)):
        Person.objects.filter(pk=pk).update(slug=uuid.uuid4().hex)


class Migration(migrations.Migration):

    dependencies = [
        ('persons', '0018_alter_reminder_type'),
    ]

    operations = [
        migrations.RunPython(slugni_almashtir, migrations.RunPython.noop),
    ]
