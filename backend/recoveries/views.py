from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Sum, Count, Q
from django.db import transaction
from decimal import Decimal
from datetime import timedelta

from .models import RecoveryRecord, PaymentReceipt, PartyFollowUp
from .serializers import RecoveryRecordSerializer, PaymentReceiptSerializer
from buyers.models import Buyer


class RecoveryRecordViewSet(viewsets.ModelViewSet):
    queryset = RecoveryRecord.objects.all().select_related('buyer_contact', 'company_contact', 'deal')
    serializer_class = RecoveryRecordSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['status', 'seller', 'buyer', 'buyer_contact', 'company_contact', 'seller_name']
    search_fields = ['bill_number', 'buyer_name', 'seller_name', 'buyer_city', 'buyer_phone', 'buyer_contact__name', 'company_contact__name']

    @action(detail=False, methods=['get'], url_path='mill-filters')
    def mill_filters(self, request):
        """Returns distinct supplier mills / companies present in RecoveryRecord for company-wise filtering."""
        qs = self.get_queryset()
        mills_map = {}
        for rec in qs:
            name = (rec.company_contact.name if rec.company_contact else rec.seller_name) or 'Mill Partner'
            key = name.strip().lower()
            if key not in mills_map:
                mills_map[key] = {
                    'seller_name': name.strip(),
                    'company_contact_id': rec.company_contact_id,
                    'bills_count': 0,
                    'pending_bills_count': 0,
                    'total_billed': Decimal('0.00'),
                    'total_balance': Decimal('0.00'),
                }
            m = mills_map[key]
            m['bills_count'] += 1
            m['total_billed'] += rec.billed_amount
            m['total_balance'] += rec.balance_amount
            if rec.balance_amount > Decimal('0.00'):
                m['pending_bills_count'] += 1

        result = [
            {
                'seller_name': v['seller_name'],
                'company_contact_id': v['company_contact_id'],
                'bills_count': v['bills_count'],
                'pending_bills_count': v['pending_bills_count'],
                'total_billed': float(v['total_billed']),
                'total_balance': float(v['total_balance']),
            }
            for v in mills_map.values()
        ]
        result.sort(key=lambda x: (-x['total_balance'], x['seller_name']))
        return Response(result)

    @action(detail=False, methods=['get'])
    def party_summary(self, request):
        """
        Returns company-wise cumulative balance summary:
        Total Billed, Total Paid, Net Remaining Outstanding, Pending Bills Count,
        Oldest Overdue Days, Contact info, Next Follow-up Date, Follow-up notes,
        and list of unpaid bills. Supports optional ?seller_name= or ?company_contact= filtering.
        """
        qs = self.get_queryset()
        company_contact_id = request.query_params.get('company_contact') or request.query_params.get('company_contact_id')
        seller_name_filter = request.query_params.get('seller_name')
        if company_contact_id:
            qs = qs.filter(company_contact_id=company_contact_id)
        elif seller_name_filter and seller_name_filter != 'ALL':
            qs = qs.filter(Q(seller_name__iexact=seller_name_filter) | Q(company_contact__name__iexact=seller_name_filter))
        today = timezone.now().date()
        
        parties = {}
        for rec in qs:
            key = rec.buyer_contact_id or (f"b_{rec.buyer_id}" if rec.buyer_id else rec.buyer_name.strip().lower())
            if key not in parties:
                contact = rec.buyer_contact
                buyer_model = rec.buyer
                name = contact.name if contact else (buyer_model.company_name if buyer_model else rec.buyer_name)
                city = contact.city if contact else (buyer_model.address.split(',')[0] if buyer_model else rec.buyer_city)
                phone = (contact.mobile_1 or contact.phone_office_1 or contact.mobile_2) if contact else (buyer_model.whatsapp or buyer_model.phone if buyer_model else rec.buyer_phone)
                
                parties[key] = {
                    'party_key': str(key),
                    'buyer_contact_id': rec.buyer_contact_id,
                    'buyer_id': rec.buyer_id,
                    'company_name': name,
                    'city': city or '',
                    'phone': phone or '',
                    'total_billed': Decimal('0.00'),
                    'total_balance': Decimal('0.00'),
                    'total_paid': Decimal('0.00'),
                    'pending_bills_count': 0,
                    'total_bills_count': 0,
                    'oldest_bill_date': None,
                    'max_overdue_days': 0,
                    'last_reminder_sent_at': None,
                    'reminder_count': 0,
                    'next_follow_up_date': None,
                    'follow_up_notes': '',
                    'bills': []
                }
            
            p = parties[key]
            p['total_bills_count'] += 1
            p['total_billed'] += rec.billed_amount
            p['total_balance'] += rec.balance_amount
            p['total_paid'] += (rec.billed_amount - rec.balance_amount)
            if rec.balance_amount > Decimal('0.00'):
                p['pending_bills_count'] += 1
                if rec.overdue_days > p['max_overdue_days']:
                    p['max_overdue_days'] = rec.overdue_days
                if not p['oldest_bill_date'] or (rec.bill_date and rec.bill_date < p['oldest_bill_date']):
                    p['oldest_bill_date'] = rec.bill_date

            if rec.last_reminder_sent_at:
                if not p['last_reminder_sent_at'] or rec.last_reminder_sent_at > p['last_reminder_sent_at']:
                    p['last_reminder_sent_at'] = rec.last_reminder_sent_at
            p['reminder_count'] += (rec.reminder_count or 0)

            # Latest follow-up date and notes
            if rec.next_follow_up_date:
                if not p['next_follow_up_date'] or rec.next_follow_up_date < p['next_follow_up_date']:
                    p['next_follow_up_date'] = rec.next_follow_up_date
            if rec.follow_up_notes and not p['follow_up_notes']:
                p['follow_up_notes'] = rec.follow_up_notes

            p['bills'].append({
                'id': rec.id,
                'bill_number': rec.bill_number,
                'bill_date': rec.bill_date.strftime('%Y-%m-%d') if rec.bill_date else '',
                'seller_name': rec.seller_name,
                'billed_amount': float(rec.billed_amount),
                'balance_amount': float(rec.balance_amount),
                'paid_amount': float(rec.billed_amount - rec.balance_amount),
                'status': rec.status,
                'overdue_days': rec.overdue_days,
                'is_overdue': rec.is_overdue,
                'next_follow_up_date': rec.next_follow_up_date.strftime('%Y-%m-%d') if rec.next_follow_up_date else None,
                'follow_up_notes': rec.follow_up_notes or '',
            })

        # Merge persistent PartyFollowUp records (survive PDF delete/replace)
        fu_qs = PartyFollowUp.objects.filter(is_active=True)
        if company_contact_id:
            fu_qs = fu_qs.filter(Q(company_contact_id=company_contact_id) | Q(company_contact__isnull=True, seller_name=''))
        elif seller_name_filter and seller_name_filter != 'ALL':
            fu_qs = fu_qs.filter(Q(seller_name__iexact=seller_name_filter) | Q(company_contact__name__iexact=seller_name_filter) | Q(seller_name=''))

        fu_by_key = {}
        for fu in fu_qs:
            fkey = fu.buyer_contact_id or (f"b_{fu.buyer_id}" if fu.buyer_id else fu.party_name.strip().lower())
            fu_by_key[fkey] = fu

        for key, p in parties.items():
            fu = fu_by_key.get(key) or fu_by_key.get(p['company_name'].strip().lower())
            if fu:
                p['next_follow_up_date'] = fu.next_follow_up_date
                if fu.follow_up_notes:
                    p['follow_up_notes'] = fu.follow_up_notes

        result = []
        for p in parties.values():
            fu_date_str = p['next_follow_up_date'].strftime('%Y-%m-%d') if p['next_follow_up_date'] else None
            is_fu_due = False
            days_until_fu = 9999
            if p['next_follow_up_date']:
                delta = (p['next_follow_up_date'] - today).days
                days_until_fu = delta
                if delta <= 0:
                    is_fu_due = True

            result.append({
                'party_key': p['party_key'],
                'buyer_contact_id': p['buyer_contact_id'],
                'buyer_id': p['buyer_id'],
                'company_name': p['company_name'],
                'city': p['city'],
                'phone': p['phone'],
                'total_billed': float(p['total_billed']),
                'total_paid': float(p['total_paid']),
                'total_balance': float(p['total_balance']),
                'pending_bills_count': p['pending_bills_count'],
                'total_bills_count': p['total_bills_count'],
                'oldest_bill_date': p['oldest_bill_date'].strftime('%Y-%m-%d') if p['oldest_bill_date'] else None,
                'max_overdue_days': p['max_overdue_days'],
                'last_reminder_sent_at': p['last_reminder_sent_at'].isoformat() if p['last_reminder_sent_at'] else None,
                'reminder_count': p['reminder_count'],
                'next_follow_up_date': fu_date_str,
                'follow_up_notes': p['follow_up_notes'] or '',
                'is_follow_up_due': is_fu_due,
                'days_until_follow_up': days_until_fu,
                'bills': p['bills'],
            })

        # Smart sorting:
        # Priority 0: Follow-up is DUE today or in past -> SHOW ON TOP!
        # Priority 1: Outstanding balance > 0 (highest balance first)
        # Priority 2: Future follow-up scheduled
        # Priority 3: Fully paid
        def sort_priority(item):
            if item['is_follow_up_due']:
                return (0, item['days_until_follow_up'], -item['total_balance'])
            elif item['total_balance'] > 0:
                return (1, -item['total_balance'], item['days_until_follow_up'])
            else:
                return (2, -item['total_paid'], item['days_until_follow_up'])

        result.sort(key=sort_priority)
        return Response(result)

    @action(detail=False, methods=['get'])
    def stats(self, request):
        qs = self.get_queryset()
        total_bills = qs.count()
        total_billed = qs.aggregate(s=Sum('billed_amount'))['s'] or Decimal('0.00')
        total_balance = qs.aggregate(s=Sum('balance_amount'))['s'] or Decimal('0.00')
        total_collected = total_billed - total_balance

        pending_count = qs.filter(status='PENDING').count()
        partial_count = qs.filter(status='PARTIAL').count()
        paid_count = qs.filter(status='PAID').count()

        # Overdue bills
        overdue_qs = [r for r in qs if r.is_overdue]
        overdue_amount = sum(r.balance_amount for r in overdue_qs)

        # Aging Buckets: 0-15, 16-30, 31-45, 45+ days
        today = timezone.now().date()
        unpaid_qs = qs.filter(balance_amount__gt=Decimal('0.00'))

        bucket_0_15_count = 0
        bucket_0_15_amount = Decimal('0.00')
        bucket_16_30_count = 0
        bucket_16_30_amount = Decimal('0.00')
        bucket_31_45_count = 0
        bucket_31_45_amount = Decimal('0.00')
        bucket_45_plus_count = 0
        bucket_45_plus_amount = Decimal('0.00')

        for rec in unpaid_qs:
            days = (today - rec.bill_date).days if rec.bill_date else 0
            if days <= 15:
                bucket_0_15_count += 1
                bucket_0_15_amount += rec.balance_amount
            elif days <= 30:
                bucket_16_30_count += 1
                bucket_16_30_amount += rec.balance_amount
            elif days <= 45:
                bucket_31_45_count += 1
                bucket_31_45_amount += rec.balance_amount
            else:
                bucket_45_plus_count += 1
                bucket_45_plus_amount += rec.balance_amount

        return Response({
            'total_bills': total_bills,
            'total_billed': float(total_billed),
            'total_balance': float(total_balance),
            'total_collected': float(total_collected),
            'pending_count': pending_count,
            'partial_count': partial_count,
            'paid_count': paid_count,
            'overdue_count': len(overdue_qs),
            'overdue_amount': float(overdue_amount),
            'aging': {
                'bucket_0_15': {'count': bucket_0_15_count, 'amount': float(bucket_0_15_amount)},
                'bucket_16_30': {'count': bucket_16_30_count, 'amount': float(bucket_16_30_amount)},
                'bucket_31_45': {'count': bucket_31_45_count, 'amount': float(bucket_31_45_amount)},
                'bucket_45_plus': {'count': bucket_45_plus_count, 'amount': float(bucket_45_plus_amount)},
            }
        })

    @action(detail=True, methods=['post'])
    def record_payment(self, request, pk=None):
        recovery = self.get_object()
        amount = Decimal(str(request.data.get('amount', 0)))
        deductions_amount = Decimal(str(request.data.get('deductions_amount', 0) or 0))
        deduction_reason = request.data.get('deduction_reason', '')
        payment_date = request.data.get('payment_date')
        payment_mode = request.data.get('payment_mode', 'RTGS')
        ref_no = request.data.get('reference_number', '')
        collected_by = request.data.get('collected_by', '')
        notes = request.data.get('notes', '')

        if amount <= 0 and deductions_amount <= 0:
            return Response({'error': 'Amount or Deductions must be greater than zero'}, status=status.HTTP_400_BAD_REQUEST)

        payment = PaymentReceipt.objects.create(
            recovery=recovery,
            amount=amount,
            deductions_amount=deductions_amount,
            deduction_reason=deduction_reason,
            payment_date=payment_date or timezone.now().date(),
            payment_mode=payment_mode,
            reference_number=ref_no,
            collected_by=collected_by,
            notes=notes
        )

        recovery.refresh_from_db()
        return Response({
            'success': True,
            'message': f'Payment of ₹{amount} recorded successfully.',
            'party_name': recovery.buyer_name,
            'party_phone': recovery.buyer_phone,
            'bill_number': recovery.bill_number,
            'amount_paid': float(amount),
            'new_balance': float(recovery.balance_amount),
            'payment_date': str(payment_date or timezone.now().date()),
            'payment_mode': payment_mode,
            'reference_number': ref_no,
            'status': recovery.status,
            'payment': PaymentReceiptSerializer(payment).data
        })

    @action(detail=False, methods=['post'])
    def set_follow_up(self, request):
        """
        Sets persistent follow-up date and remarks for a party (and any matching recovery bills).
        Follow-ups persist across PDF deletions/replacements until explicitly removed by Admin.
        """
        from datetime import datetime
        buyer_contact_id = request.data.get('buyer_contact_id')
        buyer_id = request.data.get('buyer_id')
        party_name = request.data.get('party_name', '').strip()
        company_contact_id = request.data.get('company_contact_id')
        seller_name = request.data.get('seller_name', '').strip()
        bill_ids = request.data.get('bill_ids', [])
        next_date_str = request.data.get('next_follow_up_date')
        notes = request.data.get('follow_up_notes', '').strip()

        if not next_date_str:
            return Response({'error': 'next_follow_up_date is required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            next_date = datetime.strptime(str(next_date_str), '%Y-%m-%d').date()
        except ValueError:
            return Response({'error': 'Invalid date format. Use YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

        qs = RecoveryRecord.objects.all()
        if bill_ids:
            qs = qs.filter(id__in=bill_ids)
        elif buyer_contact_id:
            qs = qs.filter(buyer_contact_id=buyer_contact_id)
        elif buyer_id:
            qs = qs.filter(buyer_id=buyer_id)
        elif party_name:
            qs = qs.filter(buyer_name__iexact=party_name)
        else:
            return Response({'error': 'Party or bills must be specified'}, status=status.HTTP_400_BAD_REQUEST)

        updated = qs.update(next_follow_up_date=next_date, follow_up_notes=notes)

        # Upsert persistent PartyFollowUp so it is never lost when PDFs are deleted/replaced
        fu_lookup = {}
        if buyer_contact_id:
            fu_lookup['buyer_contact_id'] = buyer_contact_id
        elif buyer_id:
            fu_lookup['buyer_id'] = buyer_id
        else:
            fu_lookup['party_name__iexact'] = party_name

        if company_contact_id:
            fu_lookup['company_contact_id'] = company_contact_id
        elif seller_name and seller_name != 'ALL':
            fu_lookup['seller_name__iexact'] = seller_name

        existing_fu = PartyFollowUp.objects.filter(is_active=True, **fu_lookup).first()
        if existing_fu:
            existing_fu.next_follow_up_date = next_date
            existing_fu.follow_up_notes = notes
            if party_name:
                existing_fu.party_name = party_name
            existing_fu.save()
        else:
            PartyFollowUp.objects.create(
                buyer_contact_id=buyer_contact_id or None,
                buyer_id=buyer_id or None,
                party_name=party_name or (qs.first().buyer_name if qs.exists() else 'Party'),
                company_contact_id=company_contact_id or None,
                seller_name=seller_name if seller_name != 'ALL' else '',
                next_follow_up_date=next_date,
                follow_up_notes=notes,
                is_active=True,
            )

        return Response({
            'success': True,
            'message': f'Follow-up scheduled for {next_date_str}. Updated {updated} bills.',
            'next_follow_up_date': next_date_str,
            'follow_up_notes': notes,
            'updated_count': updated
        })

    @action(detail=False, methods=['post'])
    def clear_follow_up(self, request):
        """
        Admin-only endpoint to remove a scheduled follow-up from calendar & party.
        """
        user = request.user
        if not (getattr(user, 'role', None) == 'ADMIN' or user.is_superuser):
            return Response(
                {'error': 'Only Admin can delete a scheduled follow-up.'},
                status=status.HTTP_403_FORBIDDEN
            )

        followup_id = request.data.get('followup_id')
        buyer_contact_id = request.data.get('buyer_contact_id')
        buyer_id = request.data.get('buyer_id')
        party_name = request.data.get('party_name', '').strip()

        fu_qs = PartyFollowUp.objects.filter(is_active=True)
        rec_qs = RecoveryRecord.objects.all()

        if followup_id:
            fu_obj = PartyFollowUp.objects.filter(id=followup_id).first()
            if not fu_obj:
                return Response({'error': 'Follow-up record not found'}, status=status.HTTP_404_NOT_FOUND)
            if fu_obj.buyer_contact_id:
                rec_qs = rec_qs.filter(buyer_contact_id=fu_obj.buyer_contact_id)
            elif fu_obj.buyer_id:
                rec_qs = rec_qs.filter(buyer_id=fu_obj.buyer_id)
            else:
                rec_qs = rec_qs.filter(buyer_name__iexact=fu_obj.party_name)
            fu_obj.is_active = False
            fu_obj.save()
        elif buyer_contact_id:
            fu_qs.filter(buyer_contact_id=buyer_contact_id).update(is_active=False)
            rec_qs = rec_qs.filter(buyer_contact_id=buyer_contact_id)
        elif buyer_id:
            fu_qs.filter(buyer_id=buyer_id).update(is_active=False)
            rec_qs = rec_qs.filter(buyer_id=buyer_id)
        elif party_name:
            fu_qs.filter(party_name__iexact=party_name).update(is_active=False)
            rec_qs = rec_qs.filter(buyer_name__iexact=party_name)
        else:
            return Response({'error': 'Specify followup_id or party'}, status=status.HTTP_400_BAD_REQUEST)

        rec_qs.update(next_follow_up_date=None, follow_up_notes='')
        return Response({'success': True, 'message': 'Follow-up removed by Admin.'})

    @action(detail=False, methods=['post'])
    def clear_company_bills(self, request):
        """
        Deletes old recovery bills for a company (or all companies) EXCEPT entries
        where the client has a scheduled follow-up payment date.
        """
        seller_name = (request.data.get('seller_name') or '').strip()
        company_contact_id = request.data.get('company_contact_id')

        qs = RecoveryRecord.objects.all()
        if company_contact_id:
            qs = qs.filter(company_contact_id=company_contact_id)
        elif seller_name and seller_name != 'ALL':
            qs = qs.filter(Q(seller_name__iexact=seller_name) | Q(company_contact__name__iexact=seller_name))
        else:
            return Response({'error': 'Please select a specific company to clear old bills.'}, status=status.HTTP_400_BAD_REQUEST)

        active_fu_contact_ids = set(
            PartyFollowUp.objects.filter(is_active=True, buyer_contact_id__isnull=False)
            .values_list('buyer_contact_id', flat=True)
        )
        active_fu_names = {
            n.strip().lower()
            for n in PartyFollowUp.objects.filter(is_active=True).values_list('party_name', flat=True)
            if n
        }

        deleted_count = 0
        kept_count = 0
        with transaction.atomic():
            for rec in qs:
                has_followup = bool(
                    rec.next_follow_up_date
                    or (rec.buyer_contact_id and rec.buyer_contact_id in active_fu_contact_ids)
                    or (rec.buyer_name and rec.buyer_name.strip().lower() in active_fu_names)
                )
                if has_followup:
                    kept_count += 1
                else:
                    rec.delete()
                    deleted_count += 1

        return Response({
            'success': True,
            'deleted_count': deleted_count,
            'kept_count': kept_count,
            'message': f'Deleted {deleted_count} old bills for {seller_name or "company"}. Kept {kept_count} follow-up entries.',
        })

    @action(detail=False, methods=['get'])
    def follow_ups(self, request):
        """
        Returns all active persistent follow-up calendar entries.
        """
        today = timezone.now().date()
        qs = PartyFollowUp.objects.filter(is_active=True).select_related('buyer_contact', 'company_contact').order_by('next_follow_up_date', '-updated_at')
        company_contact_id = request.query_params.get('company_contact_id')
        seller_name = request.query_params.get('seller_name')
        if company_contact_id:
            qs = qs.filter(Q(company_contact_id=company_contact_id) | Q(company_contact__isnull=True, seller_name=''))
        elif seller_name and seller_name != 'ALL':
            qs = qs.filter(Q(seller_name__iexact=seller_name) | Q(company_contact__name__iexact=seller_name) | Q(seller_name=''))

        data = []
        for fu in qs:
            phone = ''
            city = ''
            if fu.buyer_contact:
                phone = fu.buyer_contact.mobile_1 or fu.buyer_contact.phone_office_1 or ''
                city = fu.buyer_contact.city or ''
            delta = (fu.next_follow_up_date - today).days
            data.append({
                'id': fu.id,
                'buyer_contact_id': fu.buyer_contact_id,
                'buyer_id': fu.buyer_id,
                'party_name': fu.party_name,
                'city': city,
                'phone': phone,
                'company_contact_id': fu.company_contact_id,
                'seller_name': fu.company_contact.name if fu.company_contact else fu.seller_name,
                'next_follow_up_date': fu.next_follow_up_date.strftime('%Y-%m-%d'),
                'follow_up_notes': fu.follow_up_notes,
                'days_until': delta,
                'is_due': delta <= 0,
            })
        return Response(data)

    @action(detail=False, methods=['post'])
    def allocate_payment(self, request):
        """
        Allocates a single lump-sum payment (e.g. 1 RTGS of ₹1,50,000) across multiple
        unpaid bills for a buyer, ordered by oldest bill date first.
        """
        buyer_contact_id = request.data.get('buyer_contact_id')
        buyer_id = request.data.get('buyer_id')
        buyer_name = request.data.get('buyer_name', '').strip()
        total_amount = Decimal(str(request.data.get('amount', 0) or 0))
        total_deduction = Decimal(str(request.data.get('deductions_amount', 0) or 0))
        deduction_reason = request.data.get('deduction_reason', '')
        payment_date = request.data.get('payment_date') or timezone.now().date()
        payment_mode = request.data.get('payment_mode', 'RTGS')
        ref_no = request.data.get('reference_number', '')
        collected_by = request.data.get('collected_by', '')
        notes = request.data.get('notes', '')
        bill_ids = request.data.get('bill_ids', [])

        if total_amount <= 0 and total_deduction <= 0:
            return Response({'error': 'Total payment or deduction must be greater than zero'}, status=status.HTTP_400_BAD_REQUEST)

        if not buyer_contact_id and not buyer_id and not buyer_name and not bill_ids:
            return Response({'error': 'Please provide buyer_contact_id, buyer_name, or bill_ids'}, status=status.HTTP_400_BAD_REQUEST)

        # Select target bills
        if bill_ids:
            bills = list(RecoveryRecord.objects.filter(id__in=bill_ids, balance_amount__gt=Decimal('0.00')).order_by('bill_date', 'id'))
        elif buyer_contact_id:
            bills = list(RecoveryRecord.objects.filter(buyer_contact_id=buyer_contact_id, balance_amount__gt=Decimal('0.00')).order_by('bill_date', 'id'))
        elif buyer_id:
            bills = list(RecoveryRecord.objects.filter(buyer_id=buyer_id, balance_amount__gt=Decimal('0.00')).order_by('bill_date', 'id'))
        elif buyer_name:
            bills = list(RecoveryRecord.objects.filter(buyer_name__iexact=buyer_name, balance_amount__gt=Decimal('0.00')).order_by('bill_date', 'id'))
        else:
            bills = []

        if not bills:
            return Response({'error': 'No outstanding bills found to allocate payment against.'}, status=status.HTTP_400_BAD_REQUEST)

        target_party_name = bills[0].buyer_name
        target_party_phone = bills[0].buyer_phone

        remaining_cash = total_amount
        remaining_ded = total_deduction
        allocated_receipts = []

        with transaction.atomic():
            for bill in bills:
                if remaining_cash <= 0 and remaining_ded <= 0:
                    break

                bill_bal = bill.balance_amount

                # Allocate deduction first if any
                ded_for_this = Decimal('0.00')
                if remaining_ded > 0:
                    ded_for_this = min(remaining_ded, bill_bal)
                    remaining_ded -= ded_for_this
                    bill_bal -= ded_for_this

                # Allocate cash
                cash_for_this = Decimal('0.00')
                if remaining_cash > 0 and bill_bal > 0:
                    cash_for_this = min(remaining_cash, bill_bal)
                    remaining_cash -= cash_for_this

                if cash_for_this > 0 or ded_for_this > 0:
                    receipt = PaymentReceipt.objects.create(
                        recovery=bill,
                        amount=cash_for_this,
                        deductions_amount=ded_for_this,
                        deduction_reason=deduction_reason if ded_for_this > 0 else '',
                        payment_date=payment_date,
                        payment_mode=payment_mode,
                        reference_number=ref_no,
                        collected_by=collected_by,
                        notes=f"Lump sum allocation ({ref_no}). {notes}".strip()
                    )
                    bill.refresh_from_db()
                    allocated_receipts.append({
                        'bill_id': bill.id,
                        'bill_number': bill.bill_number,
                        'allocated_amount': float(cash_for_this),
                        'allocated_deduction': float(ded_for_this),
                        'remaining_balance': float(bill.balance_amount),
                        'new_status': bill.status
                    })

        # Calculate remaining total balance for buyer
        if buyer_contact_id:
            rem_qs = RecoveryRecord.objects.filter(buyer_contact_id=buyer_contact_id)
        elif buyer_id:
            rem_qs = RecoveryRecord.objects.filter(buyer_id=buyer_id)
        else:
            rem_qs = RecoveryRecord.objects.filter(buyer_name__iexact=target_party_name)
        new_total_balance = float(rem_qs.aggregate(s=Sum('balance_amount'))['s'] or Decimal('0.00'))

        return Response({
            'success': True,
            'message': f"Successfully allocated ₹{total_amount} across {len(allocated_receipts)} bills.",
            'party_name': target_party_name,
            'party_phone': target_party_phone,
            'amount_paid': float(total_amount),
            'new_balance': new_total_balance,
            'payment_date': str(payment_date),
            'payment_mode': payment_mode,
            'reference_number': ref_no,
            'unallocated_remaining': float(remaining_cash),
            'allocated_receipts': allocated_receipts
        })

    @action(detail=False, methods=['post'])
    def log_reminder(self, request):
        """
        Logs that a consolidated WhatsApp reminder was sent for a buyer's bills.
        """
        buyer_id = request.data.get('buyer_id')
        bill_ids = request.data.get('bill_ids', [])

        qs = RecoveryRecord.objects.all()
        if bill_ids:
            qs = qs.filter(id__in=bill_ids)
        elif buyer_id:
            qs = qs.filter(buyer_id=buyer_id)
        else:
            return Response({'error': 'buyer_id or bill_ids is required'}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        count = 0
        for bill in qs:
            bill.last_reminder_sent_at = now
            bill.reminder_count = (bill.reminder_count or 0) + 1
            bill.save(update_fields=['last_reminder_sent_at', 'reminder_count'])
            count += 1

        return Response({
            'success': True,
            'message': f"Logged reminder for {count} bills.",
            'timestamp': now.isoformat()
        })


class PaymentReceiptViewSet(viewsets.ModelViewSet):
    queryset = PaymentReceipt.objects.all()
    serializer_class = PaymentReceiptSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['recovery', 'payment_mode']
