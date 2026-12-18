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
} from 'lucide-react';
import { toast } from 'sonner';
import { contactsApi } from '@/api/contacts';
import { apiClient } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { Contact, ContactFollowUpLog, Product } from '@/types';
import { cn, formatWhatsAppUrl, formatDate, formatRelativeTime } from '@/lib/utils';

type FollowupFilterTab = 'ALL' | 'DUE' | 'TODAY' | 'OVERDUE' | 'NEVER' | 'FOLLOWED_TODAY' | 'UPCOMING';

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

  const initialTab = (searchParams.get('filter')?.toUpperCase() as FollowupFilterTab) || 'ALL';
  const [filterTab, setFilterTab] = useState<FollowupFilterTab>(initialTab);
  const [partyType, setPartyType] = useState<'ALL' | 'BUYER' | 'COMPANY_MILL'>('ALL');
  const [cityFilter, setCityFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);
  const [page, setPage] = useState(1);

  // Quick WhatsApp rate broadcast helper (optional)
  const [quickProduct, setQuickProduct] = useState('');
  const [quickRate, setQuickRate] = useState('');
  const [showRateBar, setShowRateBar] = useState(false);

  // Log Follow-up Modal state
  const [selectedParty, setSelectedParty] = useState<Contact | null>(null);
  const [outcome, setOutcome] = useState('Rate Given');
  const [productDiscussed, setProductDiscussed] = useState('');
  const [rateDiscussed, setRateDiscussed] = useState('');
  const [notes, setNotes] = useState('');
  const [nextFollowupDate, setNextFollowupDate] = useState(addDaysIso(3));
  const [clearNextDate, setClearNextDate] = useState(false);
  const [savingFollowup, setSavingFollowup] = useState(false);

  // History Modal state
  const [historyParty, setHistoryParty] = useState<Contact | null>(null);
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

  const { data: boardData, isLoading, refetch: refetchBoard } = useQuery({
    queryKey: ['party-followup-board', filterTab, partyType, cityFilter, debouncedSearch, page],
    queryFn: () =>
      contactsApi.getFollowUpBoard({
        filter_type: filterTab,
        party_type: partyType,
        city: cityFilter !== 'ALL' ? cityFilter : undefined,
        search: debouncedSearch || undefined,
        page,
        page_size: 30,
      }),
  });

  const { data: productsData } = useQuery({
    queryKey: ['products-list-followup'],
    queryFn: async () => {
      const res = await apiClient.get<any>('/products/', { params: { is_active: true } });
      return Array.isArray(res.data) ? res.data : (res.data.results as Product[]);
    },
  });

  const activeProducts: Product[] = productsData || [];
  const parties: Contact[] = boardData?.results || [];
  const totalCount = boardData?.count ?? parties.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / 30));

  const todayIso = new Date().toISOString().split('T')[0];

  const handleOpenLogModal = (party: Contact, preselectedOutcome?: string) => {
    setSelectedParty(party);
    setOutcome(preselectedOutcome || 'Rate Given');
    setProductDiscussed(quickProduct || '');
    setRateDiscussed(quickRate || '');
    setNotes('');
    setClearNextDate(false);
    setNextFollowupDate(addDaysIso(3));
  };

  const handleSaveFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty) return;

    try {
      setSavingFollowup(true);
      await contactsApi.logFollowUp(selectedParty.id, {
        outcome,
        product_discussed: productDiscussed.trim(),
        rate_discussed: rateDiscussed.trim(),
        notes: notes.trim(),
        next_followup_date: clearNextDate ? null : nextFollowupDate || null,
        clear_next_date: clearNextDate,
        staff_name: user?.name || 'Admin',
      });
      toast.success(`ફોલો-અપ સેવ થયું: ${selectedParty.name}`);
      setSelectedParty(null);
      queryClient.invalidateQueries({ queryKey: ['party-followup-board'] });
      queryClient.invalidateQueries({ queryKey: ['party-followup-stats'] });
      queryClient.invalidateQueries({ queryKey: ['contacts-view'] });
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save follow-up');
    } finally {
      setSavingFollowup(false);
    }
  };

  const handleOpenHistory = async (party: Contact) => {
    setHistoryParty(party);
    setHistoryLogs([]);
    setLoadingHistory(true);
    try {
      const logs = await contactsApi.getFollowUpHistory(party.id);
      setHistoryLogs(logs);
    } catch {
      toast.error('Failed to load follow-up history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleWhatsApp = (party: Contact) => {
    const mobile = party.mobile_1 || party.mobile_2 || party.phone_office_1;
    if (!mobile || party.is_placeholder_mobile) {
      toast.error('આ પાર્ટીનો સાચો મોબાઈલ નંબર સેવ નથી (Mobile missing).');
      return;
    }

    const rateLine = quickProduct
      ? `\nઆજનો ભાવ (${quickProduct}): ${quickRate ? `₹${quickRate}` : 'પૂછપરછ માટે રિપ્લાય કરશો'}`
      : quickRate
      ? `\nઆજનો ઓફર ભાવ: ₹${quickRate}`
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

  const getCleanDialNumber = (party: Contact) => {
    const raw = (!party.is_placeholder_mobile && party.mobile_1) || party.mobile_2 || party.phone_office_1 || '';
    return raw.replace(/[^\d+]/g, '');
  };

  const refreshAll = () => {
    refetchBoard();
    refetchStats();
  };

  return (
    <div className="space-y-4 pb-20 md:pb-10">
      {/* Header */}
      <div className="bg-white px-4 py-4 sm:px-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <PhoneCall className="text-[#1b4332] shrink-0" size={22} />
            <span>All Party Follow-up (તમામ પાર્ટી ફોલો-અપ)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            મોબાઈલથી તમારી બધી પાર્ટીઓને 1-ક્લિક Call, WhatsApp અને દૈનિક ફોલો-અપ નોંધ અહીંથી લો.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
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

      {/* KPI Quick Filter Pills (Horizontal Scrollable on Mobile) */}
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

      {/* Party Cards Grid (Mobile-First 1-col, Tablet 2-col, Desktop 3-col) */}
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
                {/* Card Header */}
                <div className="space-y-2">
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

                    {/* Follow-up Date Status Pill */}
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
                  ) : (
                    <div className="bg-slate-50/70 rounded-xl px-3 py-1.5 border border-dashed border-slate-200 text-[11px] text-slate-400">
                      No follow-up logged yet — tap &quot;Log Follow-up&quot; after calling.
                    </div>
                  )}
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
                      onClick={() => handleOpenHistory(party)}
                      className="flex-1 py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <History size={12} />
                      <span>History ({party.followup_count || 0})</span>
                    </button>

                    {party.party_type === 'BUYER' && (
                      <button
                        type="button"
                        onClick={() => navigate(`/deals?mode=entry&buyer_id=${party.id}`)}
                        className="flex-1 py-1.5 px-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Handshake size={12} />
                        <span>+ Sauda Entry</span>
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

      {/* LOG FOLLOW-UP MODAL (Mobile Bottom Sheet / Desktop Modal) */}
      {selectedParty && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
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

              {/* Product & Rate */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Product Discussed (પ્રોડક્ટ)
                  </label>
                  <input
                    type="text"
                    list="followup-products-list"
                    value={productDiscussed}
                    onChange={(e) => setProductDiscussed(e.target.value)}
                    placeholder="e.g. Kapas Khol"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                  />
                  <datalist id="followup-products-list">
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>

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

      {/* FOLLOW-UP HISTORY MODAL */}
      {historyParty && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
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
                      {log.product_discussed && (
                        <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-semibold">
                          {log.product_discussed}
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
                  setHistoryParty(null);
                  handleOpenLogModal(target);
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
