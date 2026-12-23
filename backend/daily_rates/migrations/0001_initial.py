# Generated manually for daily_rates app

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('contacts', '0006_partyproductfollowup'),
        ('products', '0009_product_notes'),
    ]

    operations = [
        migrations.CreateModel(
            name='DailyRateSheet',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('mill_name', models.CharField(max_length=255, verbose_name='Mill / Brand Header')),
                ('quality_label', models.CharField(default='PREMIUM QUALITY', max_length=150, verbose_name='Quality / Grade')),
                ('rate_date', models.DateField(db_index=True, default=django.utils.timezone.localdate, verbose_name='Rate Date')),
                ('payment_vatav_note', models.CharField(blank=True, default='SECOND DAY PAYMENT VATAV 1 % PER AMOUNT', max_length=255, verbose_name='Payment & Vatav Note')),
                ('broker_title', models.CharField(blank=True, default='JALARAM BROKERS ( AHMEDABAD )', max_length=255, verbose_name='Broker Footer Title')),
                ('broker_mobiles', models.CharField(blank=True, default='9824015920 , 9824012715 , 9824012705', max_length=255, verbose_name='Broker Mobile Numbers')),
                ('broker_office_phone', models.CharField(blank=True, default='OFF - (079 ) 29605051 - 29605052', max_length=255, verbose_name='Broker Office Phone')),
                ('notes', models.TextField(blank=True, default='', verbose_name='Internal Remarks')),
                ('is_active', models.BooleanField(default=True, verbose_name='Active')),
                ('created_by', models.CharField(blank=True, default='', max_length=150, verbose_name='Created By')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('company_contact', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='daily_rate_sheets', to='contacts.contact', verbose_name='Mill / Company (Contact)')),
            ],
            options={
                'verbose_name': 'Daily Rate Sheet',
                'verbose_name_plural': 'Daily Rate Sheets',
                'ordering': ['-rate_date', '-id'],
            },
        ),
        migrations.CreateModel(
            name='DailyRateItem',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('packing_label', models.CharField(max_length=150, verbose_name='Packing / Bag Variant')),
                ('rate', models.DecimalField(decimal_places=2, max_digits=10, verbose_name='Rate (₹)')),
                ('sort_order', models.IntegerField(default=0, verbose_name='Sort Order')),
                ('product', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='daily_rate_items', to='products.product', verbose_name='Linked Product (Optional)')),
                ('sheet', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='items', to='daily_rates.dailyratesheet', verbose_name='Rate Sheet')),
            ],
            options={
                'verbose_name': 'Daily Rate Item',
                'verbose_name_plural': 'Daily Rate Items',
                'ordering': ['sort_order', 'id'],
            },
        ),
    ]
