from datetime import timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from contacts.models import Contact, ContactFollowUpLog, PartyProductFollowUp
from deals.models import Deal, MillOrder, PendingOrder, PartyProductMapping, PartyProductTarget
from products.models import Product
from recoveries.models import RecoveryRecord


class ContactDropdownFollowUpAndDealDeleteTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(
            email='admin@jalaram.test',
            name='Test Admin',
            password='password123',
            role='ADMIN',
            is_active=True,
        )
        self.client.force_authenticate(user=self.user)

        self.buyer = Contact.objects.create(
            code='7001',
            name='Patel Cattle Feed',
            party_type='BUYER',
            mobile_1='9898111222',
            city='Anand',
        )
        self.mill = Contact.objects.create(
            code='7002',
            name='Shree Vijay Oil Mill',
            party_type='COMPANY_MILL',
            mobile_1='9898333444',
            city='Kadi',
        )
        self.product = Product.objects.create(name='Kapas Khol', is_active=True)

    def test_contacts_dropdown_returns_all_active_contacts_and_filters(self):
        res = self.client.get('/api/contacts/dropdown/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 2)

        res_buyer = self.client.get('/api/contacts/dropdown/', {'party_type': 'BUYER', 'search': 'Anand'})
        self.assertEqual(res_buyer.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_buyer.data), 1)
        self.assertEqual(res_buyer.data[0]['name'], 'Patel Cattle Feed')

    def test_all_party_followup_workflow(self):
        today = timezone.localdate()
        next_date = (today + timedelta(days=3)).strftime('%Y-%m-%d')

        res_log = self.client.post(
            f'/api/contacts/{self.buyer.id}/log-followup/',
            {
                'outcome': 'Rate Given',
                'product_discussed': 'Kapas Khol',
                'rate_discussed': '1450',
                'notes': 'Will confirm order tomorrow',
                'next_followup_date': next_date,
            },
            format='json',
        )
        self.assertEqual(res_log.status_code, status.HTTP_201_CREATED)
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.followup_count, 1)
        self.assertEqual(self.buyer.last_followup_outcome, 'Rate Given')
        self.assertEqual(str(self.buyer.next_followup_date), next_date)
        self.assertEqual(ContactFollowUpLog.objects.filter(contact=self.buyer).count(), 1)

        res_stats = self.client.get('/api/contacts/followup-stats/')
        self.assertEqual(res_stats.status_code, status.HTTP_200_OK)
        self.assertEqual(res_stats.data['total_parties'], 2)
        self.assertEqual(res_stats.data['followed_today'], 1)
        self.assertEqual(res_stats.data['upcoming'], 1)
        self.assertEqual(res_stats.data['never_followed'], 1)

        res_board = self.client.get('/api/contacts/followup-board/', {'filter_type': 'FOLLOWED_TODAY'})
        self.assertEqual(res_board.status_code, status.HTTP_200_OK)
        self.assertEqual(res_board.data['count'], 1)
        self.assertEqual(res_board.data['results'][0]['id'], self.buyer.id)

        res_hist = self.client.get(f'/api/contacts/{self.buyer.id}/followup-history/')
        self.assertEqual(res_hist.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_hist.data), 1)
        self.assertEqual(res_hist.data[0]['notes'], 'Will confirm order tomorrow')

    def test_delete_sauda_cleans_linked_records_and_recalculates_targets(self):
        today = timezone.localdate()
        month_str = today.strftime('%Y-%m')
        target = PartyProductTarget.objects.create(
            buyer_contact=self.buyer,
            product=self.product,
            month_str=month_str,
            target_quantity=Decimal('200.00'),
            target_unit='BAG',
        )

        deal = Deal.objects.create(
            date=today,
            company_contact=self.mill,
            buyer_contact=self.buyer,
            product=self.product,
            quantity=50,
            quantity_unit='BAG',
            rate=Decimal('1400.00'),
            rate_unit='BAG',
        )

        self.assertEqual(MillOrder.objects.filter(deal=deal).count(), 1)
        self.assertEqual(PendingOrder.objects.filter(deal=deal).count(), 1)
        self.assertEqual(RecoveryRecord.objects.filter(deal=deal).count(), 1)
        self.assertEqual(PartyProductMapping.objects.filter(buyer_contact=self.buyer, product=self.product).count(), 1)
        target.refresh_from_db()
        self.assertEqual(target.actual_quantity, Decimal('50.00'))

        res_del = self.client.delete(f'/api/deals/{deal.id}/')
        self.assertEqual(res_del.status_code, status.HTTP_204_NO_CONTENT)

        self.assertFalse(Deal.objects.filter(id=deal.id).exists())
        self.assertEqual(MillOrder.objects.count(), 0)
        self.assertEqual(PendingOrder.objects.count(), 0)
        self.assertEqual(RecoveryRecord.objects.count(), 0)
        self.assertEqual(PartyProductMapping.objects.count(), 0)
        target.refresh_from_db()
        self.assertEqual(target.actual_quantity, Decimal('0.00'))

    def test_deal_vatav_per_bag_in_whatsapp_and_serializer(self):
        prod_bag = Product.objects.create(
            name='Makai Khol',
            is_active=True,
            vatav_type='PER_BAG',
            vatav_percent=Decimal('15.00'),
        )
        res = self.client.post(
            '/api/deals/',
            {
                'date': str(timezone.localdate()),
                'company_contact': self.mill.id,
                'buyer_contact': self.buyer.id,
                'product': prod_bag.id,
                'quantity': 100,
                'quantity_unit': 'BAG',
                'rate': '1250.00',
                'rate_unit': 'BAG',
                'vatav_percent': '15.00',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['vatav_type'], 'PER_BAG')
        self.assertIn('Vatav: Rs 15 / Bag', res.data['whatsapp_message_buyer'])
        self.assertIn('Vatav: Rs 15 / Bag', res.data['whatsapp_message_mill'])
        self.assertNotIn('Vatav: 15%', res.data['whatsapp_message_buyer'])

    def test_party_wise_product_followup_and_pending_targets_flow(self):
        # Create 6 more products -> total 7 active products
        extra_products = [
            Product.objects.create(name=f'Feed Product {i}', is_active=True)
            for i in range(2, 8)
        ]
        all_products = [self.product] + extra_products
        self.assertEqual(len(all_products), 7)

        today = timezone.localdate()
        month_str = today.strftime('%Y-%m')

        # Follow up on 4 out of 7 products for self.buyer
        followed_ids = [p.id for p in all_products[:4]]
        pending_ids = [p.id for p in all_products[4:]]

        res_log = self.client.post(
            f'/api/contacts/{self.buyer.id}/log-followup/',
            {
                'outcome': 'Rate Given',
                'product_ids': followed_ids,
                'rate_discussed': '1450 / BAG',
                'notes': 'Discussed 4 products on call',
                'next_followup_date': (today + timedelta(days=2)).strftime('%Y-%m-%d'),
            },
            format='json',
        )
        self.assertEqual(res_log.status_code, status.HTTP_201_CREATED)
        self.assertEqual(PartyProductFollowUp.objects.filter(contact=self.buyer, status='FOLLOWED_UP').count(), 4)

        # Set targets for the 3 pending products
        res_bulk = self.client.post(
            '/api/party-targets/bulk_save/',
            {
                'buyer_contact': self.buyer.id,
                'month_str': month_str,
                'targets': [
                    {'product': pid, 'target_quantity': 100, 'target_unit': 'BAG'}
                    for pid in pending_ids
                ],
            },
            format='json',
        )
        self.assertEqual(res_bulk.status_code, status.HTTP_201_CREATED)

        # Verify Company-wise product matrix shows 4 followed up, 3 pending follow-up, 3 targets set
        res_matrix = self.client.get(
            f'/api/contacts/{self.buyer.id}/product-matrix/',
            {'month_str': month_str},
        )
        self.assertEqual(res_matrix.status_code, status.HTTP_200_OK)
        self.assertEqual(res_matrix.data['summary']['total_products'], 7)
        self.assertEqual(res_matrix.data['summary']['followed_up_count'], 4)
        self.assertEqual(res_matrix.data['summary']['pending_followup_count'], 3)
        self.assertEqual(res_matrix.data['summary']['targets_set_count'], 3)
        self.assertEqual(res_matrix.data['summary']['targets_pending_count'], 4)

        # Verify Product-wise board for one of the pending products
        res_prod_board = self.client.get(
            '/api/contacts/product-followup-board/',
            {'product_id': pending_ids[0], 'month_str': month_str, 'party_type': 'BUYER'},
        )
        self.assertEqual(res_prod_board.status_code, status.HTTP_200_OK)
        self.assertEqual(res_prod_board.data['selected_product']['product_id'], pending_ids[0])
        self.assertEqual(len(res_prod_board.data['parties']), 1)
        buyer_row = res_prod_board.data['parties'][0]
        self.assertFalse(buyer_row['followup']['is_followed_up'])
        self.assertTrue(buyer_row['target']['has_target'])
        self.assertEqual(buyer_row['target']['target_quantity'], 100.0)

    def test_daily_rate_sheet_create_and_clone(self):
        today = timezone.localdate()
        yesterday = today - timedelta(days=1)

        res_create = self.client.post(
            '/api/daily-rates/',
            {
                'company_contact': self.mill.id,
                'mill_name': 'RADHESHYAM IND ( BABRA )',
                'quality_label': 'PREMIUM QUALITY',
                'rate_date': str(yesterday),
                'payment_vatav_note': 'SECOND DAY PAYMENT VATAV 10 RS PER BAG',
                'items': [
                    {'packing_label': '50 KG JOD BAG', 'rate': '2130', 'sort_order': 0},
                    {'packing_label': '50 KG BOPP BAG', 'rate': '2130', 'sort_order': 1},
                    {'packing_label': '60 KG SUGAR BAG', 'rate': '2634', 'sort_order': 2},
                ],
            },
            format='json',
        )
        self.assertEqual(res_create.status_code, status.HTTP_201_CREATED)
        sheet_id = res_create.data['id']
        self.assertEqual(len(res_create.data['items']), 3)

        res_clone = self.client.post(
            f'/api/daily-rates/{sheet_id}/clone-to-today/',
            {'rate_date': str(today)},
            format='json',
        )
        self.assertEqual(res_clone.status_code, status.HTTP_201_CREATED)
        self.assertEqual(str(res_clone.data['rate_date']), str(today))
        self.assertEqual(len(res_clone.data['items']), 3)
