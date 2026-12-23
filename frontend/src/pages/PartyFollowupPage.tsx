import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PhoneCall,
  Phone,
  MessageCircle,
  Search,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  History,
  Handshake,
  MapPin,
  User,
  X,
  RefreshCw,
  Filter,
  Sparkles,
  Building2,
  ExternalLink,
  Package,
  Target,
  Layers,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'sonner';
import { contactsApi } from '@/api/contacts';
import { dealsApi } from '@/api/deals';
import { apiClient } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import {
  Contact,
  ContactFollowUpLog,
  PartyProductMatrixItem,
  Product,
  ProductPartyRow,
} from '@/types';
import { cn, formatWhatsAppUrl, formatDate, formatRelativeTime } from '@/lib/utils';

type FollowupFilterTab = 'ALL' | 'DUE' | 'TODAY' | 'OVERDUE' | 'NEVER' | 'FOLLOWED_TODAY' | 'UPCOMING';
type ViewMode = 'COMPANY' | 'PRODUCT';
type MatrixFilter = 'ALL' | 'PENDING_FOLLOWUP' | 'FOLLOWED_UP' | 'PENDING_TARGET' | 'TARGET_SET';
type ProductPartyFilter = 'ALL' | 'PENDING_FOLLOWUP' | 'FOLLOWED_UP' | 'PENDING_TARGET' | 'TARGET_SET' | 'DUE';

const OUTCOME_OPTIONS = [
  { value: 'Rate Given', label: 'Rate Given (ભાવ આપ્યો)' },
  { value: 'Order Discussed', label: 'Order Discussed (ઓર્ડરની વાત)' },
  { value: 'Call Back Later', label: 'Call Back Later (ફરી ફોન)' },
  { value: 'Payment Follow-up', label: 'Payment Follow-up (ઉઘરાણી)' },
  { value: 'Deal Closed', label: 'Deal Closed (સોદો થયો)' },
  { value: 'Not Reachable', label: 'Not Reachable (ફોન ના ઉપાડ્યો)' },
  { value: 'General Follow-up', label: 'General Follow-up (સામાન્ય)' },
];

const addDaysIso = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

export const PartyFollowupPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const initialMode = searchParams.get('view') === 'product' ? 'PRODUCT' : 'COMPANY';
  const initialTab = (searchParams.get('filter')?.toUpperCase() as FollowupFilterTab) || 'ALL';

  const [viewMode, setViewMode] = useState<ViewMode>(initialMode);
  const [monthStr, setMonthStr] = useState<string>(new Date().toISOString().slice(0, 7));

  // Company-wise filters
  const [filterTab, setFilterTab] = useState<FollowupFilterTab>(initialTab);
  const [partyType, setPartyType] = useState<'ALL' | 'BUYER' | 'COMPANY_MILL'>('ALL');
  const [cityFilter, setCityFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);
  const [page, setPage] = useState(1);

  // Product-wise view state
  const [selectedProductId, setSelectedProductId] = useState<string>(searchParams.get('product_id') || '');
  const [productPartyType, setProductPartyType] = useState<'ALL' | 'BUYER' | 'COMPANY_MILL'>('BUYER');
  const [productStatusFilter, setProductStatusFilter] = useState<ProductPartyFilter>('ALL');

  // Quick WhatsApp rate broadcast helper
  const [quickProduct, setQuickProduct] = useState('');
  const [quickRate, setQuickRate] = useState('');
  const [showRateBar, setShowRateBar] = useState(false);

  // Company Product Matrix Modal state (Company -> All 7 Products: Follow-up & Pending Targets)
  const [matrixParty, setMatrixParty] = useState<Contact | null>(null);
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter>('ALL');
  const [draftTargets, setDraftTargets] = useState<Record<number, { qty: string; unit: string }>>({});
  const [savingBulkTargets, setSavingBulkTargets] = useState(false);

  // Log Follow-up Modal state (supports selecting 1 or multiple products + optional target)
  const [selectedParty, setSelectedParty] = useState<Contact | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [outcome, setOutcome] = useState('Rate Given');
  const [rateDiscussed, setRateDiscussed] = useState('');
  const [notes, setNotes] = useState('');
  const [nextFollowupDate, setNextFollowupDate] = useState(addDaysIso(3));
  const [clearNextDate, setClearNextDate] = useState(false);
  const [modalTargetQty, setModalTargetQty] = useState('');
  const [modalTargetUnit, setModalTargetUnit] = useState('BAG');
  const [savingFollowup, setSavingFollowup] = useState(false);

  // Quick Set Target Modal (from Product-wise or Company Matrix single row)
  const [targetModalData, setTargetModalData] = useState<{
    contactId: number;
    contactName: string;
    productId: number;
    productName: string;
    qty: string;
    unit: string;
  } | null>(null);
  const [savingSingleTarget, setSavingSingleTarget] = useState(false);

  // History Modal state
  const [historyParty, setHistoryParty] = useState<Contact | null>(null);
  const [historyProductId, setHistoryProductId] = useState<number | undefined>(undefined);
  const [historyLogs, setHistoryLogs] = useState<ContactFollowUpLog[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [filterTab, partyType, cityFilter]);

  const { data: stats, refetch: refetchStats } = useQuery({
    queryKey: ['party-followup-stats'],
    queryFn: () => contactsApi.getFollowUpStats(),
  });

  const { data: productsData } = useQuery({
    queryKey: ['products-list-followup'],
    queryFn: async () => {
      const res = await apiClient.get<any>('/products/', { params: { is_active: true } });
      return Array.isArray(res.data) ? res.data : (res.data.results as Product[]);
    },
  });
  const activeProducts: Product[] = productsData || [];

  const { data: boardData, isLoading, refetch: refetchBoard } = useQuery({
    queryKey: ['party-followup-board', filterTab, partyType, cityFilter, debouncedSearch, monthStr, page],
    queryFn: () =>
      contactsApi.getFollowUpBoard({
        filter_type: filterTab,
        party_type: partyType,
        city: cityFilter !== 'ALL' ? cityFilter : undefined,
        search: debouncedSearch || undefined,
        month_str: monthStr,
        page,
        page_size: 30,
      }),
    enabled: viewMode === 'COMPANY',
  });

  const {
    data: productBoardData,
    isLoading: isLoadingProductBoard,
    refetch: refetchProductBoard,
  } = useQuery({
    queryKey: [
      'product-followup-board',
      selectedProductId,
      monthStr,
      productPartyType,
      productStatusFilter,
      cityFilter,
      debouncedSearch,
    ],
    queryFn: () =>
      contactsApi.getProductFollowUpBoard({
        product_id: selectedProductId || undefined,
        month_str: monthStr,
        party_type: productPartyType,
        status_filter: productStatusFilter,
        city: cityFilter !== 'ALL' ? cityFilter : undefined,
        search: debouncedSearch || undefined,
      }),
    enabled: viewMode === 'PRODUCT',
  });

  const {
    data: matrixData,
    isLoading: isLoadingMatrix,
    refetch: refetchMatrix,
  } = useQuery({
    queryKey: ['company-product-matrix', matrixParty?.id, monthStr],
    queryFn: () => contactsApi.getCompanyProductMatrix(matrixParty!.id, monthStr),
    enabled: Boolean(matrixParty?.id),
  });

  // Sync draft target inputs whenever matrixData loads
  useEffect(() => {
    if (!matrixData?.products) return;
    const nextDraft: Record<number, { qty: string; unit: string }> = {};
    matrixData.products.forEach((item) => {
      nextDraft[item.product_id] = {
        qty: item.target.has_target ? String(item.target.target_quantity) : '',
        unit: item.target.target_unit || item.price_unit || 'BAG',
      };
    });
    setDraftTargets(nextDraft);
  }, [matrixData]);

  // Ensure selectedProductId stays synced when Product board loads
  useEffect(() => {
    if (viewMode === 'PRODUCT' && !selectedProductId && productBoardData?.selected_product?.product_id) {
      setSelectedProductId(String(productBoardData.selected_product.product_id));
    }
  }, [viewMode, selectedProductId, productBoardData?.selected_product?.product_id]);

  const parties: Contact[] = boardData?.results || [];
  const totalCount = boardData?.count ?? parties.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / 30));

  const todayIso = new Date().toISOString().split('T')[0];

  const invalidateAllFollowupQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['party-followup-board'] });
    queryClient.invalidateQueries({ queryKey: ['party-followup-stats'] });
    queryClient.invalidateQueries({ queryKey: ['product-followup-board'] });
    queryClient.invalidateQueries({ queryKey: ['company-product-matrix'] });
    queryClient.invalidateQueries({ queryKey: ['party-targets'] });
    queryClient.invalidateQueries({ queryKey: ['contacts-view'] });
  };

  const handleOpenLogModal = (party: Contact, preselectedProductIds?: number[], defaultOutcome?: string) => {
    setSelectedParty(party);
    setSelectedProductIds(preselectedProductIds || []);
    setOutcome(defaultOutcome || 'Rate Given');
    if (preselectedProductIds?.length === 1) {
      const p = activeProducts.find((item) => item.id === preselectedProductIds[0]);
      const pRate =
        p?.rate_type === 'FOR' && Number(p?.for_rate || 0) > 0
          ? String(p.for_rate)
          : Number(p?.xfactory_rate || 0) > 0
          ? String(p!.xfactory_rate)
          : '';
      setRateDiscussed(pRate ? `₹${pRate} / ${p?.price_unit || 'BAG'}` : quickRate || '');
      setModalTargetUnit(p?.price_unit || 'BAG');
    } else {
      setRateDiscussed(quickRate || '');
      setModalTargetUnit('BAG');
    }
    setNotes('');
    setModalTargetQty('');
    setClearNextDate(false);
    setNextFollowupDate(addDaysIso(3));
  };

  const toggleProductInModal = (productId: number) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleSaveFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty) return;

    try {
      setSavingFollowup(true);
      await contactsApi.logFollowUp(selectedParty.id, {
        outcome,
        product_ids: selectedProductIds,
        product_discussed:
          selectedProductIds.length > 0
            ? activeProducts
                .filter((p) => selectedProductIds.includes(p.id))
                .map((p) => p.name)
                .join(', ')
            : quickProduct || '',
        rate_discussed: rateDiscussed.trim(),
        notes: notes.trim(),
        next_followup_date: clearNextDate ? null : nextFollowupDate || null,
        clear_next_date: clearNextDate,
        staff_name: user?.name || 'Admin',
        target_quantity: modalTargetQty ? Number(modalTargetQty) : undefined,
        target_unit: modalTargetUnit,
        month_str: monthStr,
      });
      toast.success(
        selectedProductIds.length > 0
          ? `ફોલો-અપ સેવ થયું (${selectedProductIds.length} પ્રોડક્ટ): ${selectedParty.name}`
          : `ફોલો-અપ સેવ થયું: ${selectedParty.name}`
      );
      setSelectedParty(null);
      invalidateAllFollowupQueries();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save follow-up');
    } finally {
      setSavingFollowup(false);
    }
  };

  const handleSaveMatrixBulkTargets = async (onlyPending: boolean) => {
    if (!matrixData) return;
    const targetItems: Array<{ product: number; target_quantity: number; target_unit: string }> = [];

    matrixData.products.forEach((item) => {
      if (onlyPending && item.target.has_target) return;
      const draft = draftTargets[item.product_id];
      const qtyNum = parseFloat(draft?.qty || '0');
      if (!isNaN(qtyNum) && qtyNum > 0) {
        targetItems.push({
          product: item.product_id,
          target_quantity: qtyNum,
          target_unit: draft?.unit || item.price_unit || 'BAG',
        });
      }
    });

    if (targetItems.length === 0) {
      toast.error('કૃપા કરી ઓછામાં ઓછી એક બાકી પ્રોડક્ટ માટે Target Qty દાખલ કરો.');
      return;
    }

    try {
      setSavingBulkTargets(true);
      const res = await dealsApi.bulkSavePartyTargets({
        buyer_contact: matrixData.contact.id,
        month_str: monthStr,
        targets: targetItems,
      });
      toast.success(res.message || `${targetItems.length} પ્રોડક્ટ ટાર્ગેટ સેવ થયા!`);
      invalidateAllFollowupQueries();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save targets');
    } finally {
      setSavingBulkTargets(false);
    }
  };

  const handleSaveSingleTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetModalData) return;
    const qtyNum = parseFloat(targetModalData.qty || '0');
    if (isNaN(qtyNum) || qtyNum <= 0) {
      toast.error('Please enter a valid Target Quantity > 0');
      return;
    }
    try {
      setSavingSingleTarget(true);
      await dealsApi.savePartyTarget({
        buyer_contact: targetModalData.contactId,
        product: targetModalData.productId,
        month_str: monthStr,
        target_quantity: qtyNum,
        target_unit: targetModalData.unit || 'BAG',
      });
      toast.success(`Target saved: ${targetModalData.productName} (${qtyNum} ${targetModalData.unit})`);
      setTargetModalData(null);
      invalidateAllFollowupQueries();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save target');
    } finally {
      setSavingSingleTarget(false);
    }
  };

  const handleOpenHistory = async (party: Contact, productId?: number) => {
    setHistoryParty(party);
    setHistoryProductId(productId);
    setHistoryLogs([]);
    setLoadingHistory(true);
    try {
      const logs = await contactsApi.getFollowUpHistory(party.id, productId);
      setHistoryLogs(logs);
    } catch {
      toast.error('Failed to load follow-up history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleWhatsApp = (
    party: Pick<Contact, 'name' | 'mobile_1' | 'mobile_2' | 'phone_office_1' | 'is_placeholder_mobile'>,
    overrideProduct?: string,
    overrideRate?: string
  ) => {
    const mobile = party.mobile_1 || party.mobile_2 || party.phone_office_1;
    if (!mobile || party.is_placeholder_mobile) {
      toast.error('આ પાર્ટીનો સાચો મોબાઈલ નંબર સેવ નથી (Mobile missing).');
      return;
    }

    const prodText = overrideProduct ?? quickProduct;
    const rateText = overrideRate ?? quickRate;

    const rateLine = prodText
      ? `\nઆજનો ભાવ (${prodText}): ${rateText ? `₹${rateText}` : 'પૂછપરછ માટે રિપ્લાય કરશો'}`
      : rateText
      ? `\nઆજનો ઓફર ભાવ: ₹${rateText}`
      : '';

    const msg =
      `જય જલારામ 🙏\n` +
      `*જલારામ બ્રોકર્સ (JALARAM BROKERS)*\n` +
      `નમસ્તે *${party.name}*,\n` +
      `આજના બજાર ભાવ અને પશુ આહાર / ખોળ ના ઓર્ડર માટે સંપર્ક કર્યો છે.` +
      `${rateLine}\n` +
      `આપની જરૂરિયાત જણાવશો જી. આભાર.`;

    window.open(formatWhatsAppUrl(mobile, msg), '_blank');
  };

  const getCleanDialNumber = (
    party: Pick<Contact, 'mobile_1' | 'mobile_2' | 'phone_office_1' | 'is_placeholder_mobile'>
  ) => {
    const raw = (!party.is_placeholder_mobile && party.mobile_1) || party.mobile_2 || party.phone_office_1 || '';
    return raw.replace(/[^\d+]/g, '');
  };

  const refreshAll = () => {
    refetchStats();
    if (viewMode === 'COMPANY') refetchBoard();
    else refetchProductBoard();
    if (matrixParty) refetchMatrix();
  };

  const filteredMatrixItems: PartyProductMatrixItem[] = (matrixData?.products || []).filter((item) => {
    if (matrixFilter === 'FOLLOWED_UP') return item.followup.is_followed_up;
    if (matrixFilter === 'PENDING_FOLLOWUP') return !item.followup.is_followed_up;
    if (matrixFilter === 'TARGET_SET') return item.target.has_target;
    if (matrixFilter === 'PENDING_TARGET') return !item.target.has_target;
    return true;
  });

  const toContactStub = (row: ProductPartyRow): Contact => ({
    id: row.id,
    code: row.code,
    date: '',
    name: row.name,
    party_type: row.party_type,
    contact_person_1: row.contact_person_1,
    contact_person_2: '',
    mobile_1: row.mobile_1,
    mobile_2: row.mobile_2,
    phone_office_1: row.phone_office_1,
    phone_office_2: '',
    address: '',
    area: '',
    city: row.city,
    pin_code: '',
    gst_no: '',
    pan_no: '',
    aadhar_no: '',
    email: '',
    reference_by: '',
    is_active: true,
    is_placeholder_mobile: row.is_placeholder_mobile,
    created_at: '',
  });

  return (
    <div className="space-y-4 pb-20 md:pb-10">
      {/* Header */}
      <div className="bg-white px-4 py-4 sm:px-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <PhoneCall className="text-[#1b4332] shrink-0" size={22} />
            <span>Party &amp; Product Follow-up + Targets (પાર્ટી અને પ્રોડક્ટ ફોલો-અપ)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            દરેક પાર્ટીની બધી પ્રોડક્ટ્સનો ફોલો-અપ (દા.ત. 4/7 Done, 3 Pending) અને બાકી પ્રોડક્ટ્સના ટાર્ગેટ — Company-wise અને Product-wise.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month selector for Target alignment */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <Calendar size={13} className="text-[#1b4332]" />
            <input
              type="month"
              value={monthStr}
              onChange={(e) => setMonthStr(e.target.value)}
              className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none"
              title="Target Month"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowRateBar((v) => !v)}
            className={cn(
              'px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors',
              showRateBar
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            )}
          >
            <Sparkles size={14} className="text-amber-600" />
            <span>Today&apos;s Rate Msg</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/leads')}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer"
          >
            New Leads →
          </button>

          <button
            type="button"
            onClick={refreshAll}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={15} className={isLoading || isLoadingProductBoard ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Primary View Mode Switcher: Company-wise vs Product-wise */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            setViewMode('COMPANY');
            setSearchParams({});
          }}
          className={cn(
            'py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer',
            viewMode === 'COMPANY'
              ? 'bg-[#1b4332] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <Building2 size={16} className={viewMode === 'COMPANY' ? 'text-amber-300' : 'text-slate-500'} />
          <span>Company-wise (પાર્ટી મુજબ)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('PRODUCT');
            setSearchParams({ view: 'product' });
          }}
          className={cn(
            'py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer',
            viewMode === 'PRODUCT'
              ? 'bg-[#1b4332] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <Package size={16} className={viewMode === 'PRODUCT' ? 'text-amber-300' : 'text-slate-500'} />
          <span>Product-wise (પ્રોડક્ટ મુજબ)</span>
        </button>
      </div>

      {/* Optional Today's Rate Quick Broadcast Helper */}
      {showRateBar && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-950">
              આજનો ભાવ સેટ કરો (WhatsApp બટન દબાવતા આ ભાવ મેસેજમાં આપમેળે જશે):
            </span>
            <button
              type="button"
              onClick={() => {
                setQuickProduct('');
                setQuickRate('');
              }}
              className="text-[11px] font-bold text-amber-800 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={quickProduct}
              onChange={(e) => setQuickProduct(e.target.value)}
              className="px-3 py-2 text-xs font-semibold bg-white border border-amber-300 rounded-xl text-slate-800 focus:outline-none"
            >
              <option value="">-- Select Product (Optional) --</option>
              {activeProducts.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name} {p.xfactory_rate ? `(₹${p.xfactory_rate})` : ''}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={quickRate}
              onChange={(e) => setQuickRate(e.target.value)}
              placeholder="Today's Rate (e.g. 1450 / BAG)"
              className="px-3 py-2 text-xs font-bold bg-white border border-amber-300 rounded-xl text-slate-900 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* VIEW 1: COMPANY-WISE FOLLOW-UP & PRODUCT MATRIX                 */}
      {/* ================================================================ */}
      {viewMode === 'COMPANY' && (
        <>
          {/* KPI Quick Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {[
              {
                key: 'ALL' as FollowupFilterTab,
                label: 'All Parties (બધી)',
                count: stats?.total_parties ?? totalCount,
                activeClass: 'bg-[#1b4332] text-white border-[#1b4332]',
                idleClass: 'bg-white text-slate-700 border-slate-200',
              },
              {
                key: 'DUE' as FollowupFilterTab,
                label: 'Due & Overdue (આજના + બાકી)',
                count: stats?.due_total ?? 0,
                activeClass: 'bg-rose-600 text-white border-rose-600',
                idleClass: 'bg-rose-50 text-rose-800 border-rose-200',
              },
              {
                key: 'TODAY' as FollowupFilterTab,
                label: 'Today (આજના)',
                count: stats?.today_due ?? 0,
                activeClass: 'bg-amber-500 text-slate-950 border-amber-500',
                idleClass: 'bg-amber-50 text-amber-900 border-amber-200',
              },
              {
                key: 'FOLLOWED_TODAY' as FollowupFilterTab,
                label: 'Done Today (આજે વાત થઈ)',
                count: stats?.followed_today ?? 0,
                activeClass: 'bg-emerald-700 text-white border-emerald-700',
                idleClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
              },
              {
                key: 'NEVER' as FollowupFilterTab,
                label: 'Pending First Call',
                count: stats?.never_followed ?? 0,
                activeClass: 'bg-slate-800 text-white border-slate-800',
                idleClass: 'bg-white text-slate-700 border-slate-200',
              },
              {
                key: 'UPCOMING' as FollowupFilterTab,
                label: 'Upcoming',
                count: stats?.upcoming ?? 0,
                activeClass: 'bg-sky-700 text-white border-sky-700',
                idleClass: 'bg-sky-50 text-sky-800 border-sky-200',
              },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setFilterTab(tab.key);
                  setSearchParams(tab.key === 'ALL' ? {} : { filter: tab.key.toLowerCase() });
                }}
                className={cn(
                  'px-3 py-2 rounded-xl border text-xs font-bold shrink-0 flex items-center gap-1.5 cursor-pointer transition-all shadow-2xs',
                  filterTab === tab.key ? tab.activeClass : tab.idleClass
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black',
                    filterTab === tab.key ? 'bg-black/20 text-white' : 'bg-black/10 text-slate-800'
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Search & Party Type / City Filters */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2.5">
            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search party name, code, mobile, city..."
                className="w-full pl-10 pr-9 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20 focus:border-[#1b4332] focus:bg-white font-medium text-slate-900"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setPartyType('ALL')}
                  className={cn(
                    'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                    partyType === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  )}
                >
                  All ({stats?.total_parties ?? '-'})
                </button>
                <button
                  type="button"
                  onClick={() => setPartyType('BUYER')}
                  className={cn(
                    'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                    partyType === 'BUYER' ? 'bg-[#1b4332] text-white shadow-xs' : 'text-slate-600'
                  )}
                >
                  Buyers ({stats?.buyers_count ?? '-'})
                </button>
                <button
                  type="button"
                  onClick={() => setPartyType('COMPANY_MILL')}
                  className={cn(
                    'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                    partyType === 'COMPANY_MILL' ? 'bg-[#1b4332] text-white shadow-xs' : 'text-slate-600'
                  )}
                >
                  Mills ({stats?.mills_count ?? '-'})
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <Filter size={13} className="text-slate-400" />
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Cities</option>
                  {(stats?.cities || []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Party Cards Grid */}
          {isLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              <RefreshCw className="animate-spin inline mr-2" size={16} />
              Loading parties...
            </div>
          ) : parties.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700">કોઈ પાર્ટી મળી નથી (No parties found)</p>
              <p className="text-xs text-slate-400">
                Try changing the filter tab or search keyword.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {parties.map((party) => {
                const dialNo = getCleanDialNumber(party);
                const isOverdue = Boolean(party.next_followup_date && party.next_followup_date < todayIso);
                const isTodayDue = Boolean(party.next_followup_date && party.next_followup_date === todayIso);
                const isUpcoming = Boolean(party.next_followup_date && party.next_followup_date > todayIso);
                const pSum = party.product_followup_summary;
                const totalProds = pSum?.total_products ?? activeProducts.length;
                const followedProds = pSum?.followed_up_count ?? 0;
                const pendingProds = pSum?.pending_followup_count ?? Math.max(0, totalProds - followedProds);
                const targetsSet = pSum?.targets_set_count ?? 0;
                const prodPct = totalProds > 0 ? Math.round((followedProds / totalProds) * 100) : 0;

                return (
                  <div
                    key={party.id}
                    className={cn(
                      'bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 transition-all',
                      isOverdue
                        ? 'border-rose-300 bg-rose-50/20'
                        : isTodayDue
                        ? 'border-amber-300 bg-amber-50/20'
                        : 'border-slate-200/90'
                    )}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                              {party.code}
                            </span>
                            <span
                              className={cn(
                                'text-[10px] font-bold px-2 py-0.5 rounded-full',
                                party.party_type === 'COMPANY_MILL'
                                  ? 'bg-purple-100 text-purple-700'
                                  : 'bg-emerald-100 text-emerald-800'
                              )}
                            >
                              {party.party_type === 'COMPANY_MILL' ? 'Mill' : 'Buyer'}
                            </span>
                            {party.city && (
                              <span className="text-[11px] text-slate-500 inline-flex items-center gap-0.5">
                                <MapPin size={10} />
                                {party.city}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/contacts/master?id=${party.id}`)}
                            className="mt-1 text-left font-bold text-sm text-slate-900 hover:text-[#1b4332] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <span className="break-words">{party.name}</span>
                            <ExternalLink size={12} className="text-slate-400 shrink-0" />
                          </button>
                        </div>

                        <div className="shrink-0">
                          {isOverdue && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold">
                              <AlertTriangle size={11} />
                              Overdue: {party.next_followup_date}
                            </span>
                          )}
                          {isTodayDue && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black">
                              <Clock size={11} />
                              TODAY DUE
                            </span>
                          )}
                          {isUpcoming && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold">
                              <Calendar size={11} />
                              {party.next_followup_date}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Mobile & Contact Person */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        {dialNo ? (
                          <span className="font-mono font-bold text-slate-800">📞 {party.mobile_1 || party.mobile_2}</span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[10px] bg-amber-100 text-amber-800 rounded font-semibold">
                            Mobile missing
                          </span>
                        )}
                        {party.contact_person_1 && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <User size={11} />
                            {party.contact_person_1}
                          </span>
                        )}
                      </div>

                      {/* Party-wise Product Follow-up & Target Progress Box */}
                      <div
                        onClick={() => {
                          setMatrixFilter('ALL');
                          setMatrixParty(party);
                        }}
                        className="bg-emerald-50/60 hover:bg-emerald-50 border border-emerald-200/80 rounded-xl p-2.5 space-y-1.5 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-emerald-950 flex items-center gap-1">
                            <Layers size={12} className="text-[#1b4332]" />
                            <span>Products: {followedProds}/{totalProds} Followed</span>
                          </span>
                          <span className="font-bold text-amber-800">
                            {pendingProds > 0 ? `${pendingProds} Pending` : 'All Done ✓'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-white rounded-full overflow-hidden border border-emerald-200/60">
                          <div
                            className="h-full bg-[#1b4332] rounded-full transition-all"
                            style={{ width: `${prodPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-600 font-semibold">
                          <span>🎯 Targets ({monthStr}): {targetsSet}/{totalProds} Set</span>
                          <span className="text-[#1b4332] font-bold underline">Manage All Products →</span>
                        </div>
                      </div>

                      {/* Last Follow-up Summary */}
                      {party.last_followup_at ? (
                        <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between text-slate-500">
                            <span className="font-bold text-slate-700">
                              Last: {party.last_followup_outcome || 'Follow-up'}
                            </span>
                            <span>{formatRelativeTime(party.last_followup_at)}</span>
                          </div>
                          {party.last_followup_note && (
                            <p className="text-slate-600 line-clamp-2">{party.last_followup_note}</p>
                          )}
                        </div>
                      ) : null}
                    </div>

                    {/* Touch-Friendly Mobile Action Buttons */}
                    <div className="space-y-2 pt-1 border-t border-slate-100">
                      <div className="grid grid-cols-3 gap-2">
                        {dialNo ? (
                          <a
                            href={`tel:${dialNo}`}
                            className="py-2 px-2 bg-sky-50 hover:bg-sky-100 active:scale-95 text-sky-800 border border-sky-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                          >
                            <Phone size={14} />
                            <span>Call</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toast.error('આ પાર્ટીનો મોબાઈલ નંબર Contact Master માં ઉમેરો.')}
                            className="py-2 px-2 bg-slate-100 text-slate-400 border border-slate-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-not-allowed"
                          >
                            <Phone size={14} />
                            <span>No No.</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleWhatsApp(party)}
                          className="py-2 px-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <MessageCircle size={14} />
                          <span>WhatsApp</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenLogModal(party)}
                          className="py-2 px-2 bg-[#1b4332] hover:bg-[#2d6a4f] active:scale-95 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <CheckCircle2 size={14} className="text-amber-300" />
                          <span>Follow-up</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMatrixFilter('PENDING_TARGET');
                            setMatrixParty(party);
                          }}
                          className="flex-1 py-1.5 px-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Target size={12} />
                          <span>Products &amp; Targets</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenHistory(party)}
                          className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <History size={12} />
                          <span>{party.followup_count || 0}</span>
                        </button>

                        {party.party_type === 'BUYER' && (
                          <button
                            type="button"
                            onClick={() => navigate(`/deals?mode=entry&buyer_id=${party.id}`)}
                            className="py-1.5 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Handshake size={12} />
                            <span>+ Sauda</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalCount > 30 && (
            <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>
                Showing {(page - 1) * 30 + 1}–{Math.min((page - 1) * 30 + parties.length, totalCount)} of {totalCount} parties
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span>
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================================================================ */}
      {/* VIEW 2: PRODUCT-WISE FOLLOW-UP & TARGET BOARD                   */}
      {/* ================================================================ */}
      {viewMode === 'PRODUCT' && (
        <div className="space-y-4">
          {/* Product Selector Strip (All Active Products with live counts) */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Package size={15} className="text-[#1b4332]" />
                <span>પ્રોડક્ટ પસંદ કરો (Select Product — {productBoardData?.products_summary?.length || 0} Active):</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500">Month: {monthStr}</span>
            </div>

            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {(productBoardData?.products_summary || []).map((ps) => {
                const isSelected = String(ps.product_id) === String(productBoardData?.selected_product?.product_id || selectedProductId);
                return (
                  <button
                    key={ps.product_id}
                    type="button"
                    onClick={() => setSelectedProductId(String(ps.product_id))}
                    className={cn(
                      'p-2.5 rounded-xl border text-left shrink-0 min-w-[175px] transition-all cursor-pointer space-y-1',
                      isSelected
                        ? 'bg-[#1b4332] text-white border-[#1b4332] shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                    )}
                  >
                    <div className="font-bold text-xs truncate">{ps.product_name}</div>
                    <div className={cn('text-[10px] flex items-center justify-between gap-2', isSelected ? 'text-emerald-100' : 'text-slate-500')}>
                      <span>FU: {ps.followed_up_parties}/{ps.total_parties}</span>
                      <span>Pending: {ps.pending_parties}</span>
                    </div>
                    <div className={cn('text-[10px] font-semibold', isSelected ? 'text-amber-300' : 'text-amber-800')}>
                      🎯 Targets: {ps.targets_set_parties} Set • {ps.pending_target_parties} Pending
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Product-level Filters & Search */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'ALL' as ProductPartyFilter, label: 'All Parties' },
                { key: 'PENDING_FOLLOWUP' as ProductPartyFilter, label: 'Pending Follow-up' },
                { key: 'FOLLOWED_UP' as ProductPartyFilter, label: 'Followed Up' },
                { key: 'PENDING_TARGET' as ProductPartyFilter, label: 'Pending Target' },
                { key: 'TARGET_SET' as ProductPartyFilter, label: 'Target Set' },
                { key: 'DUE' as ProductPartyFilter, label: 'Due / Overdue' },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setProductStatusFilter(st.key)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all',
                    productStatusFilter === st.key
                      ? 'bg-[#1b4332] text-white border-[#1b4332]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  )}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search party name, code, city, mobile..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                />
              </div>
              <select
                value={productPartyType}
                onChange={(e) => setProductPartyType(e.target.value as any)}
                className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
              >
                <option value="BUYER">Buyers Only</option>
                <option value="COMPANY_MILL">Mills Only</option>
                <option value="ALL">All Parties</option>
              </select>
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
              >
                <option value="ALL">All Cities</option>
                {(stats?.cities || []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Parties list for the selected Product */}
          {isLoadingProductBoard ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              <RefreshCw className="animate-spin inline mr-2" size={16} />
              Loading product-wise parties...
            </div>
          ) : !productBoardData?.parties?.length ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              No parties match the selected product &amp; filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {productBoardData.parties.map((row) => {
                const dialNo = getCleanDialNumber(row);
                const selProd = productBoardData.selected_product;
                const prodRate =
                  selProd?.rate_type === 'FOR' && selProd?.for_rate > 0
                    ? String(selProd.for_rate)
                    : selProd && selProd.xfactory_rate > 0
                    ? String(selProd.xfactory_rate)
                    : '';

                return (
                  <div
                    key={row.id}
                    className={cn(
                      'bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3',
                      row.followup.is_due
                        ? 'border-rose-300 bg-rose-50/20'
                        : row.followup.is_followed_up
                        ? 'border-emerald-200'
                        : 'border-slate-200'
                    )}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                              {row.code}
                            </span>
                            {row.city && (
                              <span className="text-[11px] text-slate-500 inline-flex items-center gap-0.5">
                                <MapPin size={10} />
                                {row.city}
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-sm text-slate-900 mt-1">{row.name}</p>
                          <p className="text-[11px] font-mono text-slate-600">
                            {dialNo ? `📞 ${row.mobile_1 || row.mobile_2}` : 'Mobile missing'}
                          </p>
                        </div>

                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 border',
                            row.followup.is_followed_up
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-amber-100 text-amber-900 border-amber-300'
                          )}
                        >
                          {row.followup.is_followed_up ? '✓ Followed Up' : '⏳ Pending'}
                        </span>
                      </div>

                      {/* Product-specific Follow-up & Purchase Info */}
                      <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100 text-[11px] space-y-1">
                        {row.followup.is_followed_up ? (
                          <>
                            <div className="flex items-center justify-between text-slate-600">
                              <span className="font-bold text-slate-800">{row.followup.last_outcome || 'Followed Up'}</span>
                              {row.followup.rate_quoted && (
                                <span className="font-mono font-bold text-emerald-800">{row.followup.rate_quoted}</span>
                              )}
                            </div>
                            {row.followup.notes && <p className="text-slate-600">{row.followup.notes}</p>}
                            {row.followup.next_followup_date && (
                              <div className={cn('font-semibold', row.followup.is_due ? 'text-rose-700' : 'text-amber-800')}>
                                Next Call: {row.followup.next_followup_date}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">
                            Not followed up yet for {selProd?.product_name}
                          </span>
                        )}

                        {row.purchase_history.is_mapped && (
                          <div className="pt-1 border-t border-slate-200/70 text-[10px] text-slate-600 flex items-center justify-between">
                            <span>Deals: {row.purchase_history.total_deals_count} ({row.purchase_history.total_quantity} BAG)</span>
                            <span>Last: ₹{row.purchase_history.last_rate}/{row.purchase_history.last_rate_unit}</span>
                          </div>
                        )}
                      </div>

                      {/* Monthly Target Progress for this Party + Product */}
                      <div className="bg-amber-50/50 rounded-xl p-2.5 border border-amber-200/70 text-[11px] space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">
                            🎯 Target ({monthStr}):
                          </span>
                          {row.target.has_target ? (
                            <span className="font-mono font-black text-emerald-900">
                              {row.target.actual_quantity} / {row.target.target_quantity} {row.target.target_unit} ({row.target.achievement_percentage}%)
                            </span>
                          ) : (
                            <span className="font-bold text-amber-800">Pending (Not Set)</span>
                          )}
                        </div>
                        {row.target.has_target && (
                          <div className="w-full h-1.5 bg-white rounded-full overflow-hidden border border-amber-200">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${Math.min(100, row.target.achievement_percentage)}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-100">
                      {dialNo ? (
                        <a
                          href={`tel:${dialNo}`}
                          className="py-2 bg-sky-50 text-sky-800 border border-sky-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1"
                        >
                          <Phone size={13} /> Call
                        </a>
                      ) : (
                        <span className="py-2 bg-slate-100 text-slate-400 rounded-xl text-[11px] font-semibold flex items-center justify-center">
                          No No.
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleWhatsApp(row, selProd?.product_name, prodRate)}
                        className="py-2 bg-emerald-600 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <MessageCircle size={13} /> WA
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleOpenLogModal(
                            toContactStub(row),
                            selProd ? [selProd.product_id] : []
                          )
                        }
                        className="py-2 bg-[#1b4332] text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Check size={13} className="text-amber-300" /> Follow
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          selProd &&
                          setTargetModalData({
                            contactId: row.id,
                            contactName: row.name,
                            productId: selProd.product_id,
                            productName: selProd.product_name,
                            qty: row.target.has_target ? String(row.target.target_quantity) : '',
                            unit: row.target.target_unit || selProd.price_unit || 'BAG',
                          })
                        }
                        className="py-2 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Target size={13} /> Target
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* MODAL: COMPANY-WISE PRODUCT MATRIX (All 7 Products: Follow-up & Pending Targets) */}
      {/* ================================================================ */}
      {matrixParty && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
          <div className="bg-white w-full sm:max-w-4xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-sm sm:text-base truncate flex items-center gap-2">
                  <Layers size={17} className="text-amber-300 shrink-0" />
                  <span>{matrixParty.name} — Product Follow-up &amp; Targets</span>
                </h3>
                <p className="text-[11px] text-emerald-100">
                  Code: {matrixParty.code} {matrixParty.city ? `• ${matrixParty.city}` : ''} • Month: {monthStr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMatrixParty(null)}
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Summary KPI Strip */}
            {matrixData && (
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold uppercase block">Total Products</span>
                    <span className="text-base font-black text-slate-900">{matrixData.summary.total_products}</span>
                  </div>
                  <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                    <span className="text-[10px] text-emerald-800 font-bold uppercase block">Followed Up</span>
                    <span className="text-base font-black text-emerald-900">{matrixData.summary.followed_up_count}</span>
                  </div>
                  <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-300">
                    <span className="text-[10px] text-amber-900 font-bold uppercase block">Pending Follow-up</span>
                    <span className="text-base font-black text-amber-900">{matrixData.summary.pending_followup_count}</span>
                  </div>
                  <div className="bg-sky-50 p-2.5 rounded-xl border border-sky-200">
                    <span className="text-[10px] text-sky-900 font-bold uppercase block">Targets Set / Pending</span>
                    <span className="text-base font-black text-sky-950">
                      {matrixData.summary.targets_set_count} / {matrixData.summary.targets_pending_count}
                    </span>
                  </div>
                </div>

                {/* Filter Chips + Bulk Target Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {[
                      { key: 'ALL' as MatrixFilter, label: `All (${matrixData.summary.total_products})` },
                      { key: 'FOLLOWED_UP' as MatrixFilter, label: `Followed Up (${matrixData.summary.followed_up_count})` },
                      { key: 'PENDING_FOLLOWUP' as MatrixFilter, label: `Pending Follow-up (${matrixData.summary.pending_followup_count})` },
                      { key: 'PENDING_TARGET' as MatrixFilter, label: `Pending Target (${matrixData.summary.targets_pending_count})` },
                      { key: 'TARGET_SET' as MatrixFilter, label: `Target Set (${matrixData.summary.targets_set_count})` },
                    ].map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => setMatrixFilter(chip.key)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer',
                          matrixFilter === chip.key
                            ? 'bg-[#1b4332] text-white border-[#1b4332]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        )}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={savingBulkTargets}
                    onClick={() => handleSaveMatrixBulkTargets(true)}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-[11px] font-black shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    {savingBulkTargets ? 'Saving...' : 'Save Pending Targets (બાકી ટાર્ગેટ સેવ કરો)'}
                  </button>
                </div>
              </div>
            )}

            {/* Products List */}
            <div className="p-4 overflow-y-auto flex-1 space-y-2.5">
              {isLoadingMatrix ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <RefreshCw className="animate-spin inline mr-2" size={16} />
                  Loading products matrix...
                </div>
              ) : filteredMatrixItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No products match this filter.
                </div>
              ) : (
                filteredMatrixItems.map((item) => {
                  const draft = draftTargets[item.product_id] || {
                    qty: '',
                    unit: item.target.target_unit || item.price_unit || 'BAG',
                  };
                  const defaultRate =
                    item.rate_type === 'FOR' && item.for_rate > 0
                      ? String(item.for_rate)
                      : item.xfactory_rate > 0
                      ? String(item.xfactory_rate)
                      : '';

                  return (
                    <div
                      key={item.product_id}
                      className={cn(
                        'p-3 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs',
                        item.followup.is_followed_up
                          ? 'bg-emerald-50/30 border-emerald-200'
                          : 'bg-amber-50/30 border-amber-200'
                      )}
                    >
                      {/* Product Info & Follow-up Status */}
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900">{item.product_name}</span>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                              item.followup.is_followed_up
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            )}
                          >
                            {item.followup.is_followed_up ? '✓ Followed Up' : '⏳ Pending Follow-up'}
                          </span>
                          {item.purchase_history.is_mapped && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                              Bought {item.purchase_history.total_deals_count}x ({item.purchase_history.total_quantity} BAG)
                            </span>
                          )}
                        </div>

                        {item.followup.is_followed_up ? (
                          <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>
                              Outcome: <strong className="text-slate-800">{item.followup.last_outcome}</strong>
                            </span>
                            {item.followup.rate_quoted && (
                              <span>
                                Quoted: <strong className="text-emerald-800 font-mono">{item.followup.rate_quoted}</strong>
                              </span>
                            )}
                            {item.followup.next_followup_date && (
                              <span className="text-amber-800 font-semibold">
                                Next: {item.followup.next_followup_date}
                              </span>
                            )}
                            {item.followup.notes && <span className="italic">• {item.followup.notes}</span>}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            No follow-up logged yet for this product.
                          </p>
                        )}

                        {item.target.has_target && (
                          <div className="text-[11px] text-emerald-900 font-semibold">
                            Actual this month: {item.target.actual_quantity} / {item.target.target_quantity}{' '}
                            {item.target.target_unit} ({item.target.achievement_percentage}%)
                          </div>
                        )}
                      </div>

                      {/* Target Input + Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-1">
                          <span className="text-[10px] font-bold text-slate-500">Target:</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={draft.qty}
                            onChange={(e) =>
                              setDraftTargets((prev) => ({
                                ...prev,
                                [item.product_id]: { ...draft, qty: e.target.value },
                              }))
                            }
                            placeholder="Qty"
                            className="w-16 text-xs font-bold font-mono text-slate-900 focus:outline-none"
                          />
                          <select
                            value={draft.unit}
                            onChange={(e) =>
                              setDraftTargets((prev) => ({
                                ...prev,
                                [item.product_id]: { ...draft, unit: e.target.value },
                              }))
                            }
                            className="text-[11px] font-bold text-slate-700 bg-transparent focus:outline-none"
                          >
                            <option value="BAG">BAG</option>
                            <option value="MAN">MAN</option>
                            <option value="TON">TON</option>
                            <option value="QUINTAL">QUINTAL</option>
                            <option value="KG">KG</option>
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleWhatsApp(matrixParty, item.product_name, defaultRate)}
                          className="p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                          title={`Send ${item.product_name} rate on WhatsApp`}
                        >
                          <MessageCircle size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenLogModal(matrixParty, [item.product_id])}
                          className="px-2.5 py-1.5 bg-[#1b4332] hover:bg-[#143427] text-white rounded-lg font-bold text-[11px] cursor-pointer"
                        >
                          Follow-up
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="p-3.5 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const pendingIds = (matrixData?.products || [])
                      .filter((p) => !p.followup.is_followed_up)
                      .map((p) => p.product_id);
                    handleOpenLogModal(matrixParty, pendingIds);
                  }}
                  className="px-3.5 py-2 bg-[#1b4332] text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  + Follow-up Pending Products ({matrixData?.summary.pending_followup_count || 0})
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingBulkTargets}
                  onClick={() => handleSaveMatrixBulkTargets(false)}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {savingBulkTargets ? 'Saving...' : 'Save All Targets'}
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixParty(null)}
                  className="px-4 py-2 bg-slate-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* MODAL: LOG FOLLOW-UP (Multi-product Checkboxes + Optional Target) */}
      {/* ================================================================ */}
      {selectedParty && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="font-bold text-sm truncate">Log Follow-up: {selectedParty.name}</h3>
                <p className="text-[11px] text-emerald-100">
                  Code: {selectedParty.code} {selectedParty.city ? `• ${selectedParty.city}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedParty(null)}
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveFollowup} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
              {/* Product Checkboxes */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Products Discussed (કઈ પ્રોડક્ટ્સ માટે વાત થઈ? — Multi-select)
                  </label>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    {selectedProductIds.length} Selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-xl">
                  {activeProducts.map((p) => {
                    const checked = selectedProductIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleProductInModal(p.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center gap-1 transition-all',
                          checked
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        )}
                      >
                        {checked && <Check size={11} />}
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Outcome Pills */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  વાતચીતનું પરિણામ (Call / Follow-up Result)*
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {OUTCOME_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setOutcome(opt.value)}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-all',
                        outcome === opt.value
                          ? 'bg-[#1b4332] text-white border-[#1b4332] shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Rate Quoted & Optional Monthly Target */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Rate Quoted (ભાવ ₹)
                  </label>
                  <input
                    type="text"
                    value={rateDiscussed}
                    onChange={(e) => setRateDiscussed(e.target.value)}
                    placeholder="e.g. ₹1450 / BAG"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Set Target Qty ({monthStr}) — Optional
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={modalTargetQty}
                      onChange={(e) => setModalTargetQty(e.target.value)}
                      placeholder="e.g. 200"
                      className="w-full px-3 py-2 text-xs font-bold font-mono border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                    />
                    <select
                      value={modalTargetUnit}
                      onChange={(e) => setModalTargetUnit(e.target.value)}
                      className="px-2 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white text-slate-800 shrink-0"
                    >
                      <option value="BAG">BAG</option>
                      <option value="MAN">MAN</option>
                      <option value="TON">TON</option>
                      <option value="QUINTAL">QUINTAL</option>
                      <option value="KG">KG</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Next Follow-up Quick Chips + Date Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Next Follow-up Date (આગળની ફોલો-અપ તારીખ)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    { label: 'Today', days: 0 },
                    { label: 'Tomorrow', days: 1 },
                    { label: '+3 Days', days: 3 },
                    { label: '+7 Days', days: 7 },
                    { label: '+15 Days', days: 15 },
                    { label: '+30 Days', days: 30 },
                  ].map((chip) => {
                    const targetIso = addDaysIso(chip.days);
                    const isSelected = !clearNextDate && nextFollowupDate === targetIso;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => {
                          setClearNextDate(false);
                          setNextFollowupDate(targetIso);
                        }}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer',
                          isSelected
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                        )}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setClearNextDate(true);
                      setNextFollowupDate('');
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer',
                      clearNextDate
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    )}
                  >
                    No Date
                  </button>
                </div>

                <input
                  type="date"
                  value={clearNextDate ? '' : nextFollowupDate}
                  onChange={(e) => {
                    setClearNextDate(!e.target.value);
                    setNextFollowupDate(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Discussion Remarks (વાતચીતની નોંધ)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="વેપારી સાથે શું વાત થઈ તે અહીં લખો..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedParty(null)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFollowup}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-[#1b4332] hover:bg-[#143427] rounded-xl shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {savingFollowup ? 'Saving...' : 'Save Follow-up (સેવ કરો)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* MODAL: QUICK SET TARGET FOR SINGLE PARTY + PRODUCT              */}
      {/* ================================================================ */}
      {targetModalData && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
          <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-amber-300" />
                <h3 className="font-bold text-sm">Set Monthly Target ({monthStr})</h3>
              </div>
              <button
                type="button"
                onClick={() => setTargetModalData(null)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveSingleTarget} className="p-5 space-y-3.5 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-0.5">
                <div className="font-bold text-slate-900">{targetModalData.contactName}</div>
                <div className="text-emerald-800 font-semibold">{targetModalData.productName}</div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Target Qty*</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    autoFocus
                    value={targetModalData.qty}
                    onChange={(e) => setTargetModalData({ ...targetModalData, qty: e.target.value })}
                    placeholder="e.g. 500"
                    className="w-full px-3 py-2 text-xs font-bold font-mono border border-slate-300 rounded-xl bg-white text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unit</label>
                  <select
                    value={targetModalData.unit}
                    onChange={(e) => setTargetModalData({ ...targetModalData, unit: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white text-slate-900"
                  >
                    <option value="BAG">BAG</option>
                    <option value="MAN">MAN</option>
                    <option value="TON">TON</option>
                    <option value="QUINTAL">QUINTAL</option>
                    <option value="KG">KG</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTargetModalData(null)}
                  className="px-4 py-2 bg-slate-100 rounded-xl font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSingleTarget}
                  className="px-5 py-2 bg-[#1b4332] text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingSingleTarget ? 'Saving...' : 'Save Target'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FOLLOW-UP HISTORY MODAL */}
      {historyParty && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <History size={17} className="text-amber-300 shrink-0" />
                <h3 className="font-bold text-sm truncate">History: {historyParty.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryParty(null)}
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 text-xs">
              {loadingHistory ? (
                <div className="py-8 text-center text-slate-400">Loading history...</div>
              ) : historyLogs.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  No follow-up calls logged yet for this party.
                </div>
              ) : (
                historyLogs.map((log) => (
                  <div key={log.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{formatDate(log.followup_date)} • {new Date(log.followup_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <span className="font-bold text-slate-700">{log.staff_name || 'Staff'}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{log.outcome}</span>
                      {(log.product_name || log.product_discussed) && (
                        <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-semibold">
                          {log.product_name || log.product_discussed}
                        </span>
                      )}
                      {log.rate_discussed && (
                        <span className="px-1.5 py-0.5 bg-amber-50 text-amber-900 border border-amber-200 rounded text-[10px] font-mono font-bold">
                          {log.rate_discussed}
                        </span>
                      )}
                    </div>
                    {log.notes && (
                      <p className="text-slate-700 bg-white p-2 rounded-lg border border-slate-200/70">{log.notes}</p>
                    )}
                    {log.next_followup_date && (
                      <div className="text-[11px] font-semibold text-amber-800">
                        Next Follow-up: {log.next_followup_date}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const target = historyParty;
                  const pId = historyProductId;
                  setHistoryParty(null);
                  handleOpenLogModal(target, pId ? [pId] : []);
                }}
                className="px-4 py-1.5 bg-[#1b4332] text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                + Log New Follow-up
              </button>
              <button
                type="button"
                onClick={() => setHistoryParty(null)}
                className="px-4 py-1.5 bg-slate-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PartyFollowupPage;
