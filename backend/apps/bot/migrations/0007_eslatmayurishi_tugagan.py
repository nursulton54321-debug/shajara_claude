from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('bot', '0006_eslatmayurishi_push')]

    operations = [
        # Eski yozuvlar tugagan hisoblanadi, aks holda bugungi eslatma
        # deploydan keyin ikkinchi marta yuborilardi
        migrations.AddField(
            model_name='eslatmayurishi',
            name='tugagan',
            field=models.BooleanField(default=True, verbose_name='Oxirigacha bajarilgan'),
        ),
        migrations.AlterField(
            model_name='eslatmayurishi',
            name='tugagan',
            field=models.BooleanField(default=False, verbose_name='Oxirigacha bajarilgan'),
        ),
    ]
