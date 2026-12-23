from datetime import datetime
from decimal import Decimal, InvalidOperation
from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError
from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.db.models import Case, When, Value, IntegerField, Q, Sum, Count
from django.utils import timezone

from rest_framework.pagination import PageNumberPagination
from .models import Contact, ContactFollowUpLog, PartyProductFollowUp
from .serializers import ContactSerializer, ContactDropdownSerializer, ContactFollowUpLogSerializer
from buyers.models import Buyer
from sellers.models import Seller
from products.models import Product
from deals.models import Deal, PartyProductMapping, PartyProductTarget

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

    @staticmethod
    def _attach_product_followup_summary(serialized_contacts, month_str):
        if not serialized_contacts:
            return serialized_contacts

        contact_ids = [c['id'] for c in serialized_contacts if c.get('id')]
        active_prod_ids = set(Product.objects.filter(is_active=True).values_list('id', flat=True))
        total_products = len(active_prod_ids)

        followed_map = {}
        if contact_ids and active_prod_ids:
            for cid, pid in PartyProductFollowUp.objects.filter(
                contact_id__in=contact_ids,
                product_id__in=active_prod_ids,
                status='FOLLOWED_UP',
            ).values_list('contact_id', 'product_id'):
                followed_map.setdefault(cid, set()).add(pid)

        target_map = {}
        if contact_ids and active_prod_ids:
            for cid, pid in PartyProductTarget.objects.filter(
                buyer_contact_id__in=contact_ids,
                product_id__in=active_prod_ids,
                month_str=month_str,
                target_quantity__gt=Decimal('0.00'),
            ).values_list('buyer_contact_id', 'product_id'):
                target_map.setdefault(cid, set()).add(pid)

        for item in serialized_contacts:
            cid = item.get('id')
            followed_cnt = len(followed_map.get(cid, set()))
            targets_cnt = len(target_map.get(cid, set()))
            item['product_followup_summary'] = {
                'month_str': month_str,
                'total_products': total_products,
                'followed_up_count': followed_cnt,
                'pending_followup_count': max(0, total_products - followed_cnt),
                'targets_set_count': targets_cnt,
                'targets_pending_count': max(0, total_products - targets_cnt),
            }
        return serialized_contacts

    @action(detail=False, methods=['get'], url_path='followup-board')
    def followup_board(self, request):
        """
        Mobile-friendly All-Party Follow-up list across all active Contact Master records.
        Includes per-party product follow-up & target progress counts.
        """
        today = timezone.localdate()
        month_str = (request.query_params.get('month_str') or today.strftime('%Y-%m')).strip()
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
            data = self._attach_product_followup_summary(list(serializer.data), month_str)
            return self.get_paginated_response(data)

        serializer = self.get_serializer(qs, many=True)
        data = self._attach_product_followup_summary(list(serializer.data), month_str)
        return Response(data)

    @action(detail=True, methods=['post'], url_path='log-followup')
    def log_followup(self, request, pk=None):
        """
        Log a call/WhatsApp/visit follow-up for any Contact Master party.
        Supports logging for one or multiple specific products (product_id / product_ids)
        and optionally setting monthly targets at the same time.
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

        # Product IDs (optional single or list)
        raw_product_ids = request.data.get('product_ids') or []
        single_product_id = request.data.get('product_id')
        product_ids = []
        if isinstance(raw_product_ids, list):
            for pid in raw_product_ids:
                if str(pid).isdigit():
                    product_ids.append(int(pid))
        if single_product_id and str(single_product_id).isdigit() and int(single_product_id) not in product_ids:
            product_ids.append(int(single_product_id))

        products_qs = list(Product.objects.filter(id__in=product_ids)) if product_ids else []
        if not products_qs and product_discussed:
            matched_prod = Product.objects.filter(name__iexact=product_discussed).first()
            if matched_prod:
                products_qs = [matched_prod]

        # Optional target assignment alongside follow-up
        raw_target_qty = request.data.get('target_quantity')
        target_unit = (request.data.get('target_unit') or 'BAG').strip() or 'BAG'
        month_str = (request.data.get('month_str') or timezone.localdate().strftime('%Y-%m')).strip()
        target_qty = None
        if raw_target_qty not in (None, ''):
            try:
                parsed_qty = Decimal(str(raw_target_qty))
                if parsed_qty > 0:
                    target_qty = parsed_qty
            except (InvalidOperation, ValueError):
                pass

        next_date = None
        if next_date_str:
            try:
                next_date = datetime.strptime(str(next_date_str), '%Y-%m-%d').date()
            except ValueError:
                return Response(
                    {'error': 'Invalid next_followup_date format. Use YYYY-MM-DD.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        now = timezone.now()
        created_logs = []
        with transaction.atomic():
            if products_qs:
                for prod in products_qs:
                    log_entry = ContactFollowUpLog.objects.create(
                        contact=contact,
                        product=prod,
                        outcome=outcome,
                        product_discussed=prod.name,
                        rate_discussed=rate_discussed,
                        notes=notes,
                        next_followup_date=next_date,
                        staff_name=staff_name,
                    )
                    created_logs.append(log_entry)

                    fu_obj, _ = PartyProductFollowUp.objects.get_or_create(
                        contact=contact,
                        product=prod,
                        defaults={'status': 'FOLLOWED_UP'},
                    )
                    fu_obj.status = 'FOLLOWED_UP'
                    fu_obj.last_followup_at = now
                    fu_obj.last_outcome = outcome
                    if rate_discussed:
                        fu_obj.rate_quoted = rate_discussed
                    if notes:
                        fu_obj.notes = notes
                    if clear_next_date:
                        fu_obj.next_followup_date = None
                    elif next_date is not None:
                        fu_obj.next_followup_date = next_date
                    fu_obj.followup_count = (fu_obj.followup_count or 0) + 1
                    fu_obj.staff_name = staff_name
                    fu_obj.save()

                    if target_qty is not None:
                        t_unit = target_unit or prod.price_unit or 'BAG'
                        t_obj, _ = PartyProductTarget.objects.update_or_create(
                            buyer_contact=contact,
                            product=prod,
                            month_str=month_str,
                            target_unit=t_unit,
                            defaults={'target_quantity': target_qty},
                        )
                        try:
                            year_str, month_num = month_str.split('-')
                            actual = Deal.objects.filter(
                                buyer_contact=contact,
                                product=prod,
                                quantity_unit=t_unit,
                                date__year=int(year_str),
                                date__month=int(month_num),
                            ).aggregate(Sum('quantity'))['quantity__sum'] or 0
                            t_obj.actual_quantity = Decimal(str(actual))
                            t_obj.save(update_fields=['actual_quantity', 'updated_at'])
                        except Exception:
                            pass
            else:
                log_entry = ContactFollowUpLog.objects.create(
                    contact=contact,
                    outcome=outcome,
                    product_discussed=product_discussed,
                    rate_discussed=rate_discussed,
                    notes=notes,
                    next_followup_date=next_date,
                    staff_name=staff_name,
                )
                created_logs.append(log_entry)

            contact.last_followup_at = now
            contact.last_followup_outcome = outcome
            if notes:
                contact.last_followup_note = notes
            elif products_qs or product_discussed or rate_discussed:
                prod_label = ', '.join(p.name for p in products_qs) if products_qs else product_discussed
                summary_parts = [p for p in [prod_label, rate_discussed] if p]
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
            'log': ContactFollowUpLogSerializer(created_logs[0]).data if created_logs else None,
            'logs_count': len(created_logs),
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='followup-history')
    def followup_history(self, request, pk=None):
        contact = self.get_object()
        product_id = request.query_params.get('product_id')
        logs = contact.followup_logs.select_related('product').all()
        if product_id and str(product_id).isdigit():
            logs = logs.filter(product_id=int(product_id))
        return Response(ContactFollowUpLogSerializer(logs[:50], many=True).data)

    @action(detail=True, methods=['get'], url_path='product-matrix')
    def product_matrix(self, request, pk=None):
        """
        Company-wise Product Matrix: returns ALL active products for one party,
        showing which products were followed up vs pending, purchase history,
        and monthly target progress (so user can follow up on 4 and set targets on 3 pending).
        """
        contact = self.get_object()
        today = timezone.localdate()
        month_str = (request.query_params.get('month_str') or today.strftime('%Y-%m')).strip()

        active_products = list(Product.objects.filter(is_active=True).order_by('name'))
        fu_by_prod = {
            fu.product_id: fu
            for fu in PartyProductFollowUp.objects.filter(contact=contact)
        }
        map_by_prod = {
            m.product_id: m
            for m in PartyProductMapping.objects.filter(buyer_contact=contact)
        }
        targets_by_prod = {}
        for t in PartyProductTarget.objects.filter(buyer_contact=contact, month_str=month_str):
            prev = targets_by_prod.get(t.product_id)
            if not prev or t.target_quantity > prev.target_quantity:
                targets_by_prod[t.product_id] = t

        # Also compute actual deals in this month even if no target record exists yet
        month_deals_map = {}
        try:
            yr, mo = month_str.split('-')
            for row in (
                Deal.objects.filter(
                    buyer_contact=contact,
                    date__year=int(yr),
                    date__month=int(mo),
                    product_id__isnull=False,
                )
                .values('product_id')
                .annotate(total_qty=Sum('quantity'))
            ):
                month_deals_map[row['product_id']] = float(row['total_qty'] or 0)
        except Exception:
            pass

        items = []
        followed_up_count = 0
        targets_set_count = 0
        total_target_qty = 0.0
        total_actual_qty = 0.0

        for prod in active_products:
            fu = fu_by_prod.get(prod.id)
            mp = map_by_prod.get(prod.id)
            tg = targets_by_prod.get(prod.id)

            is_followed = bool(fu and fu.status == 'FOLLOWED_UP')
            if is_followed:
                followed_up_count += 1

            t_qty = float(tg.target_quantity) if tg else 0.0
            a_qty = float(tg.actual_quantity) if tg else month_deals_map.get(prod.id, 0.0)
            has_target = t_qty > 0
            if has_target:
                targets_set_count += 1
            total_target_qty += t_qty
            total_actual_qty += a_qty
            remaining = max(0.0, t_qty - a_qty)
            pct = round((a_qty / t_qty) * 100, 1) if t_qty > 0 else 0.0

            items.append({
                'product_id': prod.id,
                'product_name': prod.name,
                'rate_type': prod.rate_type,
                'xfactory_rate': float(prod.xfactory_rate or 0),
                'for_rate': float(prod.for_rate or 0),
                'price_unit': prod.price_unit or 'BAG',
                'vatav_type': prod.vatav_type,
                'vatav_percent': float(prod.vatav_percent or 0),
                'followup': {
                    'is_followed_up': is_followed,
                    'status': fu.status if fu else 'PENDING',
                    'last_followup_at': fu.last_followup_at.isoformat() if fu and fu.last_followup_at else None,
                    'next_followup_date': fu.next_followup_date.strftime('%Y-%m-%d') if fu and fu.next_followup_date else None,
                    'is_due': bool(fu and fu.next_followup_date and fu.next_followup_date <= today),
                    'last_outcome': fu.last_outcome if fu else '',
                    'rate_quoted': fu.rate_quoted if fu else '',
                    'notes': fu.notes if fu else '',
                    'followup_count': fu.followup_count if fu else 0,
                    'staff_name': fu.staff_name if fu else '',
                },
                'target': {
                    'id': tg.id if tg else None,
                    'has_target': has_target,
                    'target_quantity': t_qty,
                    'actual_quantity': a_qty,
                    'remaining_quantity': remaining,
                    'achievement_percentage': pct,
                    'target_unit': (tg.target_unit if tg else None) or prod.price_unit or 'BAG',
                },
                'purchase_history': {
                    'is_mapped': bool(mp),
                    'first_deal_date': mp.first_deal_date.strftime('%Y-%m-%d') if mp and mp.first_deal_date else None,
                    'last_deal_date': mp.last_deal_date.strftime('%Y-%m-%d') if mp and mp.last_deal_date else None,
                    'last_rate': float(mp.last_rate) if mp else 0.0,
                    'last_rate_unit': mp.last_rate_unit if mp else (prod.price_unit or 'BAG'),
                    'total_deals_count': mp.total_deals_count if mp else 0,
                    'total_quantity': mp.total_quantity if mp else 0,
                },
            })

        total_products = len(active_products)
        return Response({
            'contact': ContactSerializer(contact).data,
            'month_str': month_str,
            'summary': {
                'total_products': total_products,
                'followed_up_count': followed_up_count,
                'pending_followup_count': max(0, total_products - followed_up_count),
                'targets_set_count': targets_set_count,
                'targets_pending_count': max(0, total_products - targets_set_count),
                'total_target_qty': total_target_qty,
                'total_actual_qty': total_actual_qty,
            },
            'products': items,
        })

    @action(detail=False, methods=['get'], url_path='product-followup-board')
    def product_followup_board(self, request):
        """
        Product-wise Follow-up & Target Board:
        - Returns summary across all active products (how many parties followed up vs pending, targets set vs pending).
        - For the selected product, returns all matching parties with product-specific follow-up & monthly target status.
        """
        today = timezone.localdate()
        month_str = (request.query_params.get('month_str') or today.strftime('%Y-%m')).strip()
        party_type = request.query_params.get('party_type') or 'BUYER'
        city = (request.query_params.get('city') or '').strip()
        search = (request.query_params.get('search') or '').strip()
        status_filter = (request.query_params.get('status_filter') or 'ALL').upper()
        req_product_id = request.query_params.get('product_id')

        active_products = list(Product.objects.filter(is_active=True).order_by('name'))
        if not active_products:
            return Response({
                'month_str': month_str,
                'selected_product': None,
                'products_summary': [],
                'parties': [],
            })

        selected_product = None
        if req_product_id and str(req_product_id).isdigit():
            selected_product = next((p for p in active_products if p.id == int(req_product_id)), None)
        if not selected_product:
            selected_product = active_products[0]

        parties_base = Contact.objects.filter(is_active=True)
        if party_type and party_type != 'ALL':
            parties_base = parties_base.filter(party_type=party_type)

        base_party_ids = set(parties_base.values_list('id', flat=True))
        total_parties_in_scope = len(base_party_ids)

        # Product-level aggregate stats across all active products
        fu_counts = {}
        if base_party_ids:
            for pid, cid in PartyProductFollowUp.objects.filter(
                contact_id__in=base_party_ids,
                status='FOLLOWED_UP',
            ).values_list('product_id', 'contact_id'):
                fu_counts.setdefault(pid, set()).add(cid)

        tg_stats = {}
        if base_party_ids:
            for t in PartyProductTarget.objects.filter(
                buyer_contact_id__in=base_party_ids,
                month_str=month_str,
                target_quantity__gt=Decimal('0.00'),
            ).values('product_id', 'buyer_contact_id', 'target_quantity', 'actual_quantity'):
                s = tg_stats.setdefault(t['product_id'], {'buyers': set(), 't_sum': 0.0, 'a_sum': 0.0})
                s['buyers'].add(t['buyer_contact_id'])
                s['t_sum'] += float(t['target_quantity'] or 0)
                s['a_sum'] += float(t['actual_quantity'] or 0)

        products_summary = []
        for prod in active_products:
            followed_cnt = len(fu_counts.get(prod.id, set()))
            t_info = tg_stats.get(prod.id, {'buyers': set(), 't_sum': 0.0, 'a_sum': 0.0})
            targets_cnt = len(t_info['buyers'])
            products_summary.append({
                'product_id': prod.id,
                'product_name': prod.name,
                'price_unit': prod.price_unit or 'BAG',
                'rate_type': prod.rate_type,
                'xfactory_rate': float(prod.xfactory_rate or 0),
                'for_rate': float(prod.for_rate or 0),
                'total_parties': total_parties_in_scope,
                'followed_up_parties': followed_cnt,
                'pending_parties': max(0, total_parties_in_scope - followed_cnt),
                'targets_set_parties': targets_cnt,
                'pending_target_parties': max(0, total_parties_in_scope - targets_cnt),
                'total_target_qty': t_info['t_sum'],
                'total_actual_qty': t_info['a_sum'],
            })

        # Filter parties for selected product
        filtered_parties_qs = parties_base
        if city and city != 'ALL':
            filtered_parties_qs = filtered_parties_qs.filter(city__iexact=city)
        if search:
            filtered_parties_qs = filtered_parties_qs.filter(
                Q(name__icontains=search)
                | Q(code__icontains=search)
                | Q(city__icontains=search)
                | Q(mobile_1__icontains=search)
                | Q(mobile_2__icontains=search)
            )
        filtered_parties = list(filtered_parties_qs.order_by('name', 'code'))
        filtered_ids = [c.id for c in filtered_parties]

        sel_fu_map = {
            fu.contact_id: fu
            for fu in PartyProductFollowUp.objects.filter(contact_id__in=filtered_ids, product=selected_product)
        }
        sel_map_map = {
            m.buyer_contact_id: m
            for m in PartyProductMapping.objects.filter(buyer_contact_id__in=filtered_ids, product=selected_product)
        }
        sel_tg_map = {}
        for t in PartyProductTarget.objects.filter(
            buyer_contact_id__in=filtered_ids,
            product=selected_product,
            month_str=month_str,
        ):
            prev = sel_tg_map.get(t.buyer_contact_id)
            if not prev or t.target_quantity > prev.target_quantity:
                sel_tg_map[t.buyer_contact_id] = t

        month_deals_by_buyer = {}
        try:
            yr, mo = month_str.split('-')
            for row in (
                Deal.objects.filter(
                    buyer_contact_id__in=filtered_ids,
                    product=selected_product,
                    date__year=int(yr),
                    date__month=int(mo),
                )
                .values('buyer_contact_id')
                .annotate(total_qty=Sum('quantity'))
            ):
                month_deals_by_buyer[row['buyer_contact_id']] = float(row['total_qty'] or 0)
        except Exception:
            pass

        party_rows = []
        for c in filtered_parties:
            fu = sel_fu_map.get(c.id)
            mp = sel_map_map.get(c.id)
            tg = sel_tg_map.get(c.id)

            is_followed = bool(fu and fu.status == 'FOLLOWED_UP')
            is_due = bool(fu and fu.next_followup_date and fu.next_followup_date <= today)
            t_qty = float(tg.target_quantity) if tg else 0.0
            a_qty = float(tg.actual_quantity) if tg else month_deals_by_buyer.get(c.id, 0.0)
            has_target = t_qty > 0

            if status_filter == 'FOLLOWED_UP' and not is_followed:
                continue
            if status_filter == 'PENDING_FOLLOWUP' and is_followed:
                continue
            if status_filter == 'TARGET_SET' and not has_target:
                continue
            if status_filter == 'PENDING_TARGET' and has_target:
                continue
            if status_filter == 'DUE' and not is_due:
                continue

            party_rows.append({
                'id': c.id,
                'code': c.code,
                'name': c.name,
                'party_type': c.party_type,
                'city': c.city,
                'mobile_1': c.mobile_1,
                'mobile_2': c.mobile_2,
                'phone_office_1': c.phone_office_1,
                'contact_person_1': c.contact_person_1,
                'is_placeholder_mobile': c.is_placeholder_mobile,
                'followup': {
                    'is_followed_up': is_followed,
                    'status': fu.status if fu else 'PENDING',
                    'last_followup_at': fu.last_followup_at.isoformat() if fu and fu.last_followup_at else None,
                    'next_followup_date': fu.next_followup_date.strftime('%Y-%m-%d') if fu and fu.next_followup_date else None,
                    'is_due': is_due,
                    'last_outcome': fu.last_outcome if fu else '',
                    'rate_quoted': fu.rate_quoted if fu else '',
                    'notes': fu.notes if fu else '',
                    'followup_count': fu.followup_count if fu else 0,
                },
                'target': {
                    'id': tg.id if tg else None,
                    'has_target': has_target,
                    'target_quantity': t_qty,
                    'actual_quantity': a_qty,
                    'remaining_quantity': max(0.0, t_qty - a_qty),
                    'achievement_percentage': round((a_qty / t_qty) * 100, 1) if t_qty > 0 else 0.0,
                    'target_unit': (tg.target_unit if tg else None) or selected_product.price_unit or 'BAG',
                },
                'purchase_history': {
                    'is_mapped': bool(mp),
                    'last_deal_date': mp.last_deal_date.strftime('%Y-%m-%d') if mp and mp.last_deal_date else None,
                    'last_rate': float(mp.last_rate) if mp else 0.0,
                    'last_rate_unit': mp.last_rate_unit if mp else (selected_product.price_unit or 'BAG'),
                    'total_deals_count': mp.total_deals_count if mp else 0,
                    'total_quantity': mp.total_quantity if mp else 0,
                },
                '_sort': (
                    0 if is_due else (1 if not is_followed else (2 if not has_target else 3)),
                    c.name.lower(),
                ),
            })

        party_rows.sort(key=lambda r: r['_sort'])
        for r in party_rows:
            r.pop('_sort', None)

        return Response({
            'month_str': month_str,
            'selected_product': {
                'product_id': selected_product.id,
                'product_name': selected_product.name,
                'price_unit': selected_product.price_unit or 'BAG',
                'rate_type': selected_product.rate_type,
                'xfactory_rate': float(selected_product.xfactory_rate or 0),
                'for_rate': float(selected_product.for_rate or 0),
            },
            'products_summary': products_summary,
            'parties': party_rows,
        })
