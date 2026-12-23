from rest_framework import serializers
from django.db import transaction
from .models import DailyRateSheet, DailyRateItem


class DailyRateItemSerializer(serializers.ModelSerializer):
    product_name = serializers.ReadOnlyField(source='product.name')

    class Meta:
        model = DailyRateItem
        fields = ['id', 'product', 'product_name', 'packing_label', 'rate', 'sort_order']


class DailyRateSheetSerializer(serializers.ModelSerializer):
    items = DailyRateItemSerializer(many=True)
    company_contact_name = serializers.ReadOnlyField(source='company_contact.name')

    class Meta:
        model = DailyRateSheet
        fields = [
            'id',
            'company_contact',
            'company_contact_name',
            'mill_name',
            'quality_label',
            'rate_date',
            'payment_vatav_note',
            'broker_title',
            'broker_mobiles',
            'broker_office_phone',
            'notes',
            'is_active',
            'created_by',
            'items',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def validate_mill_name(self, value):
        val = (value or '').strip()
        if not val:
            raise serializers.ValidationError("Mill / Brand name is required.")
        return val

    def validate_items(self, value):
        if not value or len(value) == 0:
            raise serializers.ValidationError("At least one bag/packing rate row is required.")
        return value

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        with transaction.atomic():
            sheet = DailyRateSheet.objects.create(**validated_data)
            for idx, item in enumerate(items_data):
                DailyRateItem.objects.create(
                    sheet=sheet,
                    product=item.get('product'),
                    packing_label=(item.get('packing_label') or '').strip(),
                    rate=item.get('rate'),
                    sort_order=item.get('sort_order', idx),
                )
        return sheet

    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)
        with transaction.atomic():
            for attr, val in validated_data.items():
                setattr(instance, attr, val)
            instance.save()

            if items_data is not None:
                instance.items.all().delete()
                for idx, item in enumerate(items_data):
                    DailyRateItem.objects.create(
                        sheet=instance,
                        product=item.get('product'),
                        packing_label=(item.get('packing_label') or '').strip(),
                        rate=item.get('rate'),
                        sort_order=item.get('sort_order', idx),
                    )
        return instance
