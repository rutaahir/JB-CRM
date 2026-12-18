from datetime import timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from contacts.models import Contact, ContactFollowUpLog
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
