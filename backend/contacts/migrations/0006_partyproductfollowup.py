# Generated manually for product-wise party follow-up tracking

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('contacts', '0005_contact_followup_fields'),
        ('products', '0009_product_notes'),
    ]

    operations = [
        migrations.AddField(
            model_name='contactfollowuplog',
            name='product',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='followup_logs',
                to='products.product',
                verbose_name='Product',
            ),
        ),
        migrations.CreateModel(
            name='PartyProductFollowUp',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('status', models.CharField(choices=[('PENDING', 'Pending / બાકી'), ('FOLLOWED_UP', 'Followed Up / ફોલો-અપ થયું'), ('NOT_INTERESTED', 'Not Interested / રસ નથી')], default='FOLLOWED_UP', max_length=25, verbose_name='Follow-up Status')),
                ('last_followup_at', models.DateTimeField(blank=True, null=True, verbose_name='Last Follow-up At')),
                ('next_followup_date', models.DateField(blank=True, db_index=True, null=True, verbose_name='Next Follow-up Date')),
                ('last_outcome', models.CharField(blank=True, default='', max_length=80, verbose_name='Last Outcome')),
                ('rate_quoted', models.CharField(blank=True, default='', max_length=100, verbose_name='Rate Quoted')),
                ('notes', models.TextField(blank=True, default='', verbose_name='Discussion Notes')),
                ('followup_count', models.IntegerField(default=0, verbose_name='Follow-up Count')),
                ('staff_name', models.CharField(blank=True, default='', max_length=150, verbose_name='Staff Name')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('contact', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='product_followups', to='contacts.contact', verbose_name='Party / Contact')),
                ('product', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='party_followups', to='products.product', verbose_name='Product')),
            ],
            options={
                'verbose_name': 'Party Product Follow-up',
                'verbose_name_plural': 'Party Product Follow-ups',
                'ordering': ['-updated_at'],
                'unique_together': {('contact', 'product')},
            },
        ),
    ]
