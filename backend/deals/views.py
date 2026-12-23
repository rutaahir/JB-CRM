import csv
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from datetime import datetime, timedelta
from django.http import HttpResponse
from django.db import transaction
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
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

        sheet_names = sorted(
            [n for n in zf.namelist() if n.startswith('xl/worksheets/sheet') and n.endswith('.xml')],
            key=lambda name: (len(name), name),
        )
        if not sheet_names:
            return rows

        ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}

        def col_to_idx(ref):
            col_str = ''.join(ch for ch in ref if ch.isalpha())
            idx = 0
            for ch in col_str:
                idx = idx * 26 + (ord(ch.upper()) - ord('A') + 1)
            return max(0, idx - 1)

        # Pick first non-empty worksheet
        for sheet_name in sheet_names:
            sheet_root = ET.fromstring(zf.read(sheet_name))
            sheet_rows = []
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
                        texts = [t.text or '' for t in c_el.findall('.//s:t', ns)]
                        val = ''.join(texts)
                    elif c_type == 'b':
                        v_el = c_el.find('s:v', ns)
                        val = 'TRUE' if (v_el is not None and v_el.text == '1') else 'FALSE'
                    else:
                        v_el = c_el.find('s:v', ns)
                        val = v_el.text if v_el is not None and v_el.text is not None else ''
                    row_vals[c_idx] = str(val).strip()
                if max_col >= 0:
                    sheet_rows.append([row_vals.get(i, '') for i in range(max_col + 1)])
            if any(any(c for c in r) for r in sheet_rows):
                rows = sheet_rows
                break
    return rows


class _HTMLTableParser(HTMLParser):
    """Extract rows from HTML-formatted .xls exports (common in Tally/Busy/accounting tools)."""
    def __init__(self):
        super().__init__()
        self.rows = []
        self._in_row = False
        self._in_cell = False
        self._current_row = []
        self._current_cell = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == 'tr':
            self._in_row = True
            self._current_row = []
        elif t in ('td', 'th') and self._in_row:
            self._in_cell = True
            self._current_cell = []

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in ('td', 'th') and self._in_cell:
            self._in_cell = False
            self._current_row.append(''.join(self._current_cell).strip())
        elif t == 'tr' and self._in_row:
            self._in_row = False
            if any(self._current_row):
                self.rows.append(self._current_row)

    def handle_data(self, data):
        if self._in_cell:
            self._current_cell.append(data)


def _parse_spreadsheet_bytes(filename, raw_bytes):
    """Parse .xlsx, .xls (HTML/XML/xlrd), .csv, or .tsv into a 2D list of string rows."""
    lower = (filename or '').lower()
    if lower.endswith('.xlsx') or raw_bytes[:2] == b'PK':
        return _parse_xlsx_rows(raw_bytes)

    if lower.endswith('.xls'):
        # Check if HTML table export disguised as .xls
        head_lower = raw_bytes[:2048].lower()
        if b'<table' in head_lower or b'<html' in head_lower or b'<tr' in head_lower:
            parser = _HTMLTableParser()
            parser.feed(raw_bytes.decode('utf-8-sig', errors='replace'))
            return parser.rows
        # Try xlrd if installed for legacy binary .xls
        if raw_bytes[:8] == b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1':
            try:
                import xlrd  # type: ignore
                wb = xlrd.open_workbook(file_contents=raw_bytes)
                ws = wb.sheet_by_index(0)
                return [[str(ws.cell_value(r, c)).strip() for c in range(ws.ncols)] for r in range(ws.nrows)]
            except ImportError:
                raise ValueError('Legacy binary .xls file detected. Please save it as .xlsx or .csv in Excel and upload again.')

    # CSV / TSV / text
    for enc in ('utf-8-sig', 'utf-8', 'cp1252', 'latin-1'):
        try:
            text = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = raw_bytes.decode('utf-8-sig', errors='replace')

    sample_lines = [ln for ln in text.splitlines()[:15] if ln.strip()]
    sample = '\n'.join(sample_lines)
    delimiter = ','
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=',;\t|')
        delimiter = dialect.delimiter
    except Exception:
        # Fallback: pick the delimiter with the highest consistent count in sample lines
        best_delim = ','
        best_count = 0
        for d in (',', ';', '\t', '|'):
            cnt = sum(ln.count(d) for ln in sample_lines)
            if cnt > best_count:
                best_count = cnt
                best_delim = d
        delimiter = best_delim
    return [[c.strip() for c in row] for row in csv.reader(io.StringIO(text), delimiter=delimiter)]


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
    # Strip trailing time if present (e.g. '2026-01-31 00:00:00')
    s_date = s.split(' ')[0] if ' ' in s and any(ch in s.split(' ')[0] for ch in ('-', '/')) else s
    for fmt in (
        '%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%d.%m.%Y',
        '%d-%m-%y', '%d/%m/%y', '%Y/%m/%d',
        '%m/%d/%Y', '%d-%b-%Y', '%d-%b-%y', '%d %b %Y', '%d %B %Y',
    ):
        try:
            return datetime.strptime(s_date, fmt).date()
        except ValueError:
            continue
    return timezone.now().date()


class DealPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = 'page_size'
    max_page_size = 500


class DealViewSet(viewsets.ModelViewSet):
    queryset = Deal.objects.all().select_related('company_contact', 'buyer_contact', 'product', 'mill_order')
    serializer_class = DealSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = DealPagination
    search_fields = [
        'deal_number',
        'seller_name',
        'buyer_name',
        'product_name',
        'buyer_city',
        'company_contact__name',
        'company_contact__code',
        'buyer_contact__name',
        'buyer_contact__code',
        'buyer_contact__city',
        'product__name',
        'mill_order__order_number',
    ]

    def perform_destroy(self, instance):
        """
        Delete a Sauda Deal cleanly and roll back / recalculate linked records
        (PendingOrder, RecoveryRecord, PartyProductMapping, PartyProductTarget).
        """
        buyer_contact = instance.buyer_contact
        product = instance.product
        deal_date = instance.date
        deal_unit = instance.quantity_unit or 'BAG'

        with transaction.atomic():
            # Remove auto-generated PendingOrder and RecoveryRecord linked to this deal
            PendingOrder.objects.filter(deal=instance).delete()
            try:
                from recoveries.models import RecoveryRecord
                RecoveryRecord.objects.filter(deal=instance).delete()
            except Exception:
                pass

            instance.delete()

            # Recalculate PartyProductMapping and PartyProductTarget if linked
            if buyer_contact and product:
                remaining_deals = Deal.objects.filter(
                    buyer_contact=buyer_contact,
                    product=product,
                ).order_by('date', 'id')

                if remaining_deals.exists():
                    first_d = remaining_deals.first()
                    last_d = remaining_deals.last()
                    agg = remaining_deals.aggregate(total_qty=Sum('quantity'), cnt=Count('id'))
                    PartyProductMapping.objects.filter(
                        buyer_contact=buyer_contact,
                        product=product,
                    ).update(
                        first_deal_date=first_d.date,
                        last_deal_date=last_d.date,
                        last_rate=last_d.rate,
                        last_rate_unit=last_d.rate_unit,
                        total_deals_count=agg['cnt'] or 0,
                        total_quantity=agg['total_qty'] or 0,
                    )
                else:
                    PartyProductMapping.objects.filter(
                        buyer_contact=buyer_contact,
                        product=product,
                    ).delete()

                if deal_date:
                    month_key = deal_date.strftime('%Y-%m') if hasattr(deal_date, 'strftime') else str(deal_date)[:7]
                    month_actual = Deal.objects.filter(
                        buyer_contact=buyer_contact,
                        product=product,
                        quantity_unit=deal_unit,
                        date__year=deal_date.year,
                        date__month=deal_date.month,
                    ).aggregate(Sum('quantity'))['quantity__sum'] or 0

                    PartyProductTarget.objects.filter(
                        buyer_contact=buyer_contact,
                        product=product,
                        month_str=month_key,
                        target_unit=deal_unit,
                    ).update(actual_quantity=Decimal(str(month_actual)))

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
            qs = qs.filter(
                Q(status=status_val)
                | Q(delivery_status=status_val)
                | Q(delivery_payment_status=status_val)
            )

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
        """Import Sauda deals from uploaded .xlsx, .xls, .csv, or .tsv file (flexible column mapping)."""
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'error': 'Please upload an Excel (.xlsx/.xls) or CSV (.csv) file.'}, status=status.HTTP_400_BAD_REQUEST)

        filename = (uploaded_file.name or '').lower()
        raw_bytes = uploaded_file.read()

        try:
            rows = _parse_spreadsheet_bytes(filename, raw_bytes)
        except Exception as exc:
            return Response({'error': f'Failed to read file: {exc}'}, status=status.HTTP_400_BAD_REQUEST)

        if len(rows) < 2:
            return Response({'error': 'File has no data rows to import.'}, status=status.HTTP_400_BAD_REQUEST)

        def norm_hdr(val):
            return re.sub(r'[\s._\-/]+', ' ', str(val or '').strip().lower()).strip()

        header_keywords = {
            'date', 'તારીખ', 'seller', 'mill', 'company', 'supplier', 'buyer', 'party',
            'product', 'item', 'commodity', 'bags', 'bag', 'qty', 'quantity', 'rate',
            'sel rt', 'price', 'city', 'station', 'vatav', 'status',
        }

        header_idx = 0
        best_score = -1
        for i, r in enumerate(rows[:15]):
            normed = [norm_hdr(c) for c in r]
            score = sum(1 for h in normed if h and any(kw in h for kw in header_keywords))
            if score > best_score:
                best_score = score
                header_idx = i

        if best_score < 2:
            header_idx = 0

        headers = [norm_hdr(h) for h in rows[header_idx]]
        data_rows = rows[header_idx + 1:]

        def find_col(exact_cands, partial_cands=None, fallback_idx=None, exclude=None):
            excluded = set(exclude or [])
            for cand in exact_cands:
                for idx, h in enumerate(headers):
                    if idx not in excluded and h == cand:
                        return idx
            for cand in (partial_cands or exact_cands):
                for idx, h in enumerate(headers):
                    if idx not in excluded and cand in h:
                        return idx
            return fallback_idx

        idx_date = find_col(['date', 'sauda date', 'deal date', 'order date', 'dt', 'તારીખ'], ['date', 'તારીખ'], 0)
        idx_mill = find_col(
            ['seller name', 'seller', 'mill name', 'mill', 'company name', 'company', 'supplier', 'vendor', 'સપ્લાયર', 'મિલ'],
            ['mill', 'company', 'seller', 'supplier', 'સપ્લાયર', 'મિલ'],
            1,
        )
        idx_buyer = find_col(
            ['buyer name', 'buyer', 'buyer party', 'buyer party name', 'party name', 'party', 'customer', 'purchaser', 'વેપારી', 'બાયર'],
            ['buyer', 'party', 'customer', 'વેપારી', 'બાયર'],
            2,
        )

        # Handle multiple 'City' columns (e.g. Seller City + Buyer City)
        city_cols = [idx for idx, h in enumerate(headers) if any(k in h for k in ('city', 'station', 'શહેર'))]
        idx_buyer_city = find_col(['buyer city', 'buyer station', 'destination'], [])
        idx_seller_city = find_col(['seller city', 'mill city', 'origin'], [])
        if idx_buyer_city is None:
            if len(city_cols) >= 2 and idx_buyer is not None:
                after_buyer = [c for c in city_cols if c > idx_buyer]
                idx_buyer_city = after_buyer[0] if after_buyer else city_cols[-1]
                before_buyer = [c for c in city_cols if c < idx_buyer]
                if idx_seller_city is None and before_buyer:
                    idx_seller_city = before_buyer[0]
            elif len(city_cols) == 1:
                idx_buyer_city = city_cols[0]

        idx_prod = find_col(
            ['product name', 'product', 'item name', 'item', 'commodity', 'goods', 'પ્રોડક્ટ'],
            ['product', 'item', 'commodity', 'પ્રોડક્ટ'],
            4,
        )
        idx_bags = find_col(['bags', 'bag', 'no of bags', 'pcs'], ['bags'])
        idx_qty = find_col(['quantity', 'qty', 'weight', 'wt', 'જથ્થો'], ['quantity', 'qty', 'જથ્થો'], 5 if idx_bags is None else None)
        idx_pkg = find_col(['pkg', 'packing', 'pack', 'kg bag', 'packing size'], ['pkg'])
        idx_qunit = find_col(['qty unit', 'quantity unit', 'sel per', 'unit', 'uom'], ['qty unit', 'quantity unit', 'sel per', 'unit'])
        idx_runit = find_col(['rate unit', 'rt unit', 'per'], ['rate unit', 'rt unit'])

        rate_exclude = {i for i in (idx_runit, idx_qunit) if i is not None}
        # Avoid matching 'buy rt' (brokerage) when looking for deal rate
        for i, h in enumerate(headers):
            if h in ('buy rt', 'sauda rt', 'brk amt'):
                rate_exclude.add(i)
        idx_rate = find_col(
            ['rate', 'sel rt', 'sell rate', 'sale rate', 'sauda rate', 'deal rate', 'price', 'bhav', 'ભાવ'],
            ['sel rt', 'sell rate', 'sale rate', 'sauda rate', 'deal rate', 'rate', 'price', 'bhav', 'ભાવ'],
            7,
            exclude=rate_exclude,
        )
        idx_vatav = find_col(['vatav', 'vatav %', 'vatav percent', 'discount', 'વટાવ'], ['vatav', 'વટાવ'])
        idx_status = find_col(['status', 'delivery status', 'delivery', 'સ્થિતિ'], ['status', 'delivery', 'સ્થિતિ'])
        idx_brand = find_col(['brand', 'packaging', 'packing type'], ['brand', 'packaging'])
        idx_note = find_col(['note', 'notes', 'remark', 'remarks'], ['note', 'remark'])
        idx_sel_brk = find_col(['buy rt', 'seller brokerage'], [])
        idx_buy_brk = find_col(['brk amt', 'buyer brokerage'], [])
        idx_total_brk = find_col(['sauda rt', 'total brokerage', 'brokerage'], [])

        # Preload Contacts & Products in memory for fast bulk import
        mill_cache = {}
        buyer_cache = {}
        any_contact_cache = {}
        for c in Contact.objects.all():
            key = c.name.strip().lower()
            any_contact_cache.setdefault(key, c)
            if c.party_type == 'COMPANY_MILL':
                mill_cache.setdefault(key, c)
            elif c.party_type == 'BUYER':
                buyer_cache.setdefault(key, c)

        product_cache = {p.name.strip().lower(): p for p in Product.objects.all()}

        # Precompute sequential deal_number prefix
        date_prefix = timezone.now().strftime('%Y%m%d')
        last_deal = Deal.objects.filter(deal_number__startswith=f'SD-{date_prefix}').order_by('-deal_number').first()
        if last_deal and last_deal.deal_number:
            try:
                next_seq = int(last_deal.deal_number.split('-')[-1]) + 1
            except Exception:
                next_seq = Deal.objects.filter(deal_number__startswith=f'SD-{date_prefix}').count() + 1
        else:
            next_seq = 1

        def clean_num(s):
            return re.sub(r'[^\d.\-]', '', str(s or '').replace(',', ''))

        summary_markers = {'grand total', 'total', 'sub total', 'subtotal', 'page total'}
        created_count = 0
        skipped_count = 0
        errors = []

        with transaction.atomic():
            for offset, row in enumerate(data_rows):
                row_num = header_idx + 2 + offset
                if not any(str(c).strip() for c in row):
                    continue

                def cell(idx, default=''):
                    if idx is None or idx >= len(row):
                        return default
                    return str(row[idx]).strip()

                first_cell_lower = cell(0).lower()
                if first_cell_lower in summary_markers:
                    skipped_count += 1
                    continue

                mill_name = cell(idx_mill)
                buyer_name = cell(idx_buyer)
                prod_name = cell(idx_prod)

                if not mill_name and not buyer_name and not prod_name:
                    skipped_count += 1
                    continue

                if not mill_name or not buyer_name or not prod_name:
                    errors.append(f"Row {row_num}: Missing Mill, Buyer, or Product name.")
                    continue

                if (
                    mill_name.lower() in summary_markers
                    or buyer_name.lower() in summary_markers
                    or prod_name.lower() in summary_markers
                ):
                    skipped_count += 1
                    continue

                sel_per_raw = cell(idx_qunit, '').upper()
                bags_raw = cell(idx_bags, '')
                qty_raw = cell(idx_qty, '')

                # Choose Bags vs Qty intelligently
                if idx_bags is not None and bags_raw and sel_per_raw not in ('QTY', 'MAN', 'મણ'):
                    chosen_qty_raw = bags_raw
                elif qty_raw:
                    chosen_qty_raw = qty_raw
                else:
                    chosen_qty_raw = bags_raw or '0'

                rate_raw = cell(idx_rate, '0')
                vatav_raw = cell(idx_vatav, '0')

                try:
                    qty_val = int(round(float(clean_num(chosen_qty_raw) or 0)))
                    rate_val = Decimal(clean_num(rate_raw) or '0')
                    vatav_val = Decimal(clean_num(vatav_raw) or '0')
                except (ValueError, InvalidOperation):
                    errors.append(f"Row {row_num}: Invalid numeric value for quantity/rate/vatav.")
                    continue

                if qty_val <= 0:
                    errors.append(f"Row {row_num}: Quantity must be greater than 0.")
                    continue

                deal_date = _parse_deal_date(cell(idx_date))
                q_unit = 'MAN' if sel_per_raw in ('MAN', 'મણ') else 'BAG'
                r_unit_raw = cell(idx_runit, '').upper() if idx_runit is not None else sel_per_raw
                r_unit = 'MAN' if r_unit_raw in ('MAN', 'મણ') else ('BAG' if r_unit_raw else q_unit)
                buyer_city_val = cell(idx_buyer_city)
                seller_city_val = cell(idx_seller_city)
                status_raw = cell(idx_status, 'Pending')
                dp_status = 'Done' if status_raw.lower() in ('done', 'completed', 'delivered', 'પૂર્ણ') else 'Pending'

                # Match or create Mill Contact (cached)
                mill_key = mill_name.lower()
                mill_contact = mill_cache.get(mill_key) or any_contact_cache.get(mill_key)
                if not mill_contact:
                    mill_contact = Contact.objects.create(
                        name=mill_name,
                        party_type='COMPANY_MILL',
                        city=seller_city_val,
                    )
                    mill_cache[mill_key] = mill_contact
                    any_contact_cache[mill_key] = mill_contact

                # Match or create Buyer Contact (cached)
                buyer_key = buyer_name.lower()
                buyer_contact = buyer_cache.get(buyer_key) or any_contact_cache.get(buyer_key)
                if not buyer_contact:
                    buyer_contact = Contact.objects.create(
                        name=buyer_name,
                        party_type='BUYER',
                        city=buyer_city_val,
                    )
                    buyer_cache[buyer_key] = buyer_contact
                    any_contact_cache[buyer_key] = buyer_contact

                # Match or create Product (cached)
                prod_key = prod_name.lower()
                product = product_cache.get(prod_key)
                if not product:
                    product = Product.objects.create(name=prod_name, is_active=True)
                    product_cache[prod_key] = product

                pkg_val = cell(idx_pkg)
                brand_val = cell(idx_brand)
                if pkg_val and brand_val:
                    packaging_val = f"{pkg_val} kg ({brand_val})"
                elif pkg_val:
                    packaging_val = f"{pkg_val} kg Bag"
                elif brand_val:
                    packaging_val = brand_val
                else:
                    packaging_val = product.packaging_type or '50 kg Bag'

                # Optional brokerage fields from Excel
                brk_total = Decimal('0.00')
                brk_rate = Decimal('5.00')
                brk_from = 'SELLER'
                try:
                    t_brk_str = clean_num(cell(idx_total_brk))
                    s_brk_str = clean_num(cell(idx_sel_brk))
                    b_brk_str = clean_num(cell(idx_buy_brk))
                    if t_brk_str:
                        brk_total = Decimal(t_brk_str)
                    if s_brk_str and b_brk_str and Decimal(b_brk_str) > 0:
                        brk_from = 'BOTH'
                        brk_rate = Decimal(s_brk_str) + Decimal(b_brk_str)
                    elif s_brk_str:
                        brk_rate = Decimal(s_brk_str)
                except (ValueError, InvalidOperation):
                    pass

                gross_amt = (Decimal(qty_val) * rate_val) if q_unit == r_unit else None
                deal_number = f'SD-{date_prefix}-{next_seq:04d}'
                next_seq += 1

                Deal.objects.create(
                    deal_number=deal_number,
                    date=deal_date,
                    company_contact=mill_contact,
                    seller_name=mill_contact.name,
                    buyer_contact=buyer_contact,
                    buyer_name=buyer_contact.name,
                    buyer_city=buyer_city_val or buyer_contact.city or '',
                    product=product,
                    product_name=product.name,
                    packaging=packaging_val[:100],
                    quantity=qty_val,
                    quantity_unit=q_unit,
                    rate=rate_val,
                    rate_unit=r_unit,
                    vatav_type=product.vatav_type or 'PERCENT',
                    vatav_percent=vatav_val,
                    gross_amount=gross_amt,
                    brokerage_rate=brk_rate,
                    brokerage_from=brk_from,
                    brokerage_total=brk_total,
                    delivery_payment_status=dp_status,
                    delivery_status=dp_status,
                    payment_status=dp_status,
                    status='COMPLETED' if dp_status == 'Done' else 'BOOKED',
                    notes=cell(idx_note),
                )
                created_count += 1

        return Response({
            'success': True,
            'imported_count': created_count,
            'skipped_count': skipped_count,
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
