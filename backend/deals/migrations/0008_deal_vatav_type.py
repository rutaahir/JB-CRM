# Generated manually for Deal.vatav_type and expanded vatav_percent precision

from decimal import Decimal
from django.db import migrations, models


def backfill_deal_vatav_type(apps, schema_editor):
    Deal = apps.get_model('deals', 'Deal')
    MillOrder = apps.get_model('deals', 'MillOrder')
    per_bag_deals = Deal.objects.filter(product__vatav_type='PER_BAG').select_related('product')
    for deal in per_bag_deals:
        deal.vatav_type = 'PER_BAG'
        deal.save(update_fields=['vatav_type'])
        vatav_val = deal.vatav_percent if deal.vatav_percent is not None else Decimal('0.00')
        vatav_str = f"{int(vatav_val)}" if vatav_val == int(vatav_val) else f"{vatav_val}"
        mo = MillOrder.objects.filter(deal=deal).first()
        if mo:
            old_line = f"Vatav: {vatav_str}%"
            new_line = f"Vatav: Rs {vatav_str} / Bag"
            updated_fields = []
            if old_line in (mo.whatsapp_message_mill or ''):
                mo.whatsapp_message_mill = mo.whatsapp_message_mill.replace(old_line, new_line)
                updated_fields.append('whatsapp_message_mill')
            if old_line in (mo.whatsapp_message_buyer or ''):
                mo.whatsapp_message_buyer = mo.whatsapp_message_buyer.replace(old_line, new_line)
                updated_fields.append('whatsapp_message_buyer')
            if updated_fields:
                mo.save(update_fields=updated_fields)


class Migration(migrations.Migration):

    dependencies = [
        ('deals', '0007_deal_vatav_percent'),
        ('products', '0008_product_vatav_type_alter_product_commission_unit_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='deal',
            name='vatav_type',
            field=models.CharField(
                choices=[('PERCENT', '% Percentage'), ('PER_BAG', '₹ / Bag (બોરી દીઠ)')],
                default='PERCENT',
                max_length=20,
                verbose_name='Vatav Type (% or ₹/Bag)',
            ),
        ),
        migrations.AlterField(
            model_name='deal',
            name='vatav_percent',
            field=models.DecimalField(
                decimal_places=2,
                default=Decimal('0.00'),
                max_digits=8,
                verbose_name='Vatav Value (% or ₹/Bag)',
            ),
        ),
        migrations.RunPython(backfill_deal_vatav_type, migrations.RunPython.noop),
    ]
