from rest_framework import views, permissions, status
from rest_framework.response import Response
from django.db import transaction
from django.utils import timezone
from decimal import Decimal
import hashlib
import os

from .models import UploadedStatement, PartyAlias
from .pdf_parser import extract_pdf_data
from sellers.models import Seller
from buyers.models import Buyer
from products.models import Product, Category
from contacts.models import Contact
from deals.models import Deal, PendingOrder
from recoveries.models import RecoveryRecord, PaymentReceipt, PartyFollowUp
from .pending_order_parser import extract_and_compare_pending_orders, match_contact


def match_party(raw_name, city=""):
    """
    3-tier party resolver:
    1. Check PartyAlias table (remembered mappings) -> Contact or Buyer
    2. Check Contact master (party_type='BUYER' or any contact)
    3. Check legacy Buyer table
    Returns (matched_contact_or_buyer, confidence)
    """
    if not raw_name:
        return None, 0.0

    clean_raw = raw_name.strip()

    # Tier 1: Check saved alias
    alias = PartyAlias.objects.filter(raw_name__iexact=clean_raw).select_related('contact', 'buyer').first()
    if alias:
        if alias.contact:
            return alias.contact, 1.0
        if alias.buyer:
            return alias.buyer, 1.0

    # Tier 2: Check Contact master (primary source of truth)
    exact_contact = Contact.objects.filter(name__iexact=clean_raw).first()
    if exact_contact:
        return exact_contact, 0.98

    # Tier 3: Check legacy Buyer table
    exact_buyer = Buyer.objects.filter(company_name__iexact=clean_raw).first()
    if exact_buyer:
        return exact_buyer, 0.95

    # If city is combined, try stripping city
    if city and clean_raw.lower().endswith(city.lower()):
        stripped = clean_raw[:-len(city)].strip()
        exact_stripped_contact = Contact.objects.filter(name__iexact=stripped).first()
        if exact_stripped_contact:
            return exact_stripped_contact, 0.92
        exact_stripped_buyer = Buyer.objects.filter(company_name__iexact=stripped).first()
        if exact_stripped_buyer:
            return exact_stripped_buyer, 0.90

    # Tier 4: Substring / partial match on Contact
    lower_raw = clean_raw.lower()
    for contact in Contact.objects.filter(party_type='BUYER'):
        c_name = contact.name.lower()
        if c_name == lower_raw:
            return contact, 0.98
        if c_name in lower_raw or lower_raw in c_name:
            return contact, 0.80

    for buyer in Buyer.objects.all():
        b_name = buyer.company_name.lower()
        if b_name == lower_raw:
            return buyer, 0.95
        if b_name in lower_raw or lower_raw in b_name:
            return buyer, 0.75

    return None, 0.0


class UploadAndExtractStatementView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        uploaded_file = request.FILES.get('file')
        raw_ocr_text = request.data.get('ocr_text', '').strip()
        seller_id = request.data.get('seller_id')
        company_contact_id = request.data.get('company_contact_id')

        if not uploaded_file and not raw_ocr_text:
            return Response({'error': 'No file or statement text was provided.'}, status=status.HTTP_400_BAD_REQUEST)

        if uploaded_file and not uploaded_file.name.lower().endswith('.pdf'):
            return Response({'error': 'Only PDF files are supported.'}, status=status.HTTP_400_BAD_REQUEST)

        # Compute SHA-256 hash
        if uploaded_file:
            file_bytes = uploaded_file.read()
            uploaded_file.seek(0)
            file_hash = hashlib.sha256(file_bytes).hexdigest()
            filename = uploaded_file.name
            file_size = uploaded_file.size
        else:
            file_hash = hashlib.sha256(raw_ocr_text.encode('utf-8')).hexdigest()
            filename = f"Statement_Text_{timezone.now().strftime('%Y%m%d_%H%M%S')}.txt"
            file_size = len(raw_ocr_text)

        # Check for duplicate previously uploaded file
        existing = UploadedStatement.objects.filter(file_hash=file_hash).first()
        is_duplicate = False
        duplicate_msg = ''
        if existing:
            is_duplicate = True
            duplicate_msg = f"Notice: This exact file was already uploaded on {existing.uploaded_at.strftime('%d-%m-%Y')} as '{existing.filename}' (Status: {existing.status})."

        company_contact = None
        if company_contact_id:
            company_contact = Contact.objects.filter(id=company_contact_id).first()

        seller = None
        if seller_id:
            try:
                seller = Seller.objects.get(id=seller_id)
            except Seller.DoesNotExist:
                pass

        statement = UploadedStatement.objects.create(
            seller=seller,
            seller_name=seller.company_name if seller else (company_contact.name if company_contact else ''),
            company_contact=company_contact,
            company_name=company_contact.name if company_contact else (seller.company_name if seller else ''),
            file=uploaded_file if uploaded_file else None,
            filename=filename,
            file_size=file_size,
            file_hash=file_hash,
            status=UploadedStatement.STATUS_PENDING
        )

        try:
            target_source = statement.file.path if statement.file else raw_ocr_text
            result = extract_pdf_data(target_source)
            raw_records = result.get('records', [])
            statement.raw_text = result.get('raw_text', '')
            statement.error_details = result.get('debug_info', '')
            stmt_type = result.get('statement_type', 'GENERAL')
            statement.statement_type = stmt_type

            # Check if company detected in PDF (only override if user didn't explicitly select a company)
            detected_company_name = result.get('detected_company', '').strip()
            if detected_company_name and not company_contact:
                statement.company_name = detected_company_name
                matched_comp = Contact.objects.filter(party_type='COMPANY_MILL', name__iexact=detected_company_name).first()
                if not matched_comp:
                    for c in Contact.objects.filter(party_type='COMPANY_MILL'):
                        if c.name.lower() in detected_company_name.lower() or detected_company_name.lower() in c.name.lower():
                            matched_comp = c
                            break
                if matched_comp:
                    company_contact = matched_comp
                    statement.company_contact = company_contact

            if detected_company_name and not seller and not company_contact:
                matched_seller = Seller.objects.filter(company_name__iexact=detected_company_name).first()
                if not matched_seller:
                    for s in Seller.objects.all():
                        if s.company_name.lower() in detected_company_name.lower() or detected_company_name.lower() in s.company_name.lower():
                            matched_seller = s
                            break
                if not matched_seller:
                    matched_seller = Seller.objects.create(
                        company_name=detected_company_name,
                        address='Extracted from statement header',
                        phone='9999999999',
                        whatsapp='9999999999',
                        email='office@' + detected_company_name.lower().replace(' ', '').replace('.', '')[:12] + '.com'
                    )
                seller = matched_seller
                statement.seller = seller
                statement.seller_name = seller.company_name

            # Run party matching on every record
            enriched_records = []
            for r in raw_records:
                buyer_str = str(r.get('buyer_name', '')).strip()
                city_str = str(r.get('city', '')).strip()
                matched, conf = match_party(buyer_str, city_str)
                r_copy = dict(r)
                if isinstance(matched, Contact):
                    r_copy['matched_contact_id'] = matched.id
                    r_copy['matched_buyer_id'] = matched.id
                    r_copy['matched_buyer_name'] = matched.name
                    r_copy['contact_code'] = matched.code
                    r_copy['is_new_party'] = False
                elif matched:
                    r_copy['matched_contact_id'] = None
                    r_copy['matched_buyer_id'] = matched.id
                    r_copy['matched_buyer_name'] = getattr(matched, 'company_name', getattr(matched, 'name', ''))
                    r_copy['contact_code'] = ''
                    r_copy['is_new_party'] = False
                else:
                    r_copy['matched_contact_id'] = None
                    r_copy['matched_buyer_id'] = None
                    r_copy['matched_buyer_name'] = ''
                    r_copy['contact_code'] = ''
                    r_copy['is_new_party'] = True
                r_copy['match_confidence'] = conf
                enriched_records.append(r_copy)

            statement.extracted_data = enriched_records
            statement.status = UploadedStatement.STATUS_EXTRACTED
            summary_info = {
                'records_count': len(enriched_records),
                'total_amount': float(result.get('total_amount', 0.0)),
                'printed_grand_total': float(result.get('printed_grand_total', 0.0)),
                'statement_type': stmt_type,
                'detected_company': detected_company_name,
                'is_duplicate': is_duplicate,
                'duplicate_notice': duplicate_msg
            }
            statement.summary = summary_info
            statement.save()

            return Response({
                'success': True,
                'statement_id': statement.id,
                'file_hash': file_hash,
                'is_duplicate': is_duplicate,
                'duplicate_notice': duplicate_msg,
                'seller_id': seller.id if seller else None,
                'company_contact_id': company_contact.id if company_contact else None,
                'seller_name': company_contact.name if company_contact else (seller.company_name if seller else detected_company_name),
                'detected_company': detected_company_name,
                'statement_type': stmt_type,
                'columns': result.get('columns', []),
                'filename': statement.filename,
                'records_count': len(enriched_records),
                'total_amount': float(result.get('total_amount', 0.0)),
                'printed_grand_total': float(result.get('printed_grand_total', 0.0)),
                'records': enriched_records,
                'raw_text': result.get('raw_text', ''),
                'message': f"Successfully extracted {len(enriched_records)} records from {statement.filename}."
            })
        except Exception as e:
            statement.status = UploadedStatement.STATUS_FAILED
            statement.error_details = str(e)
            statement.save()
            return Response({
                'success': False,
                'error': f"PDF Extraction Error: {str(e)}",
                'statement_id': statement.id
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class SaveVerifiedRecordsView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            statement = UploadedStatement.objects.get(pk=pk)
        except UploadedStatement.DoesNotExist:
            return Response({'error': 'Statement record not found'}, status=status.HTTP_404_NOT_FOUND)

        records = request.data.get('records', [])
        if not records:
            return Response({'error': 'No records provided to save'}, status=status.HTTP_400_BAD_REQUEST)

        save_target = request.data.get('target', 'AUTO')  # 'DEALS', 'RECOVERIES', or 'AUTO'
        target_seller_id = request.data.get('seller_id')
        target_company_contact_id = request.data.get('company_contact_id')
        seller = None
        if target_seller_id:
            try:
                seller = Seller.objects.get(id=target_seller_id)
            except Seller.DoesNotExist:
                pass
        if not seller:
            seller = statement.seller

        company_contact = statement.company_contact
        if not company_contact and target_company_contact_id:
            company_contact = Contact.objects.filter(id=target_company_contact_id).first()
        if not company_contact and target_seller_id:
            company_contact = Contact.objects.filter(id=target_seller_id, party_type='COMPANY_MILL').first()

        seller_name = company_contact.name if company_contact else (seller.company_name if seller else (statement.seller_name or statement.company_name or 'Jalaram Mill Partner'))

        # Auto-create fallback category
        default_cat, _ = Category.objects.get_or_create(name='Cattle Feed / પશુ આહાર')

        saved_deals = 0
        saved_recoveries = 0
        skipped = 0

        with transaction.atomic():
            for row in records:
                bill_no = str(row.get('bill_number', '')).strip()
                raw_buyer_str = str(row.get('buyer_name', '')).strip()
                buyer_id = row.get('buyer_id') or row.get('matched_buyer_id')
                city = str(row.get('city', '')).strip()
                bill_date = row.get('bill_date')
                if not bill_date or not str(bill_date).strip():
                    bill_date = timezone.localdate()
                item_desc = str(row.get('item_desc', '')).strip() or 'Cotton Cake / Cattle Feed'
                qty = int(Decimal(str(row.get('qty', 0) or 0)))
                rate = Decimal(str(row.get('rate', 0) or 0))
                amount = Decimal(str(row.get('pending_amount', 0) or row.get('billed_amount', 0) or 0))

                if not bill_no or not raw_buyer_str:
                    continue

                # 1. Resolve Contact (primary) and Buyer (fallback)
                contact_obj = None
                contact_id = row.get('contact_id') or row.get('matched_contact_id')
                if contact_id:
                    contact_obj = Contact.objects.filter(id=contact_id).first()
                if not contact_obj and buyer_id:
                    contact_obj = Contact.objects.filter(id=buyer_id).first()
                if not contact_obj:
                    alias = PartyAlias.objects.filter(raw_name__iexact=raw_buyer_str).select_related('contact').first()
                    if alias and alias.contact:
                        contact_obj = alias.contact
                if not contact_obj:
                    contact_obj = Contact.objects.filter(name__iexact=raw_buyer_str).first()
                if not contact_obj:
                    # Auto-create Contact in Contact Master
                    contact_obj = Contact.objects.create(
                        code=Contact.get_next_code(),
                        party_type='BUYER',
                        name=raw_buyer_str,
                        city=city or 'Gujarat',
                        mobile_1='9898000000'
                    )

                # 2. Save alias mapping so subsequent imports recognize this name
                PartyAlias.objects.get_or_create(
                    raw_name=raw_buyer_str,
                    defaults={'contact': contact_obj}
                )

                buyer_obj = Buyer.objects.filter(company_name__iexact=raw_buyer_str).first()
                b_name = contact_obj.name if contact_obj else (buyer_obj.company_name if buyer_obj else raw_buyer_str)
                b_city = (contact_obj.city if contact_obj else (buyer_obj.address if buyer_obj else '')) or city
                b_phone = (contact_obj.mobile_1 or contact_obj.phone_office_1) if contact_obj else (buyer_obj.whatsapp or buyer_obj.phone if buyer_obj else '9898000000')
                b_credit = int(row.get('due_days') or getattr(contact_obj, 'credit_days', 15) or (buyer_obj.credit_days if buyer_obj else 15) or 15)

                # Determine target: Sauda deals or recovery bills
                stmt_type = statement.statement_type
                if save_target == 'DEALS' or (save_target == 'AUTO' and stmt_type == 'SAUDA_REGISTER'):
                    # Save as Sauda Deal
                    if Deal.objects.filter(deal_number=bill_no).exists():
                        skipped += 1
                        continue

                    # Product lookup or auto-creation
                    prod_obj = Product.objects.filter(name__iexact=item_desc).first()
                    if not prod_obj:
                        prod_obj = Product.objects.create(
                            name=item_desc,
                            category=default_cat,
                            seller=seller,
                            packaging=str(row.get('pkg', '50 kg Bag')),
                            price=rate if rate > 0 else Decimal('1500.00'),
                            price_unit='Per Bag'
                        )

                    Deal.objects.create(
                        statement=statement,
                        deal_number=bill_no,
                        date=bill_date,
                        seller=seller,
                        seller_name=seller_name,
                        buyer=buyer_obj,
                        buyer_name=b_name,
                        buyer_city=b_city,
                        product=prod_obj,
                        product_name=item_desc,
                        packaging=str(row.get('pkg', '50 kg Bag')),
                        quantity=qty,
                        rate=rate,
                        rate_unit='Per Bag',
                        gross_amount=amount,
                        brokerage_type='PER_UNIT',
                        brokerage_rate=Decimal('5.00'),
                        brokerage_from='SELLER',
                        brokerage_total=Decimal(qty) * Decimal('5.00'),
                        status='BOOKED',
                        delivery_terms=b_city or 'Gujarat Station',
                        notes='Imported from PDF Statement: ' + statement.filename
                    )
                    saved_deals += 1

                    # Also create corresponding recovery record linked to statement
                    dup_rec = RecoveryRecord.objects.filter(bill_number=bill_no)
                    if seller:
                        dup_rec = dup_rec.filter(seller=seller)
                    elif company_contact:
                        dup_rec = dup_rec.filter(company_contact=company_contact)

                    if not dup_rec.exists():
                        RecoveryRecord.objects.create(
                            statement=statement,
                            seller=seller,
                            seller_name=seller_name,
                            company_contact=company_contact,
                            buyer=buyer_obj,
                            buyer_contact=contact_obj,
                            buyer_name=b_name,
                            buyer_city=b_city,
                            buyer_phone=b_phone,
                            bill_number=bill_no,
                            bill_date=bill_date,
                            due_days=b_credit,
                            billed_amount=amount,
                            balance_amount=amount,
                            status='PENDING',
                            notes=item_desc
                        )
                        saved_recoveries += 1

                else:
                    # Save as Recovery Record with duplicate check
                    dup_rec = RecoveryRecord.objects.filter(bill_number=bill_no)
                    if seller:
                        dup_rec = dup_rec.filter(seller=seller)
                    elif company_contact:
                        dup_rec = dup_rec.filter(company_contact=company_contact)

                    if dup_rec.exists():
                        skipped += 1
                        continue

                    due_days = b_credit
                    billed_amt = Decimal(str(row.get('billed_amount') or amount))
                    paid_amt = Decimal(str(row.get('paid_amount', 0) or 0))
                    due_date_val = row.get('due_date')
                    if not due_date_val or not str(due_date_val).strip():
                        due_date_val = None

                    if amount <= 0 and paid_amt > 0:
                        rec_status = 'PAID'
                    elif paid_amt > 0 and amount < billed_amt:
                        rec_status = 'PARTIAL'
                    else:
                        rec_status = 'PENDING'

                    # Preserve any persistent PartyFollowUp date & notes across PDF replacements
                    active_fu = None
                    if contact_obj:
                        active_fu = PartyFollowUp.objects.filter(is_active=True, buyer_contact=contact_obj).first()
                    if not active_fu and buyer_obj:
                        active_fu = PartyFollowUp.objects.filter(is_active=True, buyer=buyer_obj).first()
                    if not active_fu and b_name:
                        active_fu = PartyFollowUp.objects.filter(is_active=True, party_name__iexact=b_name).first()

                    rec_obj = RecoveryRecord.objects.create(
                        statement=statement,
                        seller=seller,
                        seller_name=seller_name,
                        company_contact=company_contact,
                        buyer=buyer_obj,
                        buyer_contact=contact_obj,
                        buyer_name=b_name,
                        buyer_city=b_city,
                        buyer_phone=b_phone,
                        bill_number=bill_no,
                        bill_date=bill_date,
                        due_days=due_days,
                        due_date=due_date_val,
                        billed_amount=billed_amt,
                        balance_amount=amount,
                        status=rec_status,
                        notes=item_desc,
                        next_follow_up_date=active_fu.next_follow_up_date if active_fu else None,
                        follow_up_notes=active_fu.follow_up_notes if active_fu else '',
                    )

                    if paid_amt > 0:
                        PaymentReceipt.objects.create(
                            recovery=rec_obj,
                            amount=paid_amt,
                            payment_date=bill_date or timezone.localdate(),
                            payment_mode='ADJUSTMENT',
                            notes='Initial payment recorded from statement'
                        )

                    saved_recoveries += 1

            statement.status = UploadedStatement.STATUS_SAVED
            statement.save()

        msg = f"Successfully imported: {saved_deals} Sauda Deals, {saved_recoveries} Recovery Bills. ({skipped} skipped duplicates)."
        return Response({
            'success': True,
            'saved_deals': saved_deals,
            'saved_recoveries': saved_recoveries,
            'skipped': skipped,
            'message': msg
        })


class RollbackStatementView(views.APIView):
    """
    1-Click Rollback: Deletes Recovery Bills imported from this statement EXCEPT
    records/parties that have a scheduled follow-up payment date, and marks
    the statement status as ROLLED_BACK.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            statement = UploadedStatement.objects.get(pk=pk)
        except UploadedStatement.DoesNotExist:
            return Response({'error': 'Statement not found'}, status=status.HTTP_404_NOT_FOUND)

        with transaction.atomic():
            deals_deleted = statement.deals.all().delete()[0]

            # Keep recovery records that have a scheduled follow-up date (or active PartyFollowUp)
            active_fu_contact_ids = set(
                PartyFollowUp.objects.filter(is_active=True, buyer_contact_id__isnull=False)
                .values_list('buyer_contact_id', flat=True)
            )
            active_fu_names = {
                n.strip().lower()
                for n in PartyFollowUp.objects.filter(is_active=True).values_list('party_name', flat=True)
                if n
            }

            recoveries_deleted = 0
            kept_followups = 0
            for rec in statement.recovery_records.all():
                has_followup = bool(
                    rec.next_follow_up_date
                    or (rec.buyer_contact_id and rec.buyer_contact_id in active_fu_contact_ids)
                    or (rec.buyer_name and rec.buyer_name.strip().lower() in active_fu_names)
                )
                if has_followup:
                    rec.statement = None
                    rec.save(update_fields=['statement'])
                    kept_followups += 1
                else:
                    rec.delete()
                    recoveries_deleted += 1

            statement.status = UploadedStatement.STATUS_ROLLED_BACK
            statement.save()

        return Response({
            'success': True,
            'message': f"Statement '{statement.filename}' removed. Deleted {recoveries_deleted} old bills; kept {kept_followups} follow-up entries.",
            'deals_deleted': deals_deleted,
            'recoveries_deleted': recoveries_deleted,
            'kept_followups': kept_followups,
        })


class PartyAliasView(views.APIView):
    """
    Endpoint to view and create party alias mappings.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        aliases = PartyAlias.objects.select_related('buyer', 'seller').all()[:100]
        data = [{
            'id': a.id,
            'raw_name': a.raw_name,
            'buyer_id': a.buyer.id if a.buyer else None,
            'buyer_name': a.buyer.company_name if a.buyer else '',
            'created_at': a.created_at
        } for a in aliases]
        return Response(data)

    def post(self, request):
        raw_name = request.data.get('raw_name', '').strip()
        buyer_id = request.data.get('buyer_id')

        if not raw_name or not buyer_id:
            return Response({'error': 'raw_name and buyer_id are required'}, status=status.HTTP_400_BAD_REQUEST)

        buyer = Buyer.objects.filter(id=buyer_id).first()
        if not buyer:
            return Response({'error': 'Buyer not found'}, status=status.HTTP_404_NOT_FOUND)

        alias, created = PartyAlias.objects.update_or_create(
            raw_name=raw_name,
            defaults={'buyer': buyer}
        )

        return Response({
            'success': True,
            'id': alias.id,
            'raw_name': alias.raw_name,
            'buyer_id': buyer.id,
            'buyer_name': buyer.company_name,
            'created': created
        })


class StatementListView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        statements = UploadedStatement.objects.all()
        company_contact_id = request.query_params.get('company_contact_id')
        exclude_type = request.query_params.get('exclude_type')
        if company_contact_id:
            statements = statements.filter(company_contact_id=company_contact_id)
        if exclude_type:
            statements = statements.exclude(statement_type=exclude_type)
        statements = statements[:50]
        data = [{
            'id': s.id,
            'filename': s.filename,
            'file_size': s.file_size,
            'file_hash': s.file_hash,
            'statement_type': s.statement_type,
            'company_contact_id': s.company_contact_id,
            'company_name': s.company_name or (s.company_contact.name if s.company_contact else s.seller_name),
            'report_date': s.report_date.strftime('%Y-%m-%d') if hasattr(s.report_date, 'strftime') else str(s.report_date),
            'status': s.status,
            'recovery_count': s.recovery_records.count(),
            'uploaded_at': s.uploaded_at,
            'summary': s.summary
        } for s in statements]
        return Response(data)


class UploadAndExtractPendingOrderView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        uploaded_file = request.FILES.get('file')
        raw_ocr_text = request.data.get('ocr_text', '').strip()
        company_contact_id = request.data.get('company_contact_id')
        company_name = request.data.get('company_name', '').strip()
        report_date_str = request.data.get('report_date')

        if not uploaded_file and not raw_ocr_text:
            return Response({'error': 'Please provide either a PDF file or text content.'}, status=status.HTTP_400_BAD_REQUEST)

        company_contact = None
        if company_contact_id:
            company_contact = Contact.objects.filter(id=company_contact_id).first()
            if company_contact and not company_name:
                company_name = company_contact.name

        filename = uploaded_file.name if uploaded_file else f"Pending_Orders_{company_name or 'Mill'}.pdf"
        file_size = uploaded_file.size if uploaded_file else len(raw_ocr_text.encode('utf-8'))

        if uploaded_file:
            file_bytes = uploaded_file.read()
            uploaded_file.seek(0)
            file_hash = hashlib.sha256(file_bytes).hexdigest()
        else:
            file_hash = hashlib.sha256(raw_ocr_text.encode('utf-8')).hexdigest()

        # Check for duplicate
        existing = UploadedStatement.objects.filter(file_hash=file_hash, statement_type='PENDING_ORDER').first()
        is_duplicate = False
        duplicate_msg = ''
        if existing:
            is_duplicate = True
            duplicate_msg = f"Notice: This file was already uploaded on {existing.uploaded_at.strftime('%d-%m-%Y')} as '{existing.filename}'."

        from datetime import datetime as _dt
        parsed_report_date = timezone.now().date()
        if report_date_str:
            try:
                parsed_report_date = _dt.strptime(str(report_date_str).strip(), '%Y-%m-%d').date()
            except Exception:
                pass

        statement = UploadedStatement.objects.create(
            company_contact=company_contact,
            company_name=company_name or (company_contact.name if company_contact else ''),
            report_date=parsed_report_date,
            file=uploaded_file if uploaded_file else None,
            filename=filename,
            file_size=file_size,
            file_hash=file_hash,
            statement_type='PENDING_ORDER',
            status=UploadedStatement.STATUS_PENDING
        )

        try:
            target_source = statement.file.path if statement.file else raw_ocr_text
            extracted_rows, summary, comparison_data, raw_text = extract_and_compare_pending_orders(
                target_source,
                company_contact=company_contact,
                company_name=company_name,
                report_date=report_date_str,
                current_statement_id=statement.id
            )

            # Auto-detect company name from PDF text if user didn't specify one
            if not company_name and raw_text:
                upper_raw = raw_text.upper()
                if 'SHREE VIJAY OILS' in upper_raw:
                    company_name = 'SHREE VIJAY OILS'
                elif 'RADHESHYAM INDUSTRIES' in upper_raw:
                    company_name = 'RADHESHYAM INDUSTRIES'
                elif 'B.H.AGRI EXPORT' in upper_raw or 'B.H. AGRI' in upper_raw:
                    company_name = 'B.H.AGRI EXPORT'
                elif 'AKASH AGRO' in upper_raw:
                    company_name = 'AKASH AGRO INDUSTRIES LTD.'
                else:
                    for ln in [l.strip() for l in raw_text.splitlines()[:10] if l.strip()]:
                        if any(k in ln.upper() for k in ['INDUSTRIES', 'AGRO', 'FEED', 'FEEDS', 'LIMITED', 'LTD', 'OILS', 'ENTERPRISE']):
                            company_name = ln
                            break
                if not company_name:
                    company_name = 'Mill'

            # Auto-link or create COMPANY_MILL contact so it shows in dropdowns next time
            if company_name and company_name.lower() != 'mill' and not company_contact:
                company_contact = Contact.objects.filter(name__iexact=company_name, party_type='COMPANY_MILL').first()
                if not company_contact:
                    company_contact = Contact.objects.filter(name__iexact=company_name).first()
                if not company_contact:
                    company_contact = Contact.objects.create(name=company_name, party_type='COMPANY_MILL')

            statement.company_name = company_name or 'Mill'
            statement.company_contact = company_contact
            statement.extracted_data = extracted_rows
            statement.summary = summary
            statement.comparison_data = comparison_data
            statement.raw_text = raw_text[:50000] if raw_text else ''
            statement.status = UploadedStatement.STATUS_EXTRACTED
            statement.save()

            return Response({
                'success': True,
                'statement_id': statement.id,
                'filename': statement.filename,
                'company_name': statement.company_name,
                'company_contact_id': statement.company_contact_id,
                'report_date': statement.report_date.strftime('%Y-%m-%d'),
                'is_duplicate': is_duplicate,
                'duplicate_message': duplicate_msg,
                'records': extracted_rows,
                'summary': summary,
                'comparison': comparison_data,
                'status': statement.status
            })

        except Exception as e:
            statement.status = UploadedStatement.STATUS_FAILED
            statement.error_details = str(e)
            statement.save()
            return Response({
                'error': f"Failed to parse PDF: {str(e)}",
                'statement_id': statement.id
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ApprovePendingOrderReportView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        from datetime import datetime
        statement = UploadedStatement.objects.filter(id=pk).first()
        if not statement:
            return Response({'error': 'Statement not found'}, status=status.HTTP_404_NOT_FOUND)

        rows = request.data.get('records') or statement.extracted_data or []
        company_contact = statement.company_contact
        company_name = statement.company_name or (company_contact.name if company_contact else 'Mill')

        created_count = 0
        updated_count = 0

        for r in rows:
            party_name = str(r.get('party_name', '')).strip()
            if not party_name:
                continue

            order_date_str = r.get('date') or str(statement.report_date)
            try:
                order_date = datetime.strptime(order_date_str, '%Y-%m-%d').date()
            except Exception:
                order_date = statement.report_date

            contact_id = r.get('contact_id')
            buyer_contact = None
            if contact_id:
                buyer_contact = Contact.objects.filter(id=contact_id).first()

            product_id = r.get('product_id')
            product_obj = None
            if product_id:
                product_obj = Product.objects.filter(id=product_id).first()

            total_bag = Decimal(str(r.get('total_bag', 0)))
            dispatch_bag = Decimal(str(r.get('dispatch_bag', 0)))
            pending_bag = Decimal(str(r.get('pending_bag', 0)))
            rate = Decimal(str(r.get('rate', 0)))
            status_val = r.get('status', 'Pending')
            if pending_bag <= Decimal('0.00'):
                status_val = 'Completed'

            # Try to match existing PendingOrder
            existing_po = PendingOrder.objects.filter(
                company_name__iexact=company_name,
                party_name__iexact=party_name,
                order_date=order_date,
            ).first()

            if existing_po:
                existing_po.dispatch_quantity = dispatch_bag
                existing_po.pending_quantity = pending_bag
                existing_po.status = status_val
                if rate > 0:
                    existing_po.rate = rate
                if buyer_contact:
                    existing_po.buyer_contact = buyer_contact
                if product_obj:
                    existing_po.product = product_obj
                existing_po.statement = statement
                existing_po.save()
                updated_count += 1
            else:
                PendingOrder.objects.create(
                    company_contact=company_contact,
                    company_name=company_name,
                    buyer_contact=buyer_contact,
                    party_name=party_name,
                    city=r.get('city', ''),
                    product=product_obj,
                    product_name=r.get('product', 'MAIZE CAKE'),
                    broker=r.get('broker', 'JALARAM'),
                    order_date=order_date,
                    rate=rate,
                    rate_unit='BAG',
                    order_quantity=total_bag,
                    dispatch_quantity=dispatch_bag,
                    pending_quantity=pending_bag,
                    quantity_unit='BAG',
                    status=status_val,
                    statement=statement,
                )
                created_count += 1

        statement.status = UploadedStatement.STATUS_SAVED
        statement.save(update_fields=['status'])

        return Response({
            'success': True,
            'message': f"Approved & Synced: {created_count} orders created, {updated_count} existing orders updated.",
            'created_count': created_count,
            'updated_count': updated_count,
            'statement_status': statement.status
        })


class QuickAddContactFromStatementView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        party_name = request.data.get('party_name', '').strip()
        city = request.data.get('city', '').strip()
        phone = request.data.get('phone', '').strip()
        statement_id = request.data.get('statement_id')

        if not party_name:
            return Response({'error': 'Party name is required'}, status=status.HTTP_400_BAD_REQUEST)

        contact = Contact.objects.filter(name__iexact=party_name).first()
        created = False
        if not contact:
            new_code = Contact.get_next_code()
            contact = Contact.objects.create(
                code=new_code,
                name=party_name,
                party_type='BUYER',
                city=city,
                mobile_1=phone or '9999999999',
            )
            created = True

        PartyAlias.objects.update_or_create(
            raw_name=party_name,
            defaults={'contact': contact}
        )

        if statement_id:
            statement = UploadedStatement.objects.filter(id=statement_id).first()
            if statement and statement.extracted_data:
                updated_rows = []
                for row in statement.extracted_data:
                    if str(row.get('party_name', '')).strip().lower() == party_name.lower():
                        row['contact_id'] = contact.id
                        row['contact_code'] = contact.code
                        row['contact_name'] = contact.name
                        row['is_new_party'] = False
                        row['match_confidence'] = 1.0
                    updated_rows.append(row)
                statement.extracted_data = updated_rows
                statement.save(update_fields=['extracted_data'])

        return Response({
            'success': True,
            'created': created,
            'contact': {
                'id': contact.id,
                'code': contact.code,
                'name': contact.name,
                'city': contact.city,
            }
        })


class PendingOrderReportDetailView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        statement = UploadedStatement.objects.filter(id=pk).first()
        if not statement:
            return Response({'error': 'Statement not found'}, status=status.HTTP_404_NOT_FOUND)

        return Response({
            'id': statement.id,
            'filename': statement.filename,
            'company_name': statement.company_name or (statement.company_contact.name if statement.company_contact else statement.seller_name),
            'company_contact_id': statement.company_contact_id,
            'report_date': statement.report_date.strftime('%Y-%m-%d') if hasattr(statement.report_date, 'strftime') else str(statement.report_date),
            'status': statement.status,
            'uploaded_at': statement.uploaded_at,
            'records': statement.extracted_data,
            'summary': statement.summary,
            'comparison': statement.comparison_data,
        })

