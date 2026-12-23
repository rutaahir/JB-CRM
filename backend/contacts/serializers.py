from rest_framework import serializers
from .models import Contact, ContactFollowUpLog


class ContactFollowUpLogSerializer(serializers.ModelSerializer):
    product_name = serializers.ReadOnlyField(source='product.name')

    class Meta:
        model = ContactFollowUpLog
        fields = [
            'id',
            'contact',
            'product',
            'product_name',
            'followup_date',
            'outcome',
            'product_discussed',
            'rate_discussed',
            'notes',
            'next_followup_date',
            'staff_name',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class ContactDropdownSerializer(serializers.ModelSerializer):
    is_placeholder_mobile = serializers.BooleanField(read_only=True)

    class Meta:
        model = Contact
        fields = [
            'id',
            'code',
            'name',
            'party_type',
            'contact_person_1',
            'mobile_1',
            'mobile_2',
            'phone_office_1',
            'city',
            'area',
            'address',
            'gst_no',
            'is_active',
            'is_placeholder_mobile',
        ]

class ContactSerializer(serializers.ModelSerializer):
    code = serializers.CharField(required=False, allow_blank=True)
    has_deals = serializers.SerializerMethodField()
    duplicate_warning = serializers.SerializerMethodField()

    def to_representation(self, instance):
        if hasattr(instance, 'date') and instance.date and hasattr(instance.date, 'date'):
            instance.date = instance.date.date()
        return super().to_representation(instance)

    is_placeholder_mobile = serializers.BooleanField(read_only=True)

    class Meta:
        model = Contact
        fields = [
            'id',
            'code',
            'date',
            'name',
            'party_type',
            'contact_person_1',
            'contact_person_2',
            'mobile_1',
            'mobile_2',
            'phone_office_1',
            'phone_office_2',
            'address',
            'area',
            'city',
            'pin_code',
            'gst_no',
            'pan_no',
            'aadhar_no',
            'email',
            'reference_by',
            'account_group',
            'ac_type',
            'tin_no',
            'cst_no',
            'bank_name',
            'account_no',
            'ifsc_code',
            'branch',
            'website',
            'layout',
            'cheque_layout',
            'is_active',
            'is_test',
            'is_placeholder_mobile',
            'last_followup_at',
            'next_followup_date',
            'last_followup_outcome',
            'last_followup_note',
            'followup_count',
            'has_deals',
            'duplicate_warning',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'created_at',
            'updated_at',
            'is_placeholder_mobile',
            'last_followup_at',
            'followup_count',
        ]

    def get_has_deals(self, obj):
        return obj.has_deals()

    def get_duplicate_warning(self, obj):
        # Check if another active contact shares mobile_1
        if not obj.mobile_1:
            return None
        dup = Contact.objects.filter(is_active=True, mobile_1=obj.mobile_1).exclude(id=obj.id).first()
        if dup:
            return {
                "message": f"Mobile {obj.mobile_1} is already registered to '{dup.name}' (Code: {dup.code}).",
                "existing_id": dup.id,
                "existing_name": dup.name,
                "existing_code": dup.code,
            }
        return None

    def validate_code(self, value):
        if not value or not str(value).strip():
            return Contact.get_next_code()
        value = str(value).strip()
        instance = getattr(self, 'instance', None)
        qs = Contact.objects.filter(code=value)
        if instance:
            qs = qs.exclude(id=instance.id)
        if qs.exists():
            raise serializers.ValidationError(f"Party Code '{value}' is already in use.")
        return value

    def create(self, validated_data):
        if not validated_data.get('code'):
            validated_data['code'] = Contact.get_next_code()
        return super().create(validated_data)

    def validate_name(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError("Party / Company Name is required.")
        return value.strip()

    def validate_mobile_1(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError("Mobile No 1 is required.")
        return value.strip()
