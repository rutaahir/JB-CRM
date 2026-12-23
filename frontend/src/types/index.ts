export type UserRole = 'ADMIN' | 'STAFF';

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  is_active: boolean;
  require_login_approval?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface StaffLoginRequest {
  id: number;
  user: number;
  user_name: string;
  user_email: string;
  user_phone: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  request_token: string;
  ip_address?: string;
  user_agent?: string;
  reviewed_by?: number;
  reviewed_by_name?: string;
  reviewed_at?: string;
  rejection_reason?: string;
  is_consumed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Seller {
  id: number;
  company_name: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin?: string;
  pan?: string;
  created_at: string;
  updated_at?: string;
}

export interface Buyer {
  id: number;
  company_name: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  credit_days?: number;
  gstin?: string;
  pan?: string;
  created_at: string;
  updated_at?: string;
}

export interface Category {
  id: number;
  name: string;
  product_count?: number;
  created_at?: string;
}

export interface Product {
  id: number;
  name: string;
  is_active: boolean;
  deals_count?: number;
  category?: number | null;
  category_name?: string;
  rate_type?: 'EX_FACTORY' | 'FOR';
  xfactory_rate?: number | string;
  for_rate?: number | string;
  price_unit?: string;
  vatav_type?: 'PERCENT' | 'PER_BAG';
  vatav_percent?: number | string;
  packing_size?: number | string;
  packing_unit?: string;
  packaging_type?: string;
  available_units?: string[];
  seller_commission_rate?: number | string;
  buyer_commission_rate?: number | string;
  commission_unit?: string;
  notes?: string;
  brand?: string;
  description?: string;
  image?: string | null;
  price?: string | number | null;
  packaging?: string;
  protein_percent?: string | number | null;
  seller?: number | null;
  seller_name?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DashboardStats {
  stats: {
    total_sellers: number;
    total_buyers: number;
    total_products: number;
    total_staff: number;
    active_staff: number;
    sellers_growth: string;
    buyers_growth: string;
    products_growth: string;
    staff_active_percentage: string;
    total_deals?: number;
    total_volume?: number;
    total_brokerage?: number;
    total_bags?: number;
    total_balance?: number;
    total_recovered?: number;
  };
  recent_sellers: Array<{
    id: number;
    company_name: string;
    phone: string;
    email: string;
    created_at: string;
  }>;
  recent_buyers: Array<{
    id: number;
    company_name: string;
    phone: string;
    email: string;
    created_at: string;
  }>;
  recent_products: Array<{
    id: number;
    name: string;
    category__name: string;
    price: string | number | null;
    price_unit: string;
    packaging: string;
    created_at: string;
  }>;
  growth_chart: Array<{
    month: string;
    sellers: number;
    buyers: number;
    products: number;
  }>;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface BrokeragePayment {
  id: number;
  deal: number;
  amount: string | number;
  payment_date: string;
  paid_by: 'SELLER' | 'BUYER';
  payment_mode: string;
  reference_number: string;
  collected_by: string;
  notes: string;
  created_at: string;
}

export interface Deal {
  id: number;
  deal_number: string;
  date: string;
  seller?: number | null;
  seller_name: string;
  company_contact?: number | null;
  company_contact_name?: string;
  company_gst?: string;
  company_mobile?: string;
  buyer?: number | null;
  buyer_name: string;
  buyer_city: string;
  buyer_contact?: number | null;
  buyer_contact_name?: string;
  buyer_gst?: string;
  buyer_mobile?: string;
  buyer_address?: string;
  product: number | null;
  product_name: string;
  product_name_display?: string;
  product_rate_type?: 'EX_FACTORY' | 'FOR' | string;
  product_xfactory_rate?: string | number;
  product_for_rate?: string | number;
  product_vatav_type?: 'PERCENT' | 'PER_BAG' | string;
  product_notes?: string;
  packaging: string;
  quantity: number;
  rate: string | number;
  rate_unit: string;
  vatav_type?: 'PERCENT' | 'PER_BAG' | string;
  vatav_percent?: number | string;
  gross_amount: string | number;
  brokerage_type: 'PER_UNIT' | 'PERCENTAGE';
  brokerage_rate: string | number;
  brokerage_from: 'SELLER' | 'BUYER' | 'BOTH';
  brokerage_total: string | number;
  brokerage_received: string | number;
  brokerage_status: 'UNPAID' | 'PARTIAL' | 'PAID';
  brokerage_payments?: BrokeragePayment[];
  quantity_unit?: 'BAG' | 'મણ' | string;
  delivery_payment_status?: 'Pending' | 'Done' | string;
  delivery_status?: 'Pending' | 'Dispatched' | 'Delivered' | 'Completed' | 'Cancelled' | string;
  payment_status?: 'Pending' | 'Partial' | 'Paid' | string;
  is_test?: boolean;
  mill_order_number?: string;
  whatsapp_message_mill?: string;
  whatsapp_message_buyer?: string;
  side_effects?: {
    mill_order_number?: string;
    new_product_alert?: boolean;
    alert_message?: string;
    target_actual?: number;
    target_goal?: number;
    whatsapp_message_mill?: string;
    whatsapp_message_buyer?: string;
  };
  statement?: number | null;
  status: 'BOOKED' | 'DISPATCHED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED';
  delivery_terms: string;
  payment_terms: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentReceipt {
  id: number;
  recovery: number;
  amount: string | number;
  deductions_amount?: string | number;
  deduction_reason?: string;
  payment_date: string;
  payment_mode: 'RTGS' | 'NEFT' | 'CHEQUE' | 'UPI' | 'CASH' | 'ADJUSTMENT';
  reference_number: string;
  collected_by: string;
  notes: string;
  created_at: string;
}

export interface RecoveryRecord {
  id: number;
  deal: number | null;
  seller: number | null;
  seller_name: string;
  buyer: number | null;
  buyer_name: string;
  buyer_city: string;
  buyer_phone: string;
  buyer_contact?: number | null;
  buyer_contact_id?: number | null;
  buyer_contact_name?: string;
  company_contact?: number | null;
  company_contact_id?: number | null;
  company_contact_name?: string;
  bill_number: string;
  bill_date: string;
  due_days: number;
  due_date: string | null;
  billed_amount: string | number;
  balance_amount: string | number;
  status: 'PENDING' | 'PARTIAL' | 'PAID';
  assigned_staff: string;
  notes: string;
  statement?: number | null;
  last_reminder_sent_at?: string | null;
  reminder_count?: number;
  next_follow_up_date?: string | null;
  follow_up_notes?: string;
  payments?: PaymentReceipt[];
  overdue_days?: number;
  is_overdue?: boolean;
  created_at: string;
  updated_at: string;
}

export interface StatementColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  badge?: string;
  format?: string;
  color?: string;
}

export interface ExtractedRecord {
  bill_number: string;
  bill_date: string;
  buyer_name: string;
  matched_buyer_id?: number | null;
  matched_buyer_name?: string;
  match_confidence?: number;
  city?: string;
  item_desc?: string;
  pkg?: string | number;
  qty?: string | number;
  rate?: string | number;
  pending_amount: string | number;
  billed_amount?: string | number;
  due_days?: number;
  assigned_staff?: string;
  [key: string]: any;
}

export interface StatementUploadResponse {
  success: boolean;
  statement_id: number;
  file_hash?: string;
  is_duplicate?: boolean;
  duplicate_notice?: string;
  seller_id?: number | null;
  seller_name: string;
  detected_company: string;
  statement_type: string;
  columns: StatementColumn[];
  filename: string;
  records_count: number;
  total_amount: number;
  printed_grand_total: number;
  records: ExtractedRecord[];
  raw_text: string;
  message: string;
}

export interface UploadedStatementHistory {
  id: number;
  filename: string;
  file_size: number;
  file_hash?: string;
  statement_type: string;
  seller_name: string;
  status: string;
  uploaded_at: string;
  summary?: any;
}

export interface PartyAlias {
  id: number;
  raw_name: string;
  buyer_id?: number | null;
  buyer_name?: string;
  created_at: string;
}

export type PartyType = 'BUYER' | 'COMPANY_MILL';

export interface Contact {
  id: number;
  code: string;
  date: string;
  name: string;
  party_type: PartyType;
  contact_person_1: string;
  contact_person_2: string;
  mobile_1: string;
  mobile_2: string;
  phone_office_1: string;
  phone_office_2: string;
  address: string;
  area: string;
  city: string;
  pin_code: string;
  gst_no: string;
  pan_no: string;
  aadhar_no: string;
  email: string;
  reference_by: string;
  account_group?: string;
  ac_type?: string;
  tin_no?: string;
  cst_no?: string;
  bank_name?: string;
  account_no?: string;
  ifsc_code?: string;
  branch?: string;
  website?: string;
  layout?: string;
  cheque_layout?: string;
  is_active: boolean;
  is_placeholder_mobile?: boolean;
  last_followup_at?: string | null;
  next_followup_date?: string | null;
  last_followup_outcome?: string;
  last_followup_note?: string;
  followup_count?: number;
  product_followup_summary?: {
    month_str: string;
    total_products: number;
    followed_up_count: number;
    pending_followup_count: number;
    targets_set_count: number;
    targets_pending_count: number;
  };
  has_deals?: boolean;
  duplicate_warning?: {
    message: string;
    existing_id: number;
    existing_name: string;
    existing_code: string;
  } | null;
  created_at: string;
  updated_at?: string;
}

export interface ContactFollowUpLog {
  id: number;
  contact: number;
  product?: number | null;
  product_name?: string;
  followup_date: string;
  outcome: string;
  product_discussed: string;
  rate_discussed: string;
  notes: string;
  next_followup_date: string | null;
  staff_name: string;
  created_at: string;
}

export interface PartyProductFollowUpState {
  is_followed_up: boolean;
  status: 'PENDING' | 'FOLLOWED_UP' | 'NOT_INTERESTED' | string;
  last_followup_at: string | null;
  next_followup_date: string | null;
  is_due: boolean;
  last_outcome: string;
  rate_quoted: string;
  notes: string;
  followup_count: number;
  staff_name?: string;
}

export interface PartyProductTargetState {
  id: number | null;
  has_target: boolean;
  target_quantity: number;
  actual_quantity: number;
  remaining_quantity: number;
  achievement_percentage: number;
  target_unit: string;
}

export interface PartyProductPurchaseHistory {
  is_mapped: boolean;
  first_deal_date?: string | null;
  last_deal_date?: string | null;
  last_rate: number;
  last_rate_unit: string;
  total_deals_count: number;
  total_quantity: number;
}

export interface PartyProductMatrixItem {
  product_id: number;
  product_name: string;
  rate_type?: string;
  xfactory_rate: number;
  for_rate: number;
  price_unit: string;
  vatav_type?: 'PERCENT' | 'PER_BAG' | string;
  vatav_percent: number;
  followup: PartyProductFollowUpState;
  target: PartyProductTargetState;
  purchase_history: PartyProductPurchaseHistory;
}

export interface CompanyProductMatrixResponse {
  contact: Contact;
  month_str: string;
  summary: {
    total_products: number;
    followed_up_count: number;
    pending_followup_count: number;
    targets_set_count: number;
    targets_pending_count: number;
    total_target_qty: number;
    total_actual_qty: number;
  };
  products: PartyProductMatrixItem[];
}

export interface ProductFollowUpSummaryItem {
  product_id: number;
  product_name: string;
  price_unit: string;
  rate_type?: string;
  xfactory_rate: number;
  for_rate: number;
  total_parties: number;
  followed_up_parties: number;
  pending_parties: number;
  targets_set_parties: number;
  pending_target_parties: number;
  total_target_qty: number;
  total_actual_qty: number;
}

export interface ProductPartyRow {
  id: number;
  code: string;
  name: string;
  party_type: PartyType;
  city: string;
  mobile_1: string;
  mobile_2: string;
  phone_office_1: string;
  contact_person_1: string;
  is_placeholder_mobile?: boolean;
  followup: PartyProductFollowUpState;
  target: PartyProductTargetState;
  purchase_history: PartyProductPurchaseHistory;
}

export interface ProductFollowUpBoardResponse {
  month_str: string;
  selected_product: {
    product_id: number;
    product_name: string;
    price_unit: string;
    rate_type?: string;
    xfactory_rate: number;
    for_rate: number;
  } | null;
  products_summary: ProductFollowUpSummaryItem[];
  parties: ProductPartyRow[];
}

export interface PartyFollowUpStats {
  total_parties: number;
  buyers_count: number;
  mills_count: number;
  today_due: number;
  overdue: number;
  due_total: number;
  upcoming: number;
  followed_today: number;
  never_followed: number;
  cities: string[];
}

export interface PendingOrderExtractedRow {
  row_id: number;
  date: string;
  party_name: string;
  city: string;
  broker: string;
  product: string;
  product_id?: number | null;
  total_bag: number;
  rate: number;
  dispatch_bag: number;
  pending_bag: number;
  days_pending: number;
  status: 'Pending' | 'Dispatch Due' | 'Completed';
  contact_id?: number | null;
  contact_code?: string;
  contact_name?: string;
  is_new_party: boolean;
  match_confidence: number;
  comparison_status: 'NEW_ORDER' | 'PARTIALLY_DISPATCHED' | 'COMPLETED' | 'UNCHANGED' | 'PENDING';
  comparison_notes: string;
}

export interface PendingOrderSummary {
  total_orders: number;
  total_pending_bags: number;
  total_dispatched_bags: number;
  total_order_bags: number;
  matched_parties_count: number;
  new_parties_count: number;
  aging: {
    less_15_days: number;
    between_15_30_days: number;
    over_30_days: number;
  };
  comparison: PendingOrderComparison;
}

export interface PendingOrderComparison {
  has_previous_comparison: boolean;
  previous_statement_id?: number | null;
  previous_statement_date?: string | null;
  new_orders_count: number;
  completed_orders_count: number;
  partially_dispatched_count: number;
  unchanged_orders_count: number;
  completed_removed_orders?: PendingOrderExtractedRow[];
}

export interface PendingOrderReport {
  id: number;
  filename: string;
  company_name: string;
  company_contact_id?: number | null;
  report_date: string;
  status: string;
  uploaded_at: string;
  records?: PendingOrderExtractedRow[];
  summary?: PendingOrderSummary;
  comparison?: PendingOrderComparison;
}

export interface PendingOrderRecord {
  id: number;
  deal?: number | null;
  company_contact?: number | null;
  company_name: string;
  company_phone?: string;
  company_code?: string;
  buyer_contact?: number | null;
  buyer_name?: string;
  buyer_phone?: string;
  buyer_code?: string;
  buyer_city?: string;
  party_name: string;
  city: string;
  product?: number | null;
  product_name: string;
  broker: string;
  order_date: string;
  rate: string | number;
  rate_unit: string;
  order_quantity: number;
  dispatch_quantity: number;
  pending_quantity: number;
  quantity_unit: string;
  status: 'Pending' | 'Dispatch Due' | 'Completed';
  days_pending?: number;
  created_at: string;
}

export interface DailyRateItem {
  id?: number;
  product?: number | null;
  product_name?: string;
  packing_label: string;
  rate: string | number;
  sort_order?: number;
}

export interface DailyRateSheet {
  id: number;
  company_contact?: number | null;
  company_contact_name?: string;
  mill_name: string;
  quality_label: string;
  rate_date: string;
  payment_vatav_note: string;
  broker_title: string;
  broker_mobiles: string;
  broker_office_phone: string;
  notes?: string;
  is_active?: boolean;
  created_by?: string;
  items: DailyRateItem[];
  created_at: string;
  updated_at?: string;
}



