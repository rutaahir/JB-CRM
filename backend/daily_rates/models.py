from django.db import models
from django.utils import timezone


class DailyRateSheet(models.Model):
    """
    Daily Mill Rate Card (e.g. RADHESHYAM IND (BABRA) - PREMIUM QUALITY - 22/12/2026)
    with multiple bag/packing variants, broker contact footer, and payment/vatav terms.
    """
    company_contact = models.ForeignKey(
        'contacts.Contact',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='daily_rate_sheets',
        verbose_name="Mill / Company (Contact)",
    )
    mill_name = models.CharField(max_length=255, verbose_name="Mill / Brand Header")
    quality_label = models.CharField(max_length=150, default="PREMIUM QUALITY", verbose_name="Quality / Grade")
    rate_date = models.DateField(default=timezone.localdate, db_index=True, verbose_name="Rate Date")

    payment_vatav_note = models.CharField(
        max_length=255,
        blank=True,
        default="SECOND DAY PAYMENT VATAV 1 % PER AMOUNT",
        verbose_name="Payment & Vatav Note",
    )
    broker_title = models.CharField(
        max_length=255,
        blank=True,
        default="JALARAM BROKERS ( AHMEDABAD )",
        verbose_name="Broker Footer Title",
    )
    broker_mobiles = models.CharField(
        max_length=255,
        blank=True,
        default="9824015920 , 9824012715 , 9824012705",
        verbose_name="Broker Mobile Numbers",
    )
    broker_office_phone = models.CharField(
        max_length=255,
        blank=True,
        default="OFF - (079 ) 29605051 - 29605052",
        verbose_name="Broker Office Phone",
    )
    notes = models.TextField(blank=True, default="", verbose_name="Internal Remarks")
    is_active = models.BooleanField(default=True, verbose_name="Active")
    created_by = models.CharField(max_length=150, blank=True, default="", verbose_name="Created By")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-rate_date', '-id']
        verbose_name = "Daily Rate Sheet"
        verbose_name_plural = "Daily Rate Sheets"

    def __str__(self):
        return f"{self.mill_name} - {self.quality_label} ({self.rate_date})"


class DailyRateItem(models.Model):
    """
    Individual packing / bag variant row inside a DailyRateSheet (e.g. 50 KG JOD BAG -> ₹2130).
    """
    sheet = models.ForeignKey(
        DailyRateSheet,
        on_delete=models.CASCADE,
        related_name='items',
        verbose_name="Rate Sheet",
    )
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='daily_rate_items',
        verbose_name="Linked Product (Optional)",
    )
    packing_label = models.CharField(max_length=150, verbose_name="Packing / Bag Variant")
    rate = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="Rate (₹)")
    sort_order = models.IntegerField(default=0, verbose_name="Sort Order")

    class Meta:
        ordering = ['sort_order', 'id']
        verbose_name = "Daily Rate Item"
        verbose_name_plural = "Daily Rate Items"

    def __str__(self):
        return f"{self.packing_label}: ₹{self.rate}"
