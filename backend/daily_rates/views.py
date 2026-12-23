from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from django.utils import timezone
from accounts.permissions import IsAdminOrReadOnlyStaff
from .models import DailyRateSheet, DailyRateItem
from .serializers import DailyRateSheetSerializer


class DailyRateSheetViewSet(viewsets.ModelViewSet):
    """
    CRUD API for Daily Mill Rate Sheets.
    Admin has full create/update/delete access; Staff can view and share daily rates.
    """
    queryset = (
        DailyRateSheet.objects.filter(is_active=True)
        .select_related('company_contact')
        .prefetch_related('items', 'items__product')
        .order_by('-rate_date', '-id')
    )
    serializer_class = DailyRateSheetSerializer
    permission_classes = [IsAdminOrReadOnlyStaff]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['rate_date', 'company_contact']
    search_fields = ['mill_name', 'quality_label', 'payment_vatav_note', 'items__packing_label']
    ordering_fields = ['rate_date', 'mill_name', 'created_at']
    pagination_class = None

    def perform_create(self, serializer):
        creator = (
            getattr(self.request.user, 'name', '')
            or getattr(self.request.user, 'email', '')
            or 'Admin'
        )
        serializer.save(created_by=creator)

    @action(detail=True, methods=['post'], url_path='clone-to-today')
    def clone_to_today(self, request, pk=None):
        """
        Clone an existing rate sheet to today's date (or target_date) so Admin
        only needs to update changed ₹ numbers.
        """
        source = self.get_object()
        target_date = request.data.get('rate_date') or timezone.localdate()
        creator = (
            getattr(request.user, 'name', '')
            or getattr(request.user, 'email', '')
            or 'Admin'
        )

        cloned = DailyRateSheet.objects.create(
            company_contact=source.company_contact,
            mill_name=source.mill_name,
            quality_label=source.quality_label,
            rate_date=target_date,
            payment_vatav_note=source.payment_vatav_note,
            broker_title=source.broker_title,
            broker_mobiles=source.broker_mobiles,
            broker_office_phone=source.broker_office_phone,
            notes=source.notes,
            created_by=creator,
        )
        for idx, item in enumerate(source.items.all()):
            DailyRateItem.objects.create(
                sheet=cloned,
                product=item.product,
                packing_label=item.packing_label,
                rate=item.rate,
                sort_order=idx,
            )

        return Response(self.get_serializer(cloned).data, status=status.HTTP_201_CREATED)
