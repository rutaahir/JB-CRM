from django.db import models
from django.utils import timezone

class Contact(models.Model):
    class PartyType(models.TextChoices):
        BUYER = 'BUYER', 'Buyer'
        COMPANY_MILL = 'COMPANY_MILL', 'Company-Mill'

    code = models.CharField(max_length=50, unique=True, db_index=True, verbose_name="Party Code / ID")
    date = models.DateField(default=timezone.localdate, verbose_name="Date")
    name = models.CharField(max_length=255, verbose_name="Name")
    party_type = models.CharField(
        max_length=20,
        choices=PartyType.choices,
        default=PartyType.BUYER,
        verbose_name="Party Type"
    )
    contact_person_1 = models.CharField(max_length=150, blank=True, default="", verbose_name="Contact Person 1")
    contact_person_2 = models.CharField(max_length=150, blank=True, default="", verbose_name="Contact Person 2")
    mobile_1 = models.CharField(max_length=30, verbose_name="Mobile No 1")
    mobile_2 = models.CharField(max_length=30, blank=True, default="", verbose_name="Mobile No 2")
    phone_office_1 = models.CharField(max_length=30, blank=True, default="", verbose_name="Phone Office 1")
    phone_office_2 = models.CharField(max_length=30, blank=True, default="", verbose_name="Phone Office 2")
    address = models.TextField(blank=True, default="", verbose_name="Address")
    area = models.CharField(max_length=150, blank=True, default="", verbose_name="Area")
    city = models.CharField(max_length=150, blank=True, default="", verbose_name="City")
    pin_code = models.CharField(max_length=20, blank=True, default="", verbose_name="PIN Code")
    gst_no = models.CharField(max_length=30, blank=True, default="", verbose_name="GST No")
    pan_no = models.CharField(max_length=20, blank=True, default="", verbose_name="PAN No")
    aadhar_no = models.CharField(max_length=30, blank=True, default="", verbose_name="Aadhar No")
    email = models.EmailField(blank=True, default="", verbose_name="Email")
    reference_by = models.CharField(max_length=150, blank=True, default="", verbose_name="Reference By")
    # Fields matching Pioneer Systems Desktop Contact Master screenshot
    account_group = models.CharField(max_length=150, blank=True, default="BALANCE SHEET", verbose_name="Account Group(F1)")
    ac_type = models.CharField(max_length=100, blank=True, default="Other", verbose_name="A/c Type")
    tin_no = models.CharField(max_length=50, blank=True, default="", verbose_name="TIN No.")
    cst_no = models.CharField(max_length=50, blank=True, default="", verbose_name="CST No.")
    bank_name = models.CharField(max_length=150, blank=True, default="", verbose_name="Bank")
    account_no = models.CharField(max_length=50, blank=True, default="", verbose_name="Account No")
    ifsc_code = models.CharField(max_length=50, blank=True, default="", verbose_name="IFSCCode")
    branch = models.CharField(max_length=150, blank=True, default="", verbose_name="Branch")
    website = models.CharField(max_length=255, blank=True, default="", verbose_name="WebSite")
    layout = models.CharField(max_length=100, blank=True, default="Pioneer", verbose_name="Layout")
    cheque_layout = models.CharField(max_length=100, blank=True, default="", verbose_name="Cheque Layout(F1)")

    is_active = models.BooleanField(default=True, verbose_name="Active")
    is_test = models.BooleanField(default=False, db_index=True, verbose_name="Is Test Record")

    # Party Follow-up tracking summary fields
    last_followup_at = models.DateTimeField(null=True, blank=True, verbose_name="Last Follow-up At")
    next_followup_date = models.DateField(null=True, blank=True, db_index=True, verbose_name="Next Follow-up Date")
    last_followup_outcome = models.CharField(max_length=80, blank=True, default="", verbose_name="Last Follow-up Outcome")
    last_followup_note = models.TextField(blank=True, default="", verbose_name="Last Follow-up Note")
    followup_count = models.IntegerField(default=0, verbose_name="Total Follow-ups")

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['code']
        verbose_name = "Contact Master"
        verbose_name_plural = "Contact Masters"

    def __str__(self):
        return f"{self.code} - {self.name} ({self.get_party_type_display()})"

    @classmethod
    def get_next_code(cls, party_type=None):
        """
        Auto-generates sequential numeric Code across all contacts (e.g. 7001, 7002...).
        All contacts share one unified continuous code scheme regardless of party type.
        """
        existing_codes = cls.objects.values_list('code', flat=True)
        numeric_codes = []
        for c in existing_codes:
            clean = ''.join(filter(str.isdigit, str(c)))
            if clean:
                try:
                    numeric_codes.append(int(clean))
                except ValueError:
                    pass
        if numeric_codes:
            next_num = max(numeric_codes) + 1
        else:
            next_num = 7001
        return str(next_num)

    PLACEHOLDER_MOBILES = {'9898000000', '1414141414', '9999999999', '0000000000', '1212121212'}

    @property
    def is_placeholder_mobile(self):
        m = (self.mobile_1 or '').strip()
        digits = ''.join(filter(str.isdigit, m))
        if digits.startswith('91') and len(digits) == 12:
            digits = digits[2:]
        if not digits or len(digits) < 10 or digits in self.PLACEHOLDER_MOBILES or digits.startswith('9876'):
            return True
        return False

    def has_deals(self):
        """
        Check if contact has deals as buyer or company/mill directly.
        """
        from deals.models import Deal
        from django.db.models import Q
        return Deal.objects.filter(
            Q(buyer_contact=self) | Q(company_contact=self)
        ).exists()

    def save(self, *args, **kwargs):
        if not self.code or not str(self.code).strip():
            self.code = self.get_next_code()
        super().save(*args, **kwargs)


class ContactFollowUpLog(models.Model):
    """
    Follow-up / Call log history for any party (Buyer or Company/Mill) in Contact Master.
    """
    OUTCOME_CHOICES = [
        ('Rate Given', 'Rate Given / ભાવ આપ્યો'),
        ('Order Discussed', 'Order Discussed / ઓર્ડરની વાત'),
        ('Deal Closed', 'Deal Closed / સોદો થયો'),
        ('Call Back Later', 'Call Back Later / ફરી ફોન કરવો'),
        ('Payment Follow-up', 'Payment Follow-up / ઉઘરાણી'),
        ('Not Reachable', 'Not Reachable / ફોન ઉપાડ્યો નહીં'),
        ('General Follow-up', 'General Follow-up / સામાન્ય વાત'),
    ]

    contact = models.ForeignKey(
        Contact,
        on_delete=models.CASCADE,
        related_name='followup_logs',
        verbose_name="Party / Contact",
    )
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='followup_logs',
        verbose_name="Product",
    )
    followup_date = models.DateTimeField(default=timezone.now, verbose_name="Follow-up Date & Time")
    outcome = models.CharField(max_length=80, choices=OUTCOME_CHOICES, default='General Follow-up', verbose_name="Outcome")
    product_discussed = models.CharField(max_length=150, blank=True, default="", verbose_name="Product Discussed")
    rate_discussed = models.CharField(max_length=100, blank=True, default="", verbose_name="Rate Discussed")
    notes = models.TextField(blank=True, default="", verbose_name="Discussion Notes")
    next_followup_date = models.DateField(null=True, blank=True, verbose_name="Next Follow-up Date")
    staff_name = models.CharField(max_length=150, blank=True, default="", verbose_name="Staff Name")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-followup_date', '-id']
        verbose_name = "Party Follow-up Log"
        verbose_name_plural = "Party Follow-up Logs"

    def __str__(self):
        return f"{self.contact.name} ({self.outcome}) on {self.followup_date:%d-%m-%Y}"


class PartyProductFollowUp(models.Model):
    """
    Current follow-up status per Party (Contact) & Product.
    Enables tracking e.g. 4/7 products followed up and 3 pending per company,
    and viewing follow-ups & targets both company-wise and product-wise.
    """
    STATUS_CHOICES = [
        ('PENDING', 'Pending / બાકી'),
        ('FOLLOWED_UP', 'Followed Up / ફોલો-અપ થયું'),
        ('NOT_INTERESTED', 'Not Interested / રસ નથી'),
    ]

    contact = models.ForeignKey(
        Contact,
        on_delete=models.CASCADE,
        related_name='product_followups',
        verbose_name="Party / Contact",
    )
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.CASCADE,
        related_name='party_followups',
        verbose_name="Product",
    )
    status = models.CharField(
        max_length=25,
        choices=STATUS_CHOICES,
        default='FOLLOWED_UP',
        verbose_name="Follow-up Status",
    )
    last_followup_at = models.DateTimeField(null=True, blank=True, verbose_name="Last Follow-up At")
    next_followup_date = models.DateField(null=True, blank=True, db_index=True, verbose_name="Next Follow-up Date")
    last_outcome = models.CharField(max_length=80, blank=True, default="", verbose_name="Last Outcome")
    rate_quoted = models.CharField(max_length=100, blank=True, default="", verbose_name="Rate Quoted")
    notes = models.TextField(blank=True, default="", verbose_name="Discussion Notes")
    followup_count = models.IntegerField(default=0, verbose_name="Follow-up Count")
    staff_name = models.CharField(max_length=150, blank=True, default="", verbose_name="Staff Name")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('contact', 'product')
        ordering = ['-updated_at']
        verbose_name = "Party Product Follow-up"
        verbose_name_plural = "Party Product Follow-ups"

    def __str__(self):
        return f"{self.contact.name} - {self.product.name} ({self.status})"
