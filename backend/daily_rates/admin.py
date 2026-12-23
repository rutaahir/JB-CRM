from django.contrib import admin
from .models import DailyRateSheet, DailyRateItem


class DailyRateItemInline(admin.TabularInline):
    model = DailyRateItem
    extra = 1


@admin.register(DailyRateSheet)
class DailyRateSheetAdmin(admin.ModelAdmin):
    list_display = ('mill_name', 'quality_label', 'rate_date', 'payment_vatav_note', 'created_at')
    list_filter = ('rate_date',)
    search_fields = ('mill_name', 'quality_label')
    inlines = [DailyRateItemInline]
