import csv
import io
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from django.http import HttpResponse
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Sum, Count, Q
from django.utils import timezone
from decimal import Decimal, InvalidOperation

from .models import Deal, BrokeragePayment, MillOrder, PendingOrder, PartyProductMapping, PartyProductTarget, sync_deal_side_effects
from .serializers import (
    DealSerializer,
    BrokeragePaymentSerializer,
    MillOrderSerializer,
    PendingOrderSerializer,
    PartyProductMappingSerializer,
    PartyProductTargetSerializer,
)
from sellers.models import Seller
from buyers.models import Buyer
from contacts.models import Contact
from products.models import Product


def _parse_xlsx_rows(file_bytes):
    """Lightweight pure-Python .xlsx parser using zipfile + xml.etree.ElementTree."""
    rows = []
    with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
        shared_strings = []
        if 'xl/sharedStrings.xml' in zf.namelist():
            root = ET.fromstring(zf.read('xl/sharedStrings.xml'))
            ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
            for si in root.findall('.//s:si', ns):
                texts = [t.text or '' for t in si.findall('.//s:t', ns)]
                shared_strings.append(''.join(texts))

        sheet_names = sorted([n for n in zf.namelist() if n.startswith('xl/worksheets/sheet') and n.endswith('.xml')])
        if not sheet_names:
            return rows

        sheet_root = ET.fromstring(zf.read(sheet_names[0]))
        ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}

        def col_to_idx(ref):
            col_str = ''.join(ch for ch in ref if ch.isalpha())
            idx = 0
            for ch in col_str:
                idx = idx * 26 + (ord(ch.upper()) - ord('A') + 1)
            return max(0, idx - 1)

        for row_el in sheet_root.findall('.//s:sheetData/s:row', ns):
            row_vals = {}
            max_col = -1
            for c_el in row_el.findall('s:c', ns):
                ref = c_el.attrib.get('r', '')
                c_idx = col_to_idx(ref) if ref else (max_col + 1)
                max_col = max(max_col, c_idx)
                c_type = c_el.attrib.get('t', '')
                val = ''
                if c_type == 's':
                    v_el = c_el.find('s:v', ns)
                    if v_el is not None and v_el.text is not None:
                        idx = int(v_el.text)
                        val = shared_strings[idx] if 0 <= idx < len(shared_strings) else ''
                elif c_type == 'inlineStr':
                    t_el = c_el.find('.//s:t', ns)
                    val = t_el.text if t_el is not None and t_el.text else ''
                else:
                    v_el = c_el.find('s:v', ns)
                    val = v_el.text if v_el is not None and v_el.text is not None else ''
                row_vals[c_idx] = str(val).strip()
            if max_col >= 0:
                rows.append([row_vals.get(i, '') for i in range(max_col + 1)])
    return rows


def _parse_deal_date(val):
    if not val:
        return timezone.now().date()
    s = str(val).strip()
    # Excel serial date check
    if s.replace('.', '', 1).isdigit():
        try:
            serial = float(s)
            if 20000 < serial < 80000:
                return (datetime(1899, 12, 30) + timedelta(days=int(serial))).date()
        except Exception:
            pass
    for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%d-%m-%y', '%d/%m/%y', '%Y/%m/%d'):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return timezone.now().date()


class DealViewSet(viewsets.ModelViewSet):
    queryset = Deal.objects.all().select_related('company_contact', 'buyer_contact', 'product', 'mill_order')
    serializer_class = DealSerializer
    permission_classes = [permissions.IsAuthenticated]
    search_fields = ['deal_number', 'seller_name', 'buyer_name', 'product_name', 'buyer_city']

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params

        buyer_id = params.get('buyer_contact') or params.get('buyer')
        if buyer_id:
            qs = qs.filter(Q(buyer_contact_id=buyer_id) | Q(buyer_id=buyer_id))

        company_id = params.get('company_contact') or params.get('seller')
        if company_id:
            qs = qs.filter(Q(company_contact_id=company_id) | Q(seller_id=company_id))

        product_id = params.get('product')
        if product_id:
            qs = qs.filter(product_id=product_id)

        status_val = params.get('status')
        if status_val and status_val != 'ALL':
            qs = qs.filter(Q(status=status_val) | Q(delivery_status=status_val))

        delivery_status = params.get('delivery_status')
        if delivery_status and delivery_status != 'ALL':
            qs = qs.filter(delivery_status=delivery_status)

        payment_status = params.get('payment_status')
        if payment_status and payment_status != 'ALL':
            qs = qs.filter(payment_status=payment_status)

        date_from = params.get('date_from')
        if date_from:
            qs = qs.filter(date__gte=date_from)

        date_to = params.get('date_to')
        if date_to:
            qs = qs.filter(date__lte=date_to)

        date_exact = params.get('date')
        if date_exact:
            qs = qs.filter(date=date_exact)

        return qs

    @action(detail=False, methods=['get'])
    def export_excel(self, request):
        """
        Sauda Register Excel / CSV Export with UTF-8 BOM for proper Gujarati text display.
        """
        deals = self.get_queryset().order_by('-date', '-id')

        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="Sauda_Register_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv"'

        # Write UTF-8 BOM so Excel opens Gujarati text correctly
        response.write(b'\xef\xbb\xbf')

        writer = csv.writer(response)
        writer.writerow([
            'Sauda No',
            'Deal Date',
            'Company / Mill',
            'Buyer Party',
            'Buyer City',
            'Product',
            'Quantity',
            'Quantity Unit',
            'Rate (Rs)',
            'Rate Unit',
            'Delivery / Payment',
            'Gross Amount (Rs)',
            'Mill Order No'
        ])

        for d in deals:
            c_name = d.company_contact.name if d.company_contact else (d.seller.company_name if d.seller else (d.seller_name or "-"))
            b_name = d.buyer_contact.name if d.buyer_contact else (d.buyer.company_name if d.buyer else (d.buyer_name or "-"))
            b_city = d.buyer_contact.city if (d.buyer_contact and d.buyer_contact.city) else (d.buyer_city or "-")
            p_name = d.product.name if d.product else (d.product_name or "-")
            mo_no = getattr(getattr(d, 'mill_order', None), 'order_number', f"MO-{d.deal_number}")
            status_val = d.delivery_payment_status or d.delivery_status or d.status or 'Pending'
            gross_val = d.gross_amount if (d.rate_unit == d.quantity_unit and d.gross_amount is not None) else "Mixed units"

            writer.writerow([
                d.deal_number,
                d.date.strftime('%d-%m-%Y') if hasattr(d.date, 'strftime') else str(d.date),
                c_name,
                b_name,
                b_city,
                p_name,
                d.quantity,
                d.quantity_unit,
                d.rate,
                d.rate_unit,
                status_val,
                gross_val,
                mo_no
            ])

        return response

    @action(detail=False, methods=['get'])
    def import_template(self, request):
        """Download a ready-to-fill CSV/Excel template for importing Sauda deals."""
        response = HttpResponse(content_type='text/csv; charset=utf-8-sig')
        response['Content-Disposition'] = 'attachment; filename="Sauda_Import_Template.csv"'
        writer = csv.writer(response)
        writer.writerow([
            'Date (YYYY-MM-DD)',
            'Mill / Company Name',
            'Buyer Party Name',
            'Buyer City',
            'Product Name',
            'Quantity',
            'Quantity Unit (BAG/MAN)',
            'Rate',
            'Rate Unit (BAG/MAN)',
            'Vatav %',
            'Status (Pending/Done)',
        ])
        writer.writerow([
            timezone.now().date().strftime('%Y-%m-%d'),
            'Shree Vijay',
            'ABC Traders',
            'Ahmedabad',
            'Kapas Khol',
            '100',
            'BAG',
            '1450',
            'BAG',
            '1',
            'Pending',
        ])
        return response

    @action(detail=False, methods=['post'])
    def import_excel(self, request):
        """Import Sauda deals from uploaded .xlsx or .csv file."""
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'error': 'Please upload an Excel (.xlsx) or CSV (.csv) file.'}, status=status.HTTP_400_BAD_REQUEST)

        filename = (uploaded_file.name or '').lower()
        raw_bytes = uploaded_file.read()

        try:
            if filename.endswith('.xlsx'):
                rows = _parse_xlsx_rows(raw_bytes)
            else:
                text = raw_bytes.decode('utf-8-sig', errors='replace')
                rows = list(csv.reader(io.StringIO(text)))
        except Exception as exc:
            return Response({'error': f'Failed to read file: {exc}'}, status=status.HTTP_400_BAD_REQUEST)

        if len(rows) < 2:
            return Response({'error': 'File has no data rows to import.'}, status=status.HTTP_400_BAD_REQUEST)

        headers = [h.strip().lower() for h in rows[0]]

        def find_col(candidates, fallback_idx=None):
            for cand in candidates:
                for idx, h in enumerate(headers):
                    if cand in h:
                        return idx
            return fallback_idx

        idx_date = find_col(['date', 'તારીખ'], 0)
        idx_mill = find_col(['mill', 'company', 'seller', 'સપ્લાયર', 'મિલ'], 1)
        idx_buyer = find_col(['buyer', 'party', 'વેપારી', 'બાયર'], 2)
        idx_city = find_col(['city', 'station', 'શહેર'], 3)
        idx_prod = find_col(['product', 'item', 'commodity', 'પ્રોડક્ટ'], 4)
        idx_qty = find_col(['quantity', 'qty', 'જથ્થો'], 5)
        idx_qunit = find_col(['qty unit', 'quantity unit', 'unit'], 6)
        idx_rate = find_col(['rate', 'price', 'ભાવ'], 7)
        idx_runit = find_col(['rate unit'], 8)
        idx_vatav = find_col(['vatav', 'વટાવ'], None)
        idx_status = find_col(['status', 'delivery', 'સ્થિતિ'], None)

        created_count = 0
        errors = []

        for row_num, row in enumerate(rows[1:], start=2):
            if not any(str(c).strip() for c in row):
                continue

            def cell(idx, default=''):
                if idx is None or idx >= len(row):
                    return default
                return str(row[idx]).strip()

            mill_name = cell(idx_mill)
            buyer_name = cell(idx_buyer)
            prod_name = cell(idx_prod)
            qty_raw = cell(idx_qty, '0')
            rate_raw = cell(idx_rate, '0')

            if not mill_name or not buyer_name or not prod_name:
                errors.append(f"Row {row_num}: Missing Mill, Buyer, or Product name.")
                continue

            try:
                qty_val = int(float(qty_raw.replace(',', '') or 0))
                rate_val = Decimal(rate_raw.replace(',', '') or '0')
                vatav_val = Decimal(cell(idx_vatav, '0').replace('%', '').strip() or '0')
            except (ValueError, InvalidOperation):
                errors.append(f"Row {row_num}: Invalid numeric value for quantity/rate/vatav.")
                continue

            if qty_val <= 0:
                errors.append(f"Row {row_num}: Quantity must be greater than 0.")
                continue

            deal_date = _parse_deal_date(cell(idx_date))
            q_unit = cell(idx_qunit, 'BAG').upper()
            q_unit = 'MAN' if q_unit in ('MAN', 'મણ') else 'BAG'
            r_unit = cell(idx_runit, q_unit).upper()
            r_unit = 'MAN' if r_unit in ('MAN', 'મણ') else 'BAG'
            city_val = cell(idx_city)
            status_raw = cell(idx_status, 'Pending')
            dp_status = 'Done' if status_raw.lower() in ('done', 'completed', 'delivered', 'પૂર્ણ') else 'Pending'

            # Match or create Mill Contact
            mill_contact = Contact.objects.filter(name__iexact=mill_name, party_type='COMPANY_MILL').first()
            if not mill_contact:
                mill_contact = Contact.objects.filter(name__iexact=mill_name).first()
            if not mill_contact:
                mill_contact = Contact.objects.create(name=mill_name, party_type='COMPANY_MILL')

            # Match or create Buyer Contact
            buyer_contact = Contact.objects.filter(name__iexact=buyer_name, party_type='BUYER').first()
            if not buyer_contact:
                buyer_contact = Contact.objects.filter(name__iexact=buyer_name).first()
            if not buyer_contact:
                buyer_contact = Contact.objects.create(name=buyer_name, party_type='BUYER', city=city_val)

            # Match or create Product
            product = Product.objects.filter(name__iexact=prod_name).first()
            if not product:
                product = Product.objects.create(name=prod_name, is_active=True)

            gross_amt = (Decimal(qty_val) * rate_val) if q_unit == r_unit else None

            deal = Deal.objects.create(
                date=deal_date,
                company_contact=mill_contact,
                seller_name=mill_contact.name,
                buyer_contact=buyer_contact,
                buyer_name=buyer_contact.name,
                buyer_city=city_val or buyer_contact.city or '',
                product=product,
                product_name=product.name,
                packaging=product.packaging_type or '50 kg Bag',
                quantity=qty_val,
                quantity_unit=q_unit,
                rate=rate_val,
                rate_unit=r_unit,
                vatav_percent=vatav_val,
                gross_amount=gross_amt,
                delivery_payment_status=dp_status,
                delivery_status=dp_status,
                payment_status=dp_status,
                status='COMPLETED' if dp_status == 'Done' else 'BOOKED',
            )
            sync_deal_side_effects(deal)
            created_count += 1

        return Response({
            'success': True,
            'imported_count': created_count,
            'errors': errors[:10],
            'message': f'{created_count} Sauda deal(s) imported successfully!'
        })

    @action(detail=False, methods=['get'])
    def stats(self, request):
        qs = self.get_queryset()
        total_deals = qs.count()
        total_volume = qs.aggregate(s=Sum('gross_amount'))['s'] or Decimal('0.00')
        total_brokerage = qs.aggregate(s=Sum('brokerage_total'))['s'] or Decimal('0.00')
        total_received = qs.aggregate(s=Sum('brokerage_received'))['s'] or Decimal('0.00')
        pending_brokerage = max(Decimal('0.00'), total_brokerage - total_received)
        total_bags = qs.aggregate(s=Sum('quantity'))['s'] or 0

        return Response({
            'total_deals': total_deals,
            'total_volume': float(total_volume),
            'total_brokerage': float(total_brokerage),
            'total_brokerage_received': float(total_received),
            'pending_brokerage': float(pending_brokerage),
            'total_bags': total_bags
        })

    @action(detail=True, methods=['post'])
    def record_brokerage_payment(self, request, pk=None):
        deal = self.get_object()
        amount = Decimal(str(request.data.get('amount', 0)))
        paid_by = request.data.get('paid_by', 'SELLER')
        payment_date = request.data.get('payment_date') or timezone.now().date()
        payment_mode = request.data.get('payment_mode', 'RTGS')
        ref_no = request.data.get('reference_number', '')
        collected_by = request.data.get('collected_by', '')
        notes = request.data.get('notes', '')

        if amount <= 0:
            return Response({'error': 'Payment amount must be greater than zero'}, status=status.HTTP_400_BAD_REQUEST)

        payment = BrokeragePayment.objects.create(
            deal=deal,
            amount=amount,
            paid_by=paid_by,
            payment_date=payment_date,
            payment_mode=payment_mode,
            reference_number=ref_no,
            collected_by=collected_by,
            notes=notes
        )

        deal.refresh_from_db()
        return Response({
            'success': True,
            'message': f'Brokerage payment of ₹{amount} recorded successfully.',
            'brokerage_received': float(deal.brokerage_received),
            'brokerage_status': deal.brokerage_status,
            'payment': BrokeragePaymentSerializer(payment).data
        })

    @action(detail=False, methods=['get'])
    def brokerage_ledger(self, request):
        """
        Comprehensive brokerage ledger breakdown:
        Earned vs Received vs Pending, grouped by Seller (Mill) and Buyer.
        """
        qs = self.get_queryset()

        total_earned = qs.aggregate(s=Sum('brokerage_total'))['s'] or Decimal('0.00')
        total_received = qs.aggregate(s=Sum('brokerage_received'))['s'] or Decimal('0.00')
        total_pending = max(Decimal('0.00'), total_earned - total_received)

        # Mill (Seller) breakdown
        seller_ids = qs.values_list('seller_id', flat=True).distinct()
        mill_summary = []
        for s_id in seller_ids:
            if not s_id:
                continue
            seller = Seller.objects.filter(id=s_id).first()
            if not seller:
                continue
            s_deals = qs.filter(seller_id=s_id)
            s_earned = s_deals.aggregate(s=Sum('brokerage_total'))['s'] or Decimal('0.00')
            s_received = s_deals.aggregate(s=Sum('brokerage_received'))['s'] or Decimal('0.00')
            mill_summary.append({
                'seller_id': seller.id,
                'company_name': seller.company_name,
                'phone': seller.phone,
                'gstin': getattr(seller, 'gstin', ''),
                'deals_count': s_deals.count(),
                'brokerage_earned': float(s_earned),
                'brokerage_received': float(s_received),
                'brokerage_pending': float(max(Decimal('0.00'), s_earned - s_received))
            })

        # Recent brokerage payments
        recent_payments = BrokeragePayment.objects.select_related('deal').all()[:20]
        payments_data = [{
            'id': p.id,
            'deal_number': p.deal.deal_number,
            'amount': float(p.amount),
            'paid_by': p.paid_by,
            'payment_date': p.payment_date,
            'payment_mode': p.payment_mode,
            'reference_number': p.reference_number
        } for p in recent_payments]

        return Response({
            'total_earned': float(total_earned),
            'total_received': float(total_received),
            'total_pending': float(total_pending),
            'mill_summary': mill_summary,
            'recent_payments': payments_data
        })


class MillOrderViewSet(viewsets.ModelViewSet):
    queryset = MillOrder.objects.all().select_related('deal', 'company_contact', 'buyer_contact', 'product')
    serializer_class = MillOrderSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['status', 'company_contact', 'buyer_contact', 'product']
    search_fields = ['order_number', 'company_contact__name', 'buyer_contact__name', 'product__name']


class PendingOrderViewSet(viewsets.ModelViewSet):
    queryset = PendingOrder.objects.all().select_related('deal', 'company_contact', 'buyer_contact', 'product')
    serializer_class = PendingOrderSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['status', 'company_contact', 'buyer_contact', 'product']
    search_fields = ['deal__deal_number', 'company_contact__name', 'company_name', 'buyer_contact__name', 'party_name', 'city', 'product__name', 'product_name']


class PartyProductMappingViewSet(viewsets.ModelViewSet):
    queryset = PartyProductMapping.objects.all().select_related('buyer_contact', 'product')
    serializer_class = PartyProductMappingSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['buyer_contact', 'product']


class PartyProductTargetViewSet(viewsets.ModelViewSet):
    queryset = PartyProductTarget.objects.all().select_related('buyer_contact', 'product')
    serializer_class = PartyProductTargetSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['buyer_contact', 'product', 'month_str']

    def create(self, request, *args, **kwargs):
        buyer_id = request.data.get('buyer_contact')
        product_id = request.data.get('product')
        month_str = request.data.get('month_str')
        target_unit = request.data.get('target_unit', 'BAG')
        target_qty = request.data.get('target_quantity', 0)

        if buyer_id and product_id and month_str:
            obj, created = PartyProductTarget.objects.update_or_create(
                buyer_contact_id=buyer_id,
                product_id=product_id,
                month_str=month_str,
                target_unit=target_unit,
                defaults={'target_quantity': Decimal(str(target_qty or 0))},
            )
            # Recompute actual_quantity from existing deals
            try:
                year_str, month_num = month_str.split('-')
                actual = Deal.objects.filter(
                    buyer_contact_id=buyer_id,
                    product_id=product_id,
                    quantity_unit=target_unit,
                    date__year=int(year_str),
                    date__month=int(month_num),
                ).aggregate(Sum('quantity'))['quantity__sum'] or 0
                obj.actual_quantity = Decimal(str(actual))
                obj.save()
            except Exception:
                pass
            serializer = self.get_serializer(obj)
            return Response(serializer.data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        return super().create(request, *args, **kwargs)

    @action(detail=False, methods=['post'])
    def bulk_save(self, request):
        """
        Save or update multiple product targets for ONE buyer company & month in a single call.
        Payload: {
            "buyer_contact": 1,
            "month_str": "2026-12",
            "targets": [{"product": 1, "target_quantity": 500, "target_unit": "BAG"}, ...]
        }
        """
        buyer_id = request.data.get('buyer_contact')
        month_str = request.data.get('month_str')
        items = request.data.get('targets', [])

        if not buyer_id or not month_str or not isinstance(items, list) or len(items) == 0:
            return Response({'error': 'buyer_contact, month_str, and targets list are required.'}, status=status.HTTP_400_BAD_REQUEST)

        saved = []
        for item in items:
            prod_id = item.get('product')
            t_qty = Decimal(str(item.get('target_quantity') or 0))
            t_unit = item.get('target_unit', 'BAG')
            if not prod_id or t_qty <= 0:
                continue

            obj, _ = PartyProductTarget.objects.update_or_create(
                buyer_contact_id=buyer_id,
                product_id=prod_id,
                month_str=month_str,
                target_unit=t_unit,
                defaults={'target_quantity': t_qty},
            )
            try:
                year_str, month_num = month_str.split('-')
                actual = Deal.objects.filter(
                    buyer_contact_id=buyer_id,
                    product_id=prod_id,
                    quantity_unit=t_unit,
                    date__year=int(year_str),
                    date__month=int(month_num),
                ).aggregate(Sum('quantity'))['quantity__sum'] or 0
                obj.actual_quantity = Decimal(str(actual))
                obj.save()
            except Exception:
                pass
            saved.append(self.get_serializer(obj).data)

        return Response({
            'success': True,
            'count': len(saved),
            'targets': saved,
            'message': f'{len(saved)} product target(s) saved successfully!'
        }, status=status.HTTP_201_CREATED)
