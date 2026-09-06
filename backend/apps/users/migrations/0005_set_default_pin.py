from django.db import migrations


def set_pin(apps, schema_editor):
    SiteSetting = apps.get_model('users', 'SiteSetting')
    obj, _ = SiteSetting.objects.get_or_create(pk=1)
    if obj.site_pin != '2026':
        obj.site_pin = '2026'
        obj.save()


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0004_add_telegram_chat'),
    ]

    operations = [
        migrations.RunPython(set_pin, migrations.RunPython.noop),
    ]
