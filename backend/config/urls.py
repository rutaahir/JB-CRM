from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from rest_framework.routers import DefaultRouter
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from accounts.views import (
    CustomTokenObtainPairView,
    CustomTokenRefreshView,
    CurrentUserView,
    LogoutView,
    StaffViewSet,
    StaffLoginRequestViewSet,
    LoginApprovalCheckView,
)
from contacts.views import ContactViewSet
from sellers.views import SellerViewSet
from buyers.views import BuyerViewSet
from products.views import ProductViewSet
from dashboard.views import DashboardStatsView
from deals.views import (
    DealViewSet,
    MillOrderViewSet,
    PendingOrderViewSet,
    PartyProductMappingViewSet,
    PartyProductTargetViewSet,
)
from recoveries.views import RecoveryRecordViewSet, PaymentReceiptViewSet
from leads.views import LeadViewSet
from daily_rates.views import DailyRateSheetViewSet
from statements.views import (
    UploadAndExtractStatementView,
    SaveVerifiedRecordsView,
    StatementListView,
    RollbackStatementView,
    PartyAliasView,
    UploadAndExtractPendingOrderView,
    ApprovePendingOrderReportView,
    QuickAddContactFromStatementView,
    PendingOrderReportDetailView,
)

router = DefaultRouter()
router.register(r'contacts', ContactViewSet, basename='contact')
router.register(r'sellers', SellerViewSet, basename='seller')
router.register(r'buyers', BuyerViewSet, basename='buyer')
router.register(r'products', ProductViewSet, basename='product')
router.register(r'staff', StaffViewSet, basename='staff')
router.register(r'staff-login-requests', StaffLoginRequestViewSet, basename='staff-login-request')
router.register(r'deals', DealViewSet, basename='deal')
router.register(r'mill-orders', MillOrderViewSet, basename='mill-order')
router.register(r'pending-orders', PendingOrderViewSet, basename='pending-order')
router.register(r'party-mappings', PartyProductMappingViewSet, basename='party-mapping')
router.register(r'party-targets', PartyProductTargetViewSet, basename='party-target')
router.register(r'recoveries', RecoveryRecordViewSet, basename='recovery')
router.register(r'payments', PaymentReceiptViewSet, basename='payment')
router.register(r'leads', LeadViewSet, basename='lead')
router.register(r'daily-rates', DailyRateSheetViewSet, basename='daily-rate')

urlpatterns = [
    path('admin/', admin.site.urls),

    # Auth endpoints (supports both /api/auth/ and /auth/)
    path('api/auth/login/', CustomTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/auth/login-approval-status/', LoginApprovalCheckView.as_view(), name='login_approval_status'),
    path('api/auth/refresh/', CustomTokenRefreshView.as_view(), name='token_refresh'),
    path('api/auth/me/', CurrentUserView.as_view(), name='current_user'),
    path('api/auth/logout/', LogoutView.as_view(), name='logout'),
    path('auth/login/', CustomTokenObtainPairView.as_view()),
    path('auth/login-approval-status/', LoginApprovalCheckView.as_view()),
    path('auth/refresh/', CustomTokenRefreshView.as_view()),
    path('auth/me/', CurrentUserView.as_view()),
    path('auth/logout/', LogoutView.as_view()),

    # Dashboard endpoint
    path('api/dashboard/stats/', DashboardStatsView.as_view(), name='dashboard_stats'),
    path('dashboard/stats/', DashboardStatsView.as_view()),

    # Statements & PDF Extractor endpoints
    path('api/statements/upload/', UploadAndExtractStatementView.as_view(), name='statement_upload'),
    path('api/statements/save-verified/<int:pk>/', SaveVerifiedRecordsView.as_view(), name='statement_save_verified'),
    path('api/statements/<int:pk>/rollback/', RollbackStatementView.as_view(), name='statement_rollback'),
    path('api/statements/aliases/', PartyAliasView.as_view(), name='statement_aliases'),
    path('api/statements/', StatementListView.as_view(), name='statement_list'),
    path('statements/upload/', UploadAndExtractStatementView.as_view()),
    path('statements/save-verified/<int:pk>/', SaveVerifiedRecordsView.as_view()),
    path('statements/<int:pk>/rollback/', RollbackStatementView.as_view()),
    path('statements/aliases/', PartyAliasView.as_view()),
    path('statements/', StatementListView.as_view()),

    # Company-wise Pending Order PDF System (Module 4)
    path('api/pending-orders/upload-pdf/', UploadAndExtractPendingOrderView.as_view(), name='pending_order_upload_pdf'),
    path('api/pending-orders/approve/<int:pk>/', ApprovePendingOrderReportView.as_view(), name='pending_order_approve'),
    path('api/pending-orders/quick-add-contact/', QuickAddContactFromStatementView.as_view(), name='pending_order_quick_add_contact'),
    path('api/pending-orders/reports/', StatementListView.as_view(), name='pending_order_reports'),
    path('api/pending-orders/reports/<int:pk>/', PendingOrderReportDetailView.as_view(), name='pending_order_report_detail'),
    path('pending-orders/upload-pdf/', UploadAndExtractPendingOrderView.as_view()),
    path('pending-orders/approve/<int:pk>/', ApprovePendingOrderReportView.as_view()),
    path('pending-orders/quick-add-contact/', QuickAddContactFromStatementView.as_view()),
    path('pending-orders/reports/', StatementListView.as_view()),
    path('pending-orders/reports/<int:pk>/', PendingOrderReportDetailView.as_view()),

    # API resources (both /api/ and root)
    path('api/', include(router.urls)),
    path('', include(router.urls)),

    # Spectacular API docs
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
]

from django.views.static import serve
from django.urls import re_path

urlpatterns += [
    re_path(r'^media/(?P<path>.*)$', serve, {'document_root': settings.MEDIA_ROOT}),
]

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
