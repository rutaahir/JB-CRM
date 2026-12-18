from datetime import datetime
from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError
from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.db.models import Case, When, Value, IntegerField, Q
from django.utils import timezone

from rest_framework.pagination import PageNumberPagination
from .models import Contact, ContactFollowUpLog
from .serializers import ContactSerializer, ContactDropdownSerializer, ContactFollowUpLogSerializer
from buyers.models import Buyer
from sellers.models import Seller

class StandardPagination(PageNumberPagination):
    page_size = 100
    page_size_query_param = 'page_size'
    max_page_size = 5000

class ContactViewSet(viewsets.ModelViewSet):
    queryset = Contact.objects.filter(is_active=True).order_by('code')
    serializer_class = ContactSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['party_type', 'city']
    search_fields = ['code', 'name', 'mobile_1', 'mobile_2', 'city', 'area', 'contact_person_1']
    ordering_fields = ['code', 'name', 'date', 'city', 'next_followup_date', 'last_followup_at', 'created_at']
    ordering = ['code']

    def perform_create(self, serializer):
        serializer.save()

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        if instance.has_deals():
            raise ValidationError(
                "Cannot delete contact: Active Sauda Deals exist for this party in the Sauda Register."
            )
        # Real soft delete
        instance.is_active = False
        instance.save(update_fields=['is_active'])

    @action(detail=False, methods=['get'], url_path='next-code')
    def next_code(self, request):
        party_type = request.query_params.get('party_type', 'BUYER')
        code = Contact.get_next_code(party_type=party_type)
        return Response({'next_code': code})

    @action(detail=False, methods=['get'], url_path='check-mobile')
    def check_mobile(self, request):
        mobile = request.query_params.get('mobile', '').strip()
        exclude_id = request.query_params.get('exclude_id')
        if not mobile:
            return Response({'is_duplicate': False})

        qs = Contact.objects.filter(is_active=True, mobile_1=mobile)
        if exclude_id and exclude_id.isdigit():
            qs = qs.exclude(id=int(exclude_id))

        existing = qs.first()
        if existing:
            return Response({
                'is_duplicate': True,
                'message': f"Mobile {mobile} is already registered to '{existing.name}' (Code: {existing.code}).",
                'existing_id': existing.id,
                'existing_name': existing.name,
                'existing_code': existing.code,
            })
        return Response({'is_duplicate': False})

    @action(detail=False, methods=['get'], url_path='nav-records')
    def nav_records(self, request):
        current_code = request.query_params.get('code', '').strip()
        active_contacts = list(Contact.objects.filter(is_active=True).order_by('code').values('id', 'code'))
        if not active_contacts:
            return Response({'first_id': None, 'prev_id': None, 'next_id': None, 'last_id': None})

        first_id = active_contacts[0]['id']
        last_id = active_contacts[-1]['id']

        current_idx = -1
        for idx, item in enumerate(active_contacts):
            if str(item['code']) == current_code:
                current_idx = idx
                break

        prev_id = None
        next_id = None
        if current_idx != -1:
            if current_idx > 0:
                prev_id = active_contacts[current_idx - 1]['id']
            if current_idx < len(active_contacts) - 1:
                next_id = active_contacts[current_idx + 1]['id']
        else:
            prev_id = first_id
            next_id = last_id

        return Response({
            'first_id': first_id,
            'prev_id': prev_id,
            'next_id': next_id,
            'last_id': last_id,
        })

    @action(detail=False, methods=['get'], url_path='dropdown')
    def dropdown(self, request):
        """
        Unpaginated lightweight list of all active contacts for searchable dropdowns
        (Sauda Entry, Sauda Register Filters, Target Tracking, etc.).
        """
        qs = Contact.objects.filter(is_active=True).order_by('name', 'code')
        party_type = request.query_params.get('party_type')
        if party_type and party_type != 'ALL':
            qs = qs.filter(party_type=party_type)

        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(code__icontains=search)
                | Q(city__icontains=search)
                | Q(area__icontains=search)
                | Q(mobile_1__icontains=search)
                | Q(mobile_2__icontains=search)
                | Q(contact_person_1__icontains=search)
            )

        serializer = ContactDropdownSerializer(qs, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'], url_path='followup-stats')
    def followup_stats(self, request):
        today = timezone.localdate()
        base_qs = Contact.objects.filter(is_active=True)

        total_parties = base_qs.count()
        buyers_count = base_qs.filter(party_type=Contact.PartyType.BUYER).count()
        mills_count = base_qs.filter(party_type=Contact.PartyType.COMPANY_MILL).count()
        today_due = base_qs.filter(next_followup_date=today).count()
        overdue = base_qs.filter(next_followup_date__lt=today).count()
        upcoming = base_qs.filter(next_followup_date__gt=today).count()
        followed_today = base_qs.filter(last_followup_at__date=today).count()
        never_followed = base_qs.filter(followup_count=0, next_followup_date__isnull=True).count()

        cities = sorted({
            c.strip()
            for c in base_qs.exclude(city='').values_list('city', flat=True)
            if c and c.strip()
        })

        return Response({
            'total_parties': total_parties,
            'buyers_count': buyers_count,
            'mills_count': mills_count,
            'today_due': today_due,
            'overdue': overdue,
            'due_total': today_due + overdue,
            'upcoming': upcoming,
            'followed_today': followed_today,
            'never_followed': never_followed,
            'cities': cities,
        })

    @action(detail=False, methods=['get'], url_path='followup-board')
    def followup_board(self, request):
        """
        Mobile-friendly All-Party Follow-up list across all active Contact Master records.
        """
        today = timezone.localdate()
        qs = Contact.objects.filter(is_active=True)

        party_type = request.query_params.get('party_type')
        if party_type and party_type != 'ALL':
            qs = qs.filter(party_type=party_type)

        city = (request.query_params.get('city') or '').strip()
        if city and city != 'ALL':
            qs = qs.filter(city__iexact=city)

        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(code__icontains=search)
                | Q(city__icontains=search)
                | Q(area__icontains=search)
                | Q(mobile_1__icontains=search)
                | Q(mobile_2__icontains=search)
                | Q(contact_person_1__icontains=search)
                | Q(last_followup_note__icontains=search)
            )

        filter_type = (request.query_params.get('filter_type') or 'ALL').upper()
        if filter_type == 'TODAY':
            qs = qs.filter(next_followup_date=today)
        elif filter_type == 'OVERDUE':
            qs = qs.filter(next_followup_date__lt=today)
        elif filter_type == 'DUE':
            qs = qs.filter(next_followup_date__lte=today)
        elif filter_type == 'UPCOMING':
            qs = qs.filter(next_followup_date__gt=today)
        elif filter_type == 'FOLLOWED_TODAY':
            qs = qs.filter(last_followup_at__date=today)
        elif filter_type == 'NEVER':
            qs = qs.filter(followup_count=0, next_followup_date__isnull=True)

        # Smart prioritization: Overdue (0) -> Due Today (1) -> Upcoming (2) -> Unscheduled (3)
        qs = qs.annotate(
            fu_priority=Case(
                When(next_followup_date__lt=today, then=Value(0)),
                When(next_followup_date=today, then=Value(1)),
                When(next_followup_date__gt=today, then=Value(2)),
                default=Value(3),
                output_field=IntegerField(),
            )
        ).order_by('fu_priority', 'next_followup_date', 'name', 'code')

        page = self.paginate_queryset(qs)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(qs, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='log-followup')
    def log_followup(self, request, pk=None):
        """
        Log a call/WhatsApp/visit follow-up for any Contact Master party and update its next follow-up date.
        """
        contact = self.get_object()
        outcome = (request.data.get('outcome') or 'General Follow-up').strip()
        product_discussed = (request.data.get('product_discussed') or '').strip()
        rate_discussed = (request.data.get('rate_discussed') or '').strip()
        notes = (request.data.get('notes') or '').strip()
        next_date_str = request.data.get('next_followup_date')
        clear_next_date = bool(request.data.get('clear_next_date'))
        staff_name = (
            request.data.get('staff_name')
            or getattr(request.user, 'name', '')
            or getattr(request.user, 'email', '')
            or 'Admin'
        )

        next_date = None
        if next_date_str:
            try:
                next_date = datetime.strptime(str(next_date_str), '%Y-%m-%d').date()
            except ValueError:
                return Response(
                    {'error': 'Invalid next_followup_date format. Use YYYY-MM-DD.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        with transaction.atomic():
            log_entry = ContactFollowUpLog.objects.create(
                contact=contact,
                outcome=outcome,
                product_discussed=product_discussed,
                rate_discussed=rate_discussed,
                notes=notes,
                next_followup_date=next_date,
                staff_name=staff_name,
            )

            contact.last_followup_at = timezone.now()
            contact.last_followup_outcome = outcome
            if notes:
                contact.last_followup_note = notes
            elif product_discussed or rate_discussed:
                summary_parts = [p for p in [product_discussed, rate_discussed] if p]
                contact.last_followup_note = ' • '.join(summary_parts)
            contact.followup_count = (contact.followup_count or 0) + 1

            if clear_next_date:
                contact.next_followup_date = None
            elif next_date is not None:
                contact.next_followup_date = next_date

            contact.save(update_fields=[
                'last_followup_at',
                'last_followup_outcome',
                'last_followup_note',
                'followup_count',
                'next_followup_date',
                'updated_at',
            ])

        return Response({
            'success': True,
            'message': f"Follow-up logged for '{contact.name}'.",
            'contact': ContactSerializer(contact).data,
            'log': ContactFollowUpLogSerializer(log_entry).data,
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='followup-history')
    def followup_history(self, request, pk=None):
        contact = self.get_object()
        logs = contact.followup_logs.all()[:50]
        return Response(ContactFollowUpLogSerializer(logs, many=True).data)
