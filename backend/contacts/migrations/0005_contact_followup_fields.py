# Generated manually for Contact Follow-up fields and ContactFollowUpLog

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('contacts', '0004_contact_ac_type_contact_account_group_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='contact',
            name='followup_count',
            field=models.IntegerField(default=0, verbose_name='Total Follow-ups'),
        ),
        migrations.AddField(
            model_name='contact',
            name='last_followup_at',
            field=models.DateTimeField(blank=True, null=True, verbose_name='Last Follow-up At'),
        ),
        migrations.AddField(
            model_name='contact',
            name='last_followup_note',
            field=models.TextField(blank=True, default='', verbose_name='Last Follow-up Note'),
        ),
        migrations.AddField(
            model_name='contact',
            name='last_followup_outcome',
            field=models.CharField(blank=True, default='', max_length=80, verbose_name='Last Follow-up Outcome'),
        ),
        migrations.AddField(
            model_name='contact',
            name='next_followup_date',
            field=models.DateField(blank=True, db_index=True, null=True, verbose_name='Next Follow-up Date'),
        ),
        migrations.CreateModel(
            name='ContactFollowUpLog',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('followup_date', models.DateTimeField(default=django.utils.timezone.now, verbose_name='Follow-up Date & Time')),
                ('outcome', models.CharField(choices=[('Rate Given', 'Rate Given / ભાવ આપ્યો'), ('Order Discussed', 'Order Discussed / ઓર્ડરની વાત'), ('Deal Closed', 'Deal Closed / સોદો થયો'), ('Call Back Later', 'Call Back Later / ફરી ફોન કરવો'), ('Payment Follow-up', 'Payment Follow-up / ઉઘરાણી'), ('Not Reachable', 'Not Reachable / ફોન ઉપાડ્યો નહીં'), ('General Follow-up', 'General Follow-up / સામાન્ય વાત')], default='General Follow-up', max_length=80, verbose_name='Outcome')),
                ('product_discussed', models.CharField(blank=True, default='', max_length=150, verbose_name='Product Discussed')),
                ('rate_discussed', models.CharField(blank=True, default='', max_length=100, verbose_name='Rate Discussed')),
                ('notes', models.TextField(blank=True, default='', verbose_name='Discussion Notes')),
                ('next_followup_date', models.DateField(blank=True, null=True, verbose_name='Next Follow-up Date')),
                ('staff_name', models.CharField(blank=True, default='', max_length=150, verbose_name='Staff Name')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('contact', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='followup_logs', to='contacts.contact', verbose_name='Party / Contact')),
            ],
            options={
                'verbose_name': 'Party Follow-up Log',
                'verbose_name_plural': 'Party Follow-up Logs',
                'ordering': ['-followup_date', '-id'],
            },
        ),
    ]
