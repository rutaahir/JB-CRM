from django.db import models
from decimal import Decimal

class Category(models.Model):
    name = models.CharField(max_length=150, unique=True, verbose_name="Category Name")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        verbose_name = "Category"
        verbose_name_plural = "Categories"

    def __str__(self):
        return self.name

class Product(models.Model):
    PACKING_UNIT_CHOICES = [
        ('KG', 'Kilogram (કિલો)'),
        ('BAG', 'Bag (બોરી)'),
        ('QUINTAL', 'Quintal (ક્વિન્ટલ)'),
        ('TON', 'Tone (ટન)'),
        ('MAN', 'Man (મણ / 20kg)'),
    ]

    COMMISSION_UNIT_CHOICES = PACKING_UNIT_CHOICES + [
        ('AMOUNT', 'Per Amount (રકમ દીઠ / %)'),
    ]

    VATAV_TYPE_CHOICES = [
        ('PERCENT', '% Percentage'),
        ('PER_BAG', '₹ / Bag (બોરી દીઠ)'),
    ]

    DEFAULT_UNITS = ['BAG', 'MAN', 'TON', 'QUINTAL', 'KG']

    category = models.ForeignKey(Category, on_delete=models.SET_NULL, null=True, blank=True, related_name='products', verbose_name="Category")
    name = models.CharField(max_length=255, verbose_name="Product Name")
    
    # Pricing fields: Ex-Factory and F.O.R. (delivered)
    RATE_TYPE_CHOICES = [
        ('EX_FACTORY', 'Ex-Factory / મીલ રેટ'),
        ('FOR', 'F.O.R. / પહોંચ રેટ'),
    ]
    rate_type = models.CharField(max_length=20, choices=RATE_TYPE_CHOICES, default='EX_FACTORY', verbose_name="Rate Type")
    xfactory_rate = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0.00'), verbose_name="Ex-Factory Rate / મીલ રેટ (₹)")
    for_rate = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0.00'), verbose_name="F.O.R. Rate / પહોંચ રેટ (₹)")
    price_unit = models.CharField(max_length=20, default='BAG', verbose_name="Price Unit (BAG, મણ, etc.)")
    vatav_type = models.CharField(max_length=20, choices=VATAV_TYPE_CHOICES, default='PERCENT', verbose_name="Vatav Type (% or ₹/Bag)")
    vatav_percent = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal('0.00'), verbose_name="Vatav Value (% or ₹/Bag)")

    # Packaging and Quantity configurations
    packing_size = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal('50.00'), verbose_name="Packing Size (e.g. 20, 50)")
    packing_unit = models.CharField(max_length=20, choices=PACKING_UNIT_CHOICES, default='KG', verbose_name="Packing Unit")
    packaging_type = models.CharField(max_length=100, default='50 KG Bag', blank=True, verbose_name="Packaging Display")
    
    # Available Trading Units (e.g. Bag, Man, Tone, Quintal, Kg)
    available_units = models.JSONField(default=list, blank=True, verbose_name="Available Quantity Units")

    # Middleman Brokerage / Commission Rates (Seller & Buyer)
    seller_commission_rate = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0.00'), verbose_name="Seller Commission Rate (₹)")
    buyer_commission_rate = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0.00'), verbose_name="Buyer Commission Rate (₹)")
    commission_unit = models.CharField(max_length=20, default='BAG', choices=COMMISSION_UNIT_CHOICES, verbose_name="Commission Unit (BAG, MAN, AMOUNT, etc.)")

    notes = models.TextField(blank=True, default='', verbose_name="Product Notes / નોંધ")

    is_active = models.BooleanField(default=True, verbose_name="Status Active")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        verbose_name = "Product"
        verbose_name_plural = "Products"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.available_units:
            self.available_units = ['BAG', 'MAN', 'TON', 'QUINTAL']
        if not self.packaging_type or self.packaging_type.strip() == '':
            size_str = f"{int(self.packing_size)}" if self.packing_size == int(self.packing_size) else f"{self.packing_size}"
            self.packaging_type = f"{size_str} {self.packing_unit} Bag"
        super().save(*args, **kwargs)
