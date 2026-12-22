from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('bot', '0005_botholat'),
    ]

    operations = [
        migrations.AddField(
            model_name='eslatmayurishi',
            name='push_yuborilgan',
            field=models.IntegerField(default=0, verbose_name='Yuborilgan push'),
        ),
    ]
