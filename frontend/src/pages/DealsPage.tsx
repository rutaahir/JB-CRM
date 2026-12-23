import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Handshake,
  Plus,
  Search,
  Filter,
  Trash2,
  Printer,
  Download,
  MessageCircle,
  AlertCircle,
  CheckCircle2,
  X,
  Settings,
  Calendar,
  Building2,
  User,
  Package,
  Hash,
  ExternalLink,
  Copy,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  FileSpreadsheet,
  Check,
  Share2,
} from 'lucide-react';
import { toast } from 'sonner';
import { dealsApi } from '@/api/deals';
import { contactsApi } from '@/api/contacts';
import { apiClient } from '@/api/client';
import { Deal, Contact, Product } from '@/types';
import { cn, formatWhatsAppUrl } from '@/lib/utils';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {
  ContractNoteOptions,
  printContractNote,
  downloadContractNotePdf,
  shareContractNoteOnWhatsApp,
} from '@/lib/contractNote';

interface SearchableContactSelectProps {
  contacts: Contact[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  dataTestId?: string;
  allowClear?: boolean;
  clearLabel?: string;
}

const SearchableContactSelect: React.FC<SearchableContactSelectProps> = ({
  contacts,
  value,
  onChange,
  placeholder,
  dataTestId,
  allowClear = false,
  clearLabel = 'All',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedContact = contacts.find((c) => c.id.toString() === value);

  useEffect(() => {
    const handleClickOutside = (e: Event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const filtered = contacts.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.code && c.code.toLowerCase().includes(q)) ||
      (c.city && c.city.toLowerCase().includes(q)) ||
      (c.area && c.area.toLowerCase().includes(q)) ||
      (c.mobile_1 && c.mobile_1.toLowerCase().includes(q)) ||
      (c.mobile_2 && c.mobile_2.toLowerCase().includes(q)) ||
      (c.contact_person_1 && c.contact_person_1.toLowerCase().includes(q))
    );
  });

  return (
    <div ref={wrapperRef} data-testid={dataTestId} className="relative w-full">
      <div
        role="combobox"
        aria-expanded={isOpen}
        tabIndex={0}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          } else if (e.key === 'Escape') {
            setIsOpen(false);
          }
        }}
        className="w-full px-3 py-2 sm:py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded flex items-center justify-between gap-2 cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
      >
        <span className={cn('truncate', selectedContact ? 'text-slate-900 font-bold' : 'text-slate-400')}>
          {selectedContact
            ? `${selectedContact.code} - ${selectedContact.name}${selectedContact.city ? ` (${selectedContact.city})` : ''}`
            : placeholder}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {allowClear && selectedContact && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setQuery('');
              }}
              className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
              title="Clear selection"
            >
              <X size={12} />
            </button>
          )}
          <span className="text-[10px] text-slate-400">▼</span>
        </div>
      </div>

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-xl overflow-hidden max-h-64 flex flex-col">
          <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1.5">
            <Search size={13} className="text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsOpen(false);
                } else if (e.key === 'Enter' && filtered.length > 0) {
                  e.preventDefault();
                  onChange(filtered[0].id.toString());
                  setIsOpen(false);
                  setQuery('');
                }
              }}
              placeholder="Search code, name, city or mobile..."
              className="w-full text-xs bg-transparent border-none outline-none font-medium text-slate-800 placeholder-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {allowClear && (
              <div
                onClick={() => {
                  onChange('');
                  setIsOpen(false);
                  setQuery('');
                }}
                className={cn(
                  'px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 font-semibold text-slate-600',
                  !value && 'bg-emerald-50/60 text-emerald-900 font-bold'
                )}
              >
                {clearLabel}
              </div>
            )}
            {filtered.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400">No matching contacts found</div>
            ) : (
              filtered.map((c) => (
                <div
                  key={c.id}
                  data-testid={`option-${c.code}`}
                  onClick={() => {
                    onChange(c.id.toString());
                    setIsOpen(false);
                    setQuery('');
                  }}
                  className={cn(
                    'px-3 py-2.5 sm:py-2 text-xs cursor-pointer hover:bg-emerald-50 flex items-center justify-between gap-2 transition-colors',
                    c.id.toString() === value ? 'bg-emerald-50/80 font-bold text-emerald-900' : 'text-slate-800'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 shrink-0">
                      {c.code}
                    </span>
                    <span className="truncate">{c.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400 font-normal">
                    {c.mobile_1 && !c.is_placeholder_mobile && (
                      <span className="font-mono hidden sm:inline">{c.mobile_1}</span>
                    )}
                    {c.city && <span>{c.city}</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface SearchableProductSelectProps {
  products: Product[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  dataTestId?: string;
  onAddNew?: () => void;
  allowClear?: boolean;
  clearLabel?: string;
}

const SearchableProductSelect: React.FC<SearchableProductSelectProps> = ({
  products,
  value,
  onChange,
  placeholder,
  dataTestId,
  onAddNew,
  allowClear = false,
  clearLabel = 'All Products',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedProduct = products.find((p) => p.id.toString() === value);

  useEffect(() => {
    const handleClickOutside = (e: Event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const filtered = products.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.brand && p.brand.toLowerCase().includes(q)) ||
      (p.notes && p.notes.toLowerCase().includes(q))
    );
  });

  return (
    <div ref={wrapperRef} data-testid={dataTestId} className="relative w-full">
      <div
        role="combobox"
        aria-expanded={isOpen}
        tabIndex={0}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          } else if (e.key === 'Escape') {
            setIsOpen(false);
          }
        }}
        className="w-full px-3 py-2 sm:py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded flex items-center justify-between gap-2 cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
      >
        <span className={cn('truncate', selectedProduct ? 'text-slate-900 font-bold' : 'text-slate-400')}>
          {selectedProduct
            ? `${selectedProduct.name}${selectedProduct.xfactory_rate ? ` (Ex-Fac: ₹${selectedProduct.xfactory_rate})` : ''}`
            : placeholder}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {allowClear && selectedProduct && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setQuery('');
              }}
              className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
              title="Clear selection"
            >
              <X size={12} />
            </button>
          )}
          <span className="text-[10px] text-slate-400">▼</span>
        </div>
      </div>

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-xl overflow-hidden max-h-64 flex flex-col">
          <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1.5">
            <Search size={13} className="text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsOpen(false);
                } else if (e.key === 'Enter' && filtered.length > 0) {
                  e.preventDefault();
                  onChange(filtered[0].id.toString());
                  setIsOpen(false);
                  setQuery('');
                }
              }}
              placeholder="Type product name to search..."
              className="w-full text-xs bg-transparent border-none outline-none font-medium text-slate-800 placeholder-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {allowClear && (
              <div
                onClick={() => {
                  onChange('');
                  setIsOpen(false);
                  setQuery('');
                }}
                className={cn(
                  'px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 font-semibold text-slate-600',
                  !value && 'bg-emerald-50/60 text-emerald-900 font-bold'
                )}
              >
                {clearLabel}
              </div>
            )}
            {filtered.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400">No matching products found</div>
            ) : (
              filtered.map((p) => (
                <div
                  key={p.id}
                  onClick={() => {
                    onChange(p.id.toString());
                    setIsOpen(false);
                    setQuery('');
                  }}
                  className={cn(
                    'px-3 py-2.5 sm:py-2 text-xs cursor-pointer hover:bg-emerald-50 flex items-center justify-between gap-2 transition-colors',
                    p.id.toString() === value ? 'bg-emerald-50/80 font-bold text-emerald-900' : 'text-slate-800'
                  )}
                >
                  <span className="truncate font-semibold">{p.name}</span>
                  {p.xfactory_rate ? (
                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded shrink-0">
                      ₹{p.xfactory_rate}
                    </span>
                  ) : null}
                </div>
              ))
            )}
          </div>
          {onAddNew && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onAddNew();
              }}
              className="w-full px-3 py-2 text-left text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-t border-emerald-200 cursor-pointer flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>+ નવી પ્રોડક્ટ ઉમેરો (+ Add New Product)...</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const DealsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const modeParam = searchParams.get('mode');
  const searchQueryParam = searchParams.get('search') || '';
  const prefillBuyerId = searchParams.get('buyer_id') || '';

  // Tab state: 'ENTRY' (F6), 'REGISTER' (F7), or 'TARGETS'
  const [activeTab, setActiveTab] = useState<'ENTRY' | 'REGISTER' | 'TARGETS'>(
    modeParam === 'entry' ? 'ENTRY' : modeParam === 'targets' ? 'TARGETS' : 'REGISTER'
  );

  useEffect(() => {
    if (modeParam === 'entry') {
      setActiveTab('ENTRY');
    } else if (modeParam === 'targets') {
      setActiveTab('TARGETS');
    } else {
      setActiveTab('REGISTER');
    }
  }, [modeParam]);

  // Sauda Register filters
  const [searchTerm, setSearchTerm] = useState(searchQueryParam);
  const [filterParty, setFilterParty] = useState('');
  const [filterCompany, setFilterCompany] = useState('');
  const [filterProduct, setFilterProduct] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // Deal pending deletion (ConfirmDialog)
  const [dealToDelete, setDealToDelete] = useState<Deal | null>(null);

  useEffect(() => {
    if (searchQueryParam) {
      setSearchTerm(searchQueryParam);
    }
  }, [searchQueryParam]);

  // Manage Products Modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [newProductName, setNewProductName] = useState('');

  // Success summary modal after saving a deal
  const [savedDealSummary, setSavedDealSummary] = useState<any | null>(null);

  // Form state for Sauda Entry (Single Delivery / Payment field + Vatav % or ₹/Bag)
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    buyer_contact_id: prefillBuyerId,
    company_contact_id: '',
    product_id: '',
    rate: '',
    rate_unit: 'BAG' as 'BAG' | 'મણ',
    quantity: '',
    quantity_unit: 'BAG' as 'BAG' | 'મણ',
    vatav_type: 'PERCENT' as 'PERCENT' | 'PER_BAG',
    vatav_percent: '0',
    delivery_payment_status: 'Pending',
  });

  useEffect(() => {
    if (prefillBuyerId) {
      setFormData((prev) => ({ ...prev, buyer_contact_id: prefillBuyerId }));
    }
  }, [prefillBuyerId]);

  const [saving, setSaving] = useState(false);

  // Import Excel state (Sauda Register)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  // Sauda Register pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Target tracking state (Module 6)
  const [targetMonth, setTargetMonth] = useState(new Date().toISOString().slice(0, 7));
  const [targetFilterBuyer, setTargetFilterBuyer] = useState('');
  const [targetFilterProduct, setTargetFilterProduct] = useState('');
  const [isSetTargetModalOpen, setIsSetTargetModalOpen] = useState(false);
  const [targetFormData, setTargetFormData] = useState<{
    id: number | null;
    buyer_contact: string;
    product: string;
    month_str: string;
    target_quantity: string;
    target_unit: string;
  }>({
    id: null,
    buyer_contact: '',
    product: '',
    month_str: new Date().toISOString().slice(0, 7),
    target_quantity: '',
    target_unit: 'BAG',
  });
  const [multiTargets, setMultiTargets] = useState<
    Record<number, { selected: boolean; qty: string; unit: string }>
  >({});

  const { data: targetsData, refetch: refetchTargets } = useQuery({
    queryKey: ['party-targets', targetMonth],
    queryFn: () => dealsApi.getPartyTargets({ month_str: targetMonth }),
  });

  const { data: mappingsData } = useQuery({
    queryKey: ['party-mappings'],
    queryFn: () => dealsApi.getPartyMappings(),
  });

  const targetsList = (Array.isArray(targetsData) ? targetsData : []).filter((t: any) => {
    if (targetFilterBuyer && String(t.buyer_contact) !== targetFilterBuyer) return false;
    if (targetFilterProduct && String(t.product) !== targetFilterProduct) return false;
    return true;
  });
  const mappingsList = (Array.isArray(mappingsData) ? mappingsData : []).filter((m: any) => {
    if (targetFilterBuyer && String(m.buyer_contact) !== targetFilterBuyer) return false;
    if (targetFilterProduct && String(m.product) !== targetFilterProduct) return false;
    return true;
  });

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetFormData.buyer_contact) {
      toast.error('Please select a Buyer Party');
      return;
    }

    try {
      if (targetFormData.id) {
        const tQty = parseFloat(targetFormData.target_quantity);
        if (isNaN(tQty) || tQty < 0) {
          toast.error('Please enter a valid target quantity');
          return;
        }
        await dealsApi.updatePartyTarget(targetFormData.id, {
          target_quantity: tQty,
          target_unit: targetFormData.target_unit || 'BAG',
          month_str: targetFormData.month_str,
        });
        toast.success('Monthly Target updated successfully!');
      } else {
        const selectedItems = Object.entries(multiTargets)
          .filter(([, cfg]) => cfg.selected && parseFloat(cfg.qty) > 0)
          .map(([prodId, cfg]) => ({
            product: Number(prodId),
            target_quantity: parseFloat(cfg.qty),
            target_unit: cfg.unit || 'BAG',
          }));

        if (selectedItems.length === 0) {
          toast.error('કૃપા કરી ઓછામાં ઓછી એક પ્રોડક્ટ પસંદ કરી ટાર્ગેટ સંખ્યા દાખલ કરો.');
          return;
        }

        const res = await dealsApi.bulkSavePartyTargets({
          buyer_contact: Number(targetFormData.buyer_contact),
          month_str: targetFormData.month_str,
          targets: selectedItems,
        });
        toast.success(res.message || `${selectedItems.length} પ્રોડક્ટ ટાર્ગેટ સેવ થયા!`);
      }
      setTargetMonth(targetFormData.month_str);
      setIsSetTargetModalOpen(false);
      setMultiTargets({});
      refetchTargets();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || err.response?.data?.error || 'Failed to save target');
    }
  };

  // Fetch all active contacts (Party Master) via unpaginated dropdown endpoint so search always finds every party
  const { data: dropdownContacts = [] } = useQuery({
    queryKey: ['contacts-dropdown-deals'],
    queryFn: () => contactsApi.getDropdownContacts(),
  });

  const millContacts = dropdownContacts.filter(
    (c) => c.party_type === 'COMPANY_MILL' || (c.party_type as any) === 'SELLER'
  );
  const buyerContacts = dropdownContacts.filter((c) => c.party_type === 'BUYER');

  // Fetch products
  const { data: productsData, refetch: refetchProducts } = useQuery({
    queryKey: ['products-list'],
    queryFn: async () => {
      const res = await apiClient.get<any>('/products/');
      return Array.isArray(res.data) ? res.data : (res.data.results as Product[]);
    },
  });

  const products = productsData || [];
  const activeProducts = products.filter((p) => p.is_active);

  // Reset to page 1 when register filters change
  useEffect(() => {
    setPage(1);
  }, [filterParty, filterCompany, filterProduct, filterStatus, filterDateFrom, filterDateTo, searchTerm, pageSize]);

  // Fetch deals for Sauda Register
  const { data: dealsData, isLoading: dealsLoading, refetch: refetchDeals } = useQuery({
    queryKey: [
      'deals-register',
      filterParty,
      filterCompany,
      filterProduct,
      filterStatus,
      filterDateFrom,
      filterDateTo,
      searchTerm,
      page,
      pageSize,
    ],
    queryFn: () =>
      dealsApi.getDeals({
        buyer_contact: filterParty || undefined,
        company_contact: filterCompany || undefined,
        product: filterProduct || undefined,
        status: filterStatus !== 'ALL' ? filterStatus : undefined,
        date_from: filterDateFrom || undefined,
        date_to: filterDateTo || undefined,
        search: searchTerm || undefined,
        page,
        page_size: pageSize,
      }),
  });

  const dealsList: Deal[] = Array.isArray(dealsData) ? dealsData : (dealsData?.results as Deal[]) || [];
  const totalDealsCount: number = Array.isArray(dealsData) ? dealsData.length : (dealsData?.count ?? dealsList.length);
  const totalPages = Math.max(1, Math.ceil(totalDealsCount / pageSize));

  // Delete deal mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => dealsApi.deleteDeal(id),
    onSuccess: () => {
      toast.success('Sauda deal deleted successfully');
      setDealToDelete(null);
      queryClient.invalidateQueries({ queryKey: ['deals-register'] });
      queryClient.invalidateQueries({ queryKey: ['deals-stats'] });
      queryClient.invalidateQueries({ queryKey: ['party-targets'] });
      queryClient.invalidateQueries({ queryKey: ['party-mappings'] });
      queryClient.invalidateQueries({ queryKey: ['pending-orders'] });
      queryClient.invalidateQueries({ queryKey: ['recoveries-party-summary'] });
      queryClient.invalidateQueries({ queryKey: ['recoveries-bills'] });
      queryClient.invalidateQueries({ queryKey: ['recoveries-stats'] });
    },
    onError: () => toast.error('Failed to delete deal'),
  });

  // Keyboard shortcut listener: F6 = Entry, F7 = Register, F10 = Save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F6') {
        e.preventDefault();
        setActiveTab('ENTRY');
        setSearchParams({ mode: 'entry' });
      } else if (e.key === 'F7') {
        e.preventDefault();
        setActiveTab('REGISTER');
        setSearchParams({ mode: 'register' });
      } else if (e.key === 'F10' && activeTab === 'ENTRY') {
        e.preventDefault();
        handleSubmitSauda();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, formData]);

  // Form submission handler
  const handleSubmitSauda = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!formData.buyer_contact_id) {
      toast.error('Please select a Buyer (Contact)!');
      return;
    }
    if (!formData.company_contact_id) {
      toast.error('Please select a Company / Mill (Contact)!');
      return;
    }
    if (!formData.product_id) {
      toast.error('Please select a Product!');
      return;
    }
    const rateNum = parseFloat(formData.rate);
    if (isNaN(rateNum) || rateNum <= 0) {
      toast.error('Please enter a valid Rate greater than 0!');
      return;
    }
    const qtyNum = parseInt(formData.quantity);
    if (isNaN(qtyNum) || qtyNum <= 0) {
      toast.error('Please enter a valid Quantity greater than 0!');
      return;
    }

    try {
      setSaving(true);
      const buyerObj = buyerContacts.find((c) => c.id.toString() === formData.buyer_contact_id);
      const millObj = millContacts.find((c) => c.id.toString() === formData.company_contact_id);
      const productObj = products.find((p) => p.id.toString() === formData.product_id);

      const payload: Partial<Deal> = {
        date: formData.date,
        buyer_contact: parseInt(formData.buyer_contact_id),
        buyer_name: buyerObj ? buyerObj.name : '',
        buyer_city: buyerObj ? (buyerObj.city || '') : '',
        company_contact: parseInt(formData.company_contact_id),
        seller_name: millObj ? millObj.name : '',
        product: parseInt(formData.product_id),
        product_name: productObj ? productObj.name : '',
        packaging: productObj ? (productObj.packaging_type || `${productObj.packing_size || 50} ${productObj.packing_unit || 'KG'} Bag`) : '50 kg Bag',
        rate: rateNum,
        rate_unit: formData.rate_unit,
        quantity: qtyNum,
        quantity_unit: formData.quantity_unit,
        vatav_type: formData.vatav_type,
        vatav_percent: parseFloat(formData.vatav_percent || '0') || 0,
        delivery_payment_status: formData.delivery_payment_status,
        delivery_status: formData.delivery_payment_status,
        payment_status: formData.delivery_payment_status,
        status: (formData.delivery_payment_status === 'Pending' ? 'BOOKED' : 'DELIVERED') as any,
      };

      const res = await dealsApi.createDeal(payload);
      toast.success(`Sauda #${res.deal_number} saved successfully!`);

      // Refresh queries
      queryClient.invalidateQueries({ queryKey: ['deals-register'] });
      queryClient.invalidateQueries({ queryKey: ['deals-stats'] });

      // Show success summary
      const sideEffects = (res as any).side_effects || {};
      setSavedDealSummary({
        deal: res,
        buyer: buyerObj,
        mill: millObj,
        product: productObj,
        mill_order_number: sideEffects.mill_order_number || res.mill_order_number || `MO-${res.deal_number}`,
        new_product_alert: sideEffects.new_product_alert,
        alert_message: sideEffects.alert_message,
        target_actual: sideEffects.target_actual,
        target_goal: sideEffects.target_goal,
        whatsapp_message_mill: sideEffects.whatsapp_message_mill || res.whatsapp_message_mill,
        whatsapp_message_buyer: sideEffects.whatsapp_message_buyer || res.whatsapp_message_buyer,
      });

      // Reset form
      setFormData({
        date: new Date().toISOString().split('T')[0],
        buyer_contact_id: '',
        company_contact_id: '',
        product_id: '',
        rate: '',
        rate_unit: 'BAG',
        quantity: '',
        quantity_unit: 'BAG',
        vatav_type: 'PERCENT',
        vatav_percent: '0',
        delivery_payment_status: 'Pending',
      });
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.response?.data?.message || 'Failed to save deal';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  // Add Product handler
  const handleAddProduct = async () => {
    if (!newProductName.trim()) {
      toast.error('Please enter a product name');
      return;
    }
    try {
      const res = await apiClient.post<Product>('/products/', { name: newProductName.trim(), is_active: true });
      toast.success(`Product '${newProductName.trim()}' added successfully!`);
      if (res.data?.id) {
        setFormData((prev) => ({ ...prev, product_id: String(res.data.id) }));
      }
      setNewProductName('');
      await refetchProducts();
      setIsProductModalOpen(false);
    } catch (err: any) {
      toast.error(err.response?.data?.name?.[0] || err.response?.data?.detail || 'Failed to add product');
    }
  };

  const handleDownloadContractPdf = async (options: ContractNoteOptions) => {
    try {
      const fileName = await downloadContractNotePdf(options);
      toast.success(`PDF downloaded: ${fileName}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate Contract Note PDF');
    }
  };

  const handleShareContractWhatsApp = async (
    options: ContractNoteOptions & { phone?: string; message?: string; partyLabel: string }
  ) => {
    const { partyLabel, ...shareOpts } = options;
    try {
      const result = await shareContractNoteOnWhatsApp(shareOpts);
      if (result === 'shared') {
        toast.success(`Contract Note PDF shared to ${partyLabel}!`);
      } else if (shareOpts.phone) {
        toast.success(`PDF downloaded! Attach it in ${partyLabel}'s WhatsApp chat.`);
      } else {
        toast.success(`PDF downloaded & ${partyLabel} message copied to clipboard!`);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.error(err);
      toast.error('Failed to share Contract Note PDF');
    }
  };

  // Toggle Product Active status
  const handleToggleProduct = async (prod: Product) => {
    try {
      await apiClient.patch(`/products/${prod.id}/`, { is_active: !prod.is_active });
      toast.success(`Product '${prod.name}' updated!`);
      refetchProducts();
    } catch (err: any) {
      toast.error('Failed to update product status');
    }
  };

  // Export Excel handler
  const handleExportExcel = () => {
    dealsApi.exportExcel({
      buyer_contact: filterParty,
      company_contact: filterCompany,
      product: filterProduct,
      status: filterStatus !== 'ALL' ? filterStatus : undefined,
      date_from: filterDateFrom,
      date_to: filterDateTo,
      search: searchTerm,
    });
    toast.success('Downloading Sauda Register Excel (UTF-8 BOM)...');
  };

  // Quick status toggle for deals in Sauda Register (Pending <-> Done)
  const handleStatusChange = async (dealId: number, newStatus: string) => {
    try {
      const isDone = newStatus === 'Done';
      await dealsApi.updateDeal(dealId, {
        delivery_payment_status: newStatus,
        delivery_status: isDone ? 'Done' : 'Pending',
        payment_status: isDone ? 'Done' : 'Pending',
        status: (isDone ? 'COMPLETED' : 'BOOKED') as any,
      });
      toast.success(`Status updated to '${newStatus}'!`);
      queryClient.invalidateQueries({ queryKey: ['deals-register'] });
      queryClient.invalidateQueries({ queryKey: ['deals-stats'] });
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to update deal status');
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Title & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-5 py-3.5 rounded-xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Handshake className="text-[#1b4332]" size={22} />
            Sauda Management (Deal Entry & Register)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Module 3: Automatic Mill Order, Pending Order, Product Mapping & Target Tracking
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            onClick={() => {
              setActiveTab('ENTRY');
              setSearchParams({ mode: 'entry' });
            }}
            className={cn(
              'px-4 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              activeTab === 'ENTRY'
                ? 'bg-[#1b4332] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            )}
          >
            <Plus size={14} />
            Sauda Entry <span className="opacity-80 text-[10px] ml-0.5">(F6)</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('REGISTER');
              setSearchParams({ mode: 'register' });
            }}
            className={cn(
              'px-4 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              activeTab === 'REGISTER'
                ? 'bg-[#1b4332] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            )}
          >
            <Calendar size={14} />
            Sauda Register <span className="opacity-80 text-[10px] ml-0.5">(F7)</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('TARGETS');
              setSearchParams({ mode: 'targets' });
            }}
            className={cn(
              'px-4 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              activeTab === 'TARGETS'
                ? 'bg-[#1b4332] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            )}
          >
            <SlidersHorizontal size={14} />
            Target Tracking <span className="opacity-80 text-[10px] ml-0.5">(ટાર્ગેટ)</span>
          </button>
        </div>
      </div>

      {/* TAB 1: SAUDA ENTRY (F6) */}
      {activeTab === 'ENTRY' && (
        <div className="w-full">
          <form
            onSubmit={handleSubmitSauda}
            className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden"
          >
            {/* Header banner */}
            <div className="bg-[#1b4332] text-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm tracking-wide">NEW SAUDA DEAL ENTRY</span>
                <span className="text-[11px] bg-emerald-800/80 px-2 py-0.5 rounded text-emerald-100 font-semibold border border-emerald-700">
                  Shortcut: F10 to Save
                </span>
              </div>
              <div className="text-xs text-emerald-100 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Database Saving
              </div>
            </div>

            <div className="p-4 sm:p-6 space-y-4 bg-slate-50/50">
              {/* Row 1: Deal Date & Deal Number (Auto) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    *Deal Date:
                  </label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none"
                    required
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    Deal Number:
                  </label>
                  <input
                    type="text"
                    value="[Auto-generated on Save: SD-YYYYMMDD-XXXX]"
                    disabled
                    className="w-full px-3 py-1.5 text-xs font-semibold bg-slate-100 border border-slate-300 text-slate-500 rounded cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Row 2: Buyer (Contact Type BUYER) - Searchable Dropdown */}
              <div className="grid grid-cols-1 gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    *Buyer (Party):
                  </label>
                  <div className="w-full">
                    <SearchableContactSelect
                      dataTestId="buyer-select"
                      contacts={buyerContacts}
                      value={formData.buyer_contact_id}
                      onChange={(id) => setFormData({ ...formData, buyer_contact_id: id })}
                      placeholder="-- Select or type to search Buyer from Party Master --"
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Seller (Contact Type COMPANY_MILL) - Searchable Dropdown */}
              <div className="grid grid-cols-1 gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    *Seller:
                  </label>
                  <div className="w-full">
                    <SearchableContactSelect
                      dataTestId="mill-select"
                      contacts={millContacts}
                      value={formData.company_contact_id}
                      onChange={(id) => setFormData({ ...formData, company_contact_id: id })}
                      placeholder="-- Select or type to search Seller --"
                    />
                  </div>
                </div>
              </div>

              {/* Row 4: Product with Manage Products link */}
              <div className="grid grid-cols-1 gap-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    *Product:
                  </label>
                  <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex-1">
                      <SearchableProductSelect
                        dataTestId="product-select"
                        products={activeProducts}
                        value={formData.product_id}
                        placeholder="-- Select or type to search Product --"
                        onAddNew={() => setIsProductModalOpen(true)}
                        onChange={(pId) => {
                          const found = products.find((p) => p.id.toString() === pId);
                          const defaultRate =
                            found?.rate_type === 'FOR' && Number(found?.for_rate || 0) > 0
                              ? String(found.for_rate)
                              : found?.xfactory_rate && Number(found.xfactory_rate) > 0
                              ? String(found.xfactory_rate)
                              : found?.for_rate && Number(found.for_rate) > 0
                              ? String(found.for_rate)
                              : '';
                          setFormData((prev) => ({
                            ...prev,
                            product_id: pId,
                            rate: prev.rate || defaultRate,
                            rate_unit: (found?.price_unit as any) || prev.rate_unit || 'BAG',
                            vatav_type: (found?.vatav_type as 'PERCENT' | 'PER_BAG') || 'PERCENT',
                            vatav_percent: found?.vatav_percent !== undefined ? String(found.vatav_percent) : '0',
                          }));
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsProductModalOpen(true)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded shrink-0 flex items-center gap-1 cursor-pointer"
                      title="Add, edit or deactivate commodity products"
                    >
                      <Plus size={13} />
                      Manage Products
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 5: Rate + Rate Unit & Quantity + Quantity Unit */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Rate */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    *Rate (₹):
                  </label>
                  <div className="flex-1 flex items-center gap-1.5">
                    <input
                      data-testid="rate-input"
                      type="number"
                      step="0.01"
                      value={formData.rate}
                      onChange={(e) => setFormData({ ...formData, rate: e.target.value })}
                      placeholder="e.g. 1250"
                      className="w-full px-3 py-1.5 text-xs font-bold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none"
                      required
                    />
                    <select
                      value={formData.rate_unit}
                      onChange={(e) => setFormData({ ...formData, rate_unit: e.target.value as any })}
                      className="w-28 px-2 py-1.5 text-xs font-bold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none shrink-0"
                    >
                      <option value="BAG">₹ / BAG</option>
                      <option value="મણ">₹ / મણ</option>
                      <option value="TON">₹ / TON</option>
                      <option value="QUINTAL">₹ / QUINTAL</option>
                      <option value="KG">₹ / KG</option>
                    </select>
                  </div>
                </div>

                {/* Quantity */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    *Quantity:
                  </label>
                  <div className="flex-1 flex items-center gap-1.5">
                    <input
                      data-testid="quantity-input"
                      type="number"
                      value={formData.quantity}
                      onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                      placeholder="e.g. 100"
                      className="w-full px-3 py-1.5 text-xs font-bold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none"
                      required
                    />
                    <select
                      data-testid="quantity-unit-select"
                      value={formData.quantity_unit}
                      onChange={(e) => setFormData({ ...formData, quantity_unit: e.target.value as any })}
                      className="w-28 px-2 py-1.5 text-xs font-bold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none shrink-0"
                    >
                      <option value="BAG">BAG</option>
                      <option value="મણ">મણ</option>
                      <option value="TON">TON</option>
                      <option value="QUINTAL">QUINTAL</option>
                      <option value="KG">KG</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Row 6: Delivery / Payment Status & Vatav (%) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    Delivery / Payment:
                  </label>
                  <select
                    value={formData.delivery_payment_status}
                    onChange={(e) => setFormData({ ...formData, delivery_payment_status: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none"
                  >
                    <option value="Pending">Pending (Default)</option>
                    <option value="Done">Done</option>
                  </select>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label className="sm:w-32 text-xs font-bold text-slate-700 sm:text-right shrink-0">
                    વટાવ (Vatav):
                  </label>
                  <div className="flex-1 flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={formData.vatav_type === 'PERCENT' ? '100' : undefined}
                      value={formData.vatav_percent}
                      onChange={(e) => setFormData({ ...formData, vatav_percent: e.target.value })}
                      placeholder={formData.vatav_type === 'PER_BAG' ? 'e.g. 10' : 'e.g. 1'}
                      className="w-full px-3 py-1.5 text-xs font-bold border border-slate-300 bg-white text-amber-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none"
                    />
                    <select
                      data-testid="vatav-type-select"
                      value={formData.vatav_type}
                      onChange={(e) => setFormData({ ...formData, vatav_type: e.target.value as 'PERCENT' | 'PER_BAG' })}
                      className="w-28 px-2 py-1.5 text-xs font-bold border border-slate-300 bg-white text-slate-800 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none shrink-0"
                    >
                      <option value="PERCENT">%</option>
                      <option value="PER_BAG">₹ / Bag</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Form Action Buttons */}
            <div className="px-4 sm:px-6 py-4 bg-slate-100/90 border-t border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-500 font-medium">
                Automatic: Mill Order + Pending Order + Product Mapping + Target Actual
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setFormData({
                      date: new Date().toISOString().split('T')[0],
                      buyer_contact_id: '',
                      company_contact_id: '',
                      product_id: '',
                      rate: '',
                      rate_unit: 'BAG',
                      quantity: '',
                      quantity_unit: 'BAG',
                      vatav_type: 'PERCENT',
                      vatav_percent: '0',
                      delivery_payment_status: 'Pending',
                    })
                  }
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded shadow-xs"
                >
                  Clear Form
                </button>
                <button
                  data-testid="save-deal-btn"
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 text-xs font-bold text-white bg-[#1b4332] hover:bg-[#143427] rounded shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={14} />
                  )}
                  Save Sauda Deal (F10)
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: SAUDA REGISTER (F7) */}
      {activeTab === 'REGISTER' && (
        <div className="space-y-4">
          {/* Register Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <SlidersHorizontal size={16} className="text-[#1b4332]" />
                Filter Sauda Register:
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setImportFile(null);
                    setIsImportModalOpen(true);
                  }}
                  className="px-3.5 py-1.5 bg-[#1b4332] hover:bg-[#143427] text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Import Sauda Deals from Excel (.xlsx) or CSV (.csv)"
                >
                  <Upload size={14} />
                  Import Excel / CSV
                </button>
                <button
                  onClick={handleExportExcel}
                  className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Export Sauda Register to CSV with UTF-8 BOM"
                >
                  <Download size={14} />
                  Export Excel (UTF-8 BOM)
                </button>
                <button
                  onClick={() => {
                    setFilterParty('');
                    setFilterCompany('');
                    setFilterProduct('');
                    setFilterStatus('ALL');
                    setFilterDateFrom('');
                    setFilterDateTo('');
                    setSearchTerm('');
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold border border-slate-200"
                >
                  Reset Filters
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Buyer / Party Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Buyer Party:</label>
                <SearchableContactSelect
                  contacts={buyerContacts}
                  value={filterParty}
                  onChange={setFilterParty}
                  placeholder="All Buyers"
                  allowClear
                  clearLabel="All Buyers"
                />
              </div>

              {/* Company / Mill Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Company / Mill:</label>
                <SearchableContactSelect
                  contacts={millContacts}
                  value={filterCompany}
                  onChange={setFilterCompany}
                  placeholder="All Mills / Companies"
                  allowClear
                  clearLabel="All Mills / Companies"
                />
              </div>

              {/* Product Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Product:</label>
                <SearchableProductSelect
                  products={products}
                  value={filterProduct}
                  onChange={setFilterProduct}
                  placeholder="All Products"
                  allowClear
                  clearLabel="All Products"
                />
              </div>

              {/* Status Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status:</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800 focus:outline-none focus:border-emerald-600"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="BOOKED">Booked</option>
                  <option value="Dispatched">Dispatched</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              {/* Search text */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Search Keyword:</label>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Sauda #, party, city..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Sauda Register Mobile Card View */}
          <div className="md:hidden space-y-3">
            {dealsLoading ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                <div className="w-7 h-7 border-2 border-emerald-500/20 border-t-emerald-600 rounded-full animate-spin mx-auto mb-2" />
                Loading Sauda Register...
              </div>
            ) : dealsList.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                No Sauda Deals match your filter criteria.
              </div>
            ) : (
              dealsList.map((deal) => {
                const cName =
                  deal.company_contact_name ||
                  (deal as any).company_contact?.name ||
                  deal.seller_name ||
                  '-';
                const bName =
                  deal.buyer_contact_name ||
                  (deal as any).buyer_contact?.name ||
                  deal.buyer_name ||
                  '-';
                const bCity = deal.buyer_city ? ` (${deal.buyer_city})` : '';
                const pName = deal.product_name_display || deal.product_name || '-';
                const moNum = deal.mill_order_number || `MO-${deal.deal_number}`;
                const statusVal = deal.delivery_payment_status || deal.delivery_status || deal.status || 'Pending';
                const unitsMatch = deal.rate_unit === deal.quantity_unit;
                const hasGross = unitsMatch && deal.gross_amount !== null && deal.gross_amount !== undefined && !isNaN(Number(deal.gross_amount));

                return (
                  <div key={deal.id} className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#1b4332]">{deal.deal_number}</span>
                        <div className="text-[11px] text-slate-400">{deal.date} • {moNum}</div>
                      </div>
                      <select
                        value={statusVal === 'Done' || statusVal === 'Completed' || statusVal === 'DELIVERED' ? 'Done' : 'Pending'}
                        onChange={(e) => handleStatusChange(deal.id, e.target.value)}
                        className={cn(
                          'px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer outline-none',
                          statusVal === 'Done' || statusVal === 'Completed' || statusVal === 'DELIVERED'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        )}
                      >
                        <option value="Pending">⏳ Pending</option>
                        <option value="Done">✓ Done</option>
                      </select>
                    </div>

                    <div className="space-y-1 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Buyer:</span>
                        <span className="font-bold text-slate-900 text-right">{bName}{bCity}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Mill:</span>
                        <span className="font-semibold text-slate-700 text-right">{cName}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Product:</span>
                        <span className="font-semibold text-slate-800 text-right">{pName}</span>
                      </div>
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/70">
                        <span className="font-bold text-slate-800">{deal.quantity} {deal.quantity_unit || 'BAG'} @ ₹{deal.rate} / {deal.rate_unit || 'BAG'}</span>
                        <span className="font-black text-emerald-800">
                          {hasGross ? `₹${Number(deal.gross_amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : 'Mixed units'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            const buyerObj = buyerContacts.find((c) => c.id === deal.buyer_contact);
                            const millObj = millContacts.find((c) => c.id === deal.company_contact);
                            const productObj = products.find((p) => p.id === deal.product);
                            printContractNote({ deal, buyer: buyerObj, mill: millObj, product: productObj });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <Printer size={12} /> Print
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const buyerObj = buyerContacts.find((c) => c.id === deal.buyer_contact);
                            const millObj = millContacts.find((c) => c.id === deal.company_contact);
                            const productObj = products.find((p) => p.id === deal.product);
                            handleDownloadContractPdf({ deal, buyer: buyerObj, mill: millObj, product: productObj });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <Download size={12} /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const buyerObj = buyerContacts.find((c) => c.id === deal.buyer_contact);
                            const millObj = millContacts.find((c) => c.id === deal.company_contact);
                            const productObj = products.find((p) => p.id === deal.product);
                            const msg =
                              deal.whatsapp_message_buyer ||
                              `*JALARAM BROKERS - SAUDA CONFIRMATION*\nSauda No: ${deal.deal_number}\nDate: ${deal.date}\nProduct: ${pName}\nQty: ${deal.quantity} ${deal.quantity_unit || 'BAG'}\nRate: ₹${deal.rate} / ${deal.rate_unit || 'BAG'}`;
                            const phone = deal.buyer_mobile || (deal as any).buyer_contact?.mobile_1 || buyerObj?.mobile_1 || '';
                            handleShareContractWhatsApp({ deal, buyer: buyerObj, mill: millObj, product: productObj, phone, message: msg, partyLabel: 'Buyer' });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <MessageCircle size={12} /> Send
                        </button>
                      </div>
                      <button
                        type="button"
                        data-testid={`delete-deal-mobile-${deal.id}`}
                        onClick={() => setDealToDelete(deal)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        title="Delete Sauda Deal"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Sauda Register Table (Desktop) */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-3">Sauda # & Date</th>
                    <th className="py-3 px-3">Company / Mill</th>
                    <th className="py-3 px-3">Buyer Party (Station)</th>
                    <th className="py-3 px-3">Product</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Rate</th>
                    <th className="py-3 px-3 text-right">Gross Amount</th>
                    <th className="py-3 px-3 text-center">Mill Order #</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dealsLoading ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        <div className="w-8 h-8 border-3 border-emerald-500/20 border-t-emerald-600 rounded-full animate-spin mx-auto mb-2" />
                        Loading Sauda Register...
                      </td>
                    </tr>
                  ) : dealsList.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        No Sauda Deals match your filter criteria.
                      </td>
                    </tr>
                  ) : (
                    dealsList.map((deal) => {
                      const cName =
                        deal.company_contact_name ||
                        (deal as any).company_contact?.name ||
                        deal.seller_name ||
                        '-';
                      const bName =
                        deal.buyer_contact_name ||
                        (deal as any).buyer_contact?.name ||
                        deal.buyer_name ||
                        '-';
                      const bCity = deal.buyer_city ? ` (${deal.buyer_city})` : '';
                      const pName = deal.product_name_display || deal.product_name || '-';
                      const moNum = deal.mill_order_number || `MO-${deal.deal_number}`;
                      const statusVal = deal.delivery_payment_status || deal.delivery_status || deal.status || 'Pending';
                      const unitsMatch = deal.rate_unit === deal.quantity_unit;
                      const hasGross = unitsMatch && deal.gross_amount !== null && deal.gross_amount !== undefined && !isNaN(Number(deal.gross_amount));

                      return (
                        <tr key={deal.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                            <span className="text-[#1b4332]">{deal.deal_number}</span>
                            <div className="text-[10px] text-slate-400 font-normal">{deal.date}</div>
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-800">{cName}</td>
                          <td className="py-3 px-3 font-semibold text-slate-800">
                            {bName}
                            <span className="text-slate-400 font-normal">{bCity}</span>
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-700">{pName}</td>
                          <td className="py-3 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            {deal.quantity} {deal.quantity_unit || 'BAG'}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            <div>₹{deal.rate} / {deal.rate_unit || 'BAG'}</div>
                            {Number(deal.vatav_percent || 0) > 0 && (
                              <div className="text-[10px] font-semibold text-amber-800">
                                Vatav:{' '}
                                {(deal.vatav_type || deal.product_vatav_type) === 'PER_BAG'
                                  ? `₹${Number(deal.vatav_percent)}/Bag`
                                  : `${Number(deal.vatav_percent)}%`}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-bold whitespace-nowrap">
                            {hasGross ? (
                              <span className="text-emerald-800">
                                ₹{Number(deal.gross_amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200" title="Units differ - rate not multiplied per client rule">
                                Mixed units
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                              {moNum}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <select
                              value={statusVal === 'Done' || statusVal === 'Completed' || statusVal === 'DELIVERED' ? 'Done' : 'Pending'}
                              onChange={(e) => handleStatusChange(deal.id, e.target.value)}
                              className={cn(
                                'px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer outline-none transition-all shadow-2xs select-none',
                                statusVal === 'Done' || statusVal === 'Completed' || statusVal === 'DELIVERED'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                              )}
                              title="Click to change status: Pending or Done"
                            >
                              <option value="Pending">⏳ Pending</option>
                              <option value="Done">✓ Done</option>
                            </select>
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const buyerObj = buyerContacts.find((c) => c.id === deal.buyer_contact);
                                  const millObj = millContacts.find((c) => c.id === deal.company_contact);
                                  const productObj = products.find((p) => p.id === deal.product);
                                  printContractNote({
                                    deal,
                                    buyer: buyerObj,
                                    mill: millObj,
                                    product: productObj,
                                  });
                                }}
                                className="text-sky-700 hover:text-sky-900 inline-flex items-center gap-1 font-bold text-[11px] cursor-pointer"
                                title="Print Contract Note"
                              >
                                <Printer size={14} className="text-sky-600" />
                                Print
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const buyerObj = buyerContacts.find((c) => c.id === deal.buyer_contact);
                                  const millObj = millContacts.find((c) => c.id === deal.company_contact);
                                  const productObj = products.find((p) => p.id === deal.product);
                                  handleDownloadContractPdf({
                                    deal,
                                    buyer: buyerObj,
                                    mill: millObj,
                                    product: productObj,
                                  });
                                }}
                                className="text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 font-bold text-[11px] cursor-pointer"
                                title="Download Contract Note PDF"
                              >
                                <Download size={14} className="text-indigo-600" />
                                PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const buyerObj = buyerContacts.find((c) => c.id === deal.buyer_contact);
                                  const millObj = millContacts.find((c) => c.id === deal.company_contact);
                                  const productObj = products.find((p) => p.id === deal.product);
                                  const msg =
                                    deal.whatsapp_message_buyer ||
                                    `*JALARAM BROKERS - SAUDA CONFIRMATION*\nSauda No: ${deal.deal_number}\nDate: ${deal.date}\nProduct: ${pName}\nQty: ${deal.quantity} ${deal.quantity_unit || 'BAG'}\nRate: ₹${deal.rate} / ${deal.rate_unit || 'BAG'}`;
                                  const phone =
                                    deal.buyer_mobile ||
                                    (deal as any).buyer_contact?.mobile_1 ||
                                    buyerObj?.mobile_1 ||
                                    '';
                                  handleShareContractWhatsApp({
                                    deal,
                                    buyer: buyerObj,
                                    mill: millObj,
                                    product: productObj,
                                    phone,
                                    message: msg,
                                    partyLabel: 'Buyer',
                                  });
                                }}
                                className="text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-1 font-bold text-[11px] cursor-pointer"
                                title="Share Contract Note PDF on WhatsApp"
                              >
                                <MessageCircle size={14} className="text-emerald-600" />
                                Send
                              </button>
                              <button
                                type="button"
                                data-testid={`delete-deal-${deal.id}`}
                                onClick={() => setDealToDelete(deal)}
                                className="text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-1.5 py-1 rounded inline-flex items-center gap-1 font-bold text-[11px] cursor-pointer transition-colors"
                                title="Delete Sauda Deal"
                              >
                                <Trash2 size={14} />
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Table footer count & pagination */}
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 font-semibold">
              <div>
                {totalDealsCount > 0 ? (
                  <>
                    Showing {(page - 1) * pageSize + 1}–{Math.min((page - 1) * pageSize + dealsList.length, totalDealsCount)} of{' '}
                    <span className="font-bold text-slate-900">{totalDealsCount}</span> deals
                  </>
                ) : (
                  'Showing 0 deals'
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500">Rows:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={250}>250</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Prev
                  </button>
                  <span className="px-2 text-slate-700">
                    Page <span className="font-bold">{page}</span> of <span className="font-bold">{totalPages}</span>
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TARGET TRACKING & PRODUCT AUTO-MAPPING */}
      {activeTab === 'TARGETS' && (
        <div className="space-y-4 w-full">
          {/* Header Card */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <SlidersHorizontal className="text-[#1b4332]" size={18} />
                Party-wise Product Target & Monthly Progress (પાર્ટી પ્રોડક્ટ ટાર્ગેટ)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rule 4: Targets are set manually per Party & Commodity. Deals automatically accumulate toward target actuals.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/followups')}
                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1"
              >
                <Building2 size={13} />
                <span>Company Follow-up</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/followups?view=product')}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1"
              >
                <Package size={13} />
                <span>Product-wise</span>
              </button>
              <label className="text-xs font-bold text-slate-700">Month:</label>
              <input
                type="month"
                value={targetMonth}
                onChange={(e) => setTargetMonth(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 font-semibold focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
              />
              <button
                type="button"
                onClick={() => {
                  setTargetFormData({
                    id: null,
                    buyer_contact: targetFilterBuyer || '',
                    product: '',
                    month_str: targetMonth,
                    target_quantity: '',
                    target_unit: 'BAG',
                  });
                  setMultiTargets({});
                  setIsSetTargetModalOpen(true);
                }}
                className="px-3.5 py-1.5 bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-xs font-bold rounded-lg shadow-xs flex items-center gap-1 cursor-pointer active:scale-95"
              >
                <Plus size={14} className="text-amber-300" />
                <span>Set Target (નવો ટાર્ગેટ)</span>
              </button>
            </div>
          </div>

          {/* Company-wise & Product-wise Target Filters */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Filter by Company / Buyer Party (પાર્ટી મુજબ):
              </label>
              <SearchableContactSelect
                contacts={buyerContacts}
                value={targetFilterBuyer}
                onChange={setTargetFilterBuyer}
                placeholder="All Buyer Parties"
                allowClear
                clearLabel="All Buyer Parties"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Filter by Product (પ્રોડક્ટ મુજબ):
              </label>
              <SearchableProductSelect
                products={products}
                value={targetFilterProduct}
                onChange={setTargetFilterProduct}
                placeholder="All Products"
                allowClear
                clearLabel="All Products"
              />
            </div>
          </div>

          {/* 4 CRM Rules Explanatory Banner matching user prompt */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-950 grid grid-cols-1 md:grid-cols-4 gap-3 shadow-xs">
            <div className="border-r border-emerald-200/80 pr-2 last:border-none">
              <span className="font-bold text-emerald-900 block mb-0.5">1. Auto Product Mapping</span>
              <span className="text-[11px] text-emerald-800 leading-tight block">
                નવી ખરીદી થાય ત્યારે Party ની Product List માં આપમેળે ઉમેરાય છે.
              </span>
            </div>
            <div className="border-r border-emerald-200/80 pr-2 last:border-none">
              <span className="font-bold text-emerald-900 block mb-0.5">2. Duplicate Protection</span>
              <span className="text-[11px] text-emerald-800 leading-tight block">
                એ જ Product ફરી ખરીદે તો બીજી વાર બનાવવાને બદલે જૂની એન્ટ્રી સાથે જોડાય છે.
              </span>
            </div>
            <div className="border-r border-emerald-200/80 pr-2 last:border-none">
              <span className="font-bold text-emerald-900 block mb-0.5">3. New Product Alert</span>
              <span className="text-[11px] text-emerald-800 leading-tight block">
                Party એ પહેલી વાર કયો Product ખરીદ્યો તેનો વિશેષ Alert મળે છે.
              </span>
            </div>
            <div>
              <span className="font-bold text-emerald-900 block mb-0.5">4. Manual Target Setting</span>
              <span className="text-[11px] text-emerald-800 leading-tight block">
                Target આપમેળે સેટ થતો નથી; વેપારી પ્રમાણે Manual Target રાખી શકાય છે.
              </span>
            </div>
          </div>

          {/* Monthly Target Progress Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-xs text-slate-800">
                Monthly Target Achievement Register — {targetMonth} (માસિક રિપોર્ટ)
              </span>
              <span className="text-[11px] text-slate-500 font-semibold">
                {targetsList.length} Target(s) Registered
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3">Party Name (વેપારીનું નામ)</th>
                    <th className="py-2.5 px-3">Product (પ્રોડક્ટ)</th>
                    <th className="py-2.5 px-3 text-right">Target Qty (ટાર્ગેટ)</th>
                    <th className="py-2.5 px-3 text-right">Actual Deal (વાસ્તવિક ખરીદી)</th>
                    <th className="py-2.5 px-3 text-right">Remaining (બાકી ટાર્ગેટ)</th>
                    <th className="py-2.5 px-3 text-center">Achievement %</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {targetsList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        No targets set for month {targetMonth}. Click "Set Target" to assign monthly product targets for buyers.
                      </td>
                    </tr>
                  ) : (
                    targetsList.map((t: any) => {
                      const tQty = Number(t.target_quantity) || 0;
                      const aQty = Number(t.actual_quantity) || 0;
                      const remaining = Math.max(0, tQty - aQty);
                      const percent = tQty > 0 ? Math.min(100, Math.round((aQty / tQty) * 100)) : 0;

                      return (
                        <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            {t.buyer_name || 'Party'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">
                            {t.product_name || 'Product'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                            {tQty} {t.target_unit || 'BAG'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-800">
                            {aQty} {t.target_unit || 'BAG'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-800">
                            {remaining} {t.target_unit || 'BAG'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="w-28 mx-auto space-y-1">
                              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                                <div
                                  className={cn(
                                    'h-full rounded-full transition-all',
                                    percent >= 100
                                      ? 'bg-emerald-600'
                                      : percent >= 70
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                  )}
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                              <span className="font-bold text-[11px] text-slate-700">{percent}%</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded text-[10px] font-bold inline-block',
                                percent >= 100
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : percent >= 70
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : 'bg-slate-100 text-slate-700 border border-slate-300'
                              )}
                            >
                              {percent >= 100 ? 'Target Achieved 🎉' : percent >= 70 ? 'On Track (70%+)' : 'In Progress'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setTargetFormData({
                                  id: t.id,
                                  buyer_contact: String(t.buyer_contact),
                                  product: String(t.product),
                                  month_str: t.month_str,
                                  target_quantity: String(t.target_quantity),
                                  target_unit: t.target_unit || 'BAG',
                                });
                                setIsSetTargetModalOpen(true);
                              }}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold border border-slate-300 cursor-pointer"
                            >
                              Edit Target
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Party Product Auto-Mapping History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-xs text-slate-800">
                Party Product Auto-Mapping Directory (પાર્ટી ખરીદી યાદી અને પ્રોડક્ટ હિસ્ટ્રી)
              </span>
              <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-bold">
                Auto-Mapped on First Deal
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2 px-3">Buyer Party</th>
                    <th className="py-2 px-3">Product</th>
                    <th className="py-2 px-3">First Purchase Date</th>
                    <th className="py-2 px-3">Last Purchase Date</th>
                    <th className="py-2 px-3 text-right">Last Rate</th>
                    <th className="py-2 px-3 text-right">Total Deals</th>
                    <th className="py-2 px-3 text-right">Total Qty</th>
                    <th className="py-2 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mappingsList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No product mappings yet. Recording Sauda deals will automatically map products to parties.
                      </td>
                    </tr>
                  ) : (
                    mappingsList.map((m: any) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-bold text-slate-900">{m.buyer_name || 'Party'}</td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{m.product_name || 'Product'}</td>
                        <td className="py-2 px-3 text-slate-600">{m.first_deal_date || '—'}</td>
                        <td className="py-2 px-3 text-slate-600">{m.last_deal_date || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                          ₹{m.last_rate} / {m.last_rate_unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">{m.total_deals_count}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-800">
                          {m.total_quantity} BAG
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            Auto-Mapped
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SET TARGET MODAL (Supports 1 Company + Multiple Products) */}
      {isSetTargetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={17} className="text-amber-300" />
                <h3 className="font-bold text-sm">
                  {targetFormData.id
                    ? 'Edit Monthly Target (ટાર્ગેટ સુધારો)'
                    : 'Set Monthly Target — Multi-Product (નવો ટાર્ગેટ)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSetTargetModalOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveTarget} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Buyer Party (વેપારીનું નામ)*
                  </label>
                  {targetFormData.id ? (
                    <select
                      disabled
                      value={targetFormData.buyer_contact}
                      className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-100 text-slate-900"
                    >
                      {buyerContacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} - {c.name} {c.city ? `(${c.city})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <SearchableContactSelect
                      contacts={buyerContacts}
                      value={targetFormData.buyer_contact}
                      onChange={(id) => setTargetFormData({ ...targetFormData, buyer_contact: id })}
                      placeholder="-- Type to search Buyer Contact --"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Month (મહિનો)*
                  </label>
                  <input
                    type="month"
                    value={targetFormData.month_str}
                    onChange={(e) => setTargetFormData({ ...targetFormData, month_str: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                    required
                  />
                </div>
              </div>

              {targetFormData.id ? (
                /* EDIT EXISTING SINGLE TARGET */
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Product (પ્રોડક્ટ)
                    </label>
                    <select
                      disabled
                      value={targetFormData.product}
                      className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-100 text-slate-700"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Target Quantity (ટાર્ગેટ સંખ્યા)*
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={targetFormData.target_quantity}
                        onChange={(e) => setTargetFormData({ ...targetFormData, target_quantity: e.target.value })}
                        placeholder="e.g. 500"
                        className="w-full px-3 py-1.5 text-xs font-bold font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Unit (યુનિટ)
                      </label>
                      <select
                        value={targetFormData.target_unit}
                        onChange={(e) => setTargetFormData({ ...targetFormData, target_unit: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-900"
                      >
                        <option value="BAG">BAG (બોરી)</option>
                        <option value="MAN">MAN (મણ)</option>
                        <option value="TON">TON (ટન)</option>
                        <option value="QUINTAL">QUINTAL (ક્વિન્ટલ)</option>
                        <option value="KG">KG (કિલો)</option>
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                /* MULTI-PRODUCT TARGET SELECTION FOR ONE COMPANY */
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700">
                      Select Multiple Products & Set Target Qty (એકથી વધુ પ્રોડક્ટ પસંદ કરો)*
                    </label>
                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      {Object.values(multiTargets).filter((v) => v.selected).length} Selected
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/40">
                    {activeProducts.map((p) => {
                      const cfg = multiTargets[p.id] || { selected: false, qty: '', unit: 'BAG' };
                      return (
                        <div
                          key={p.id}
                          className={`p-2.5 flex items-center justify-between gap-2 transition-colors ${
                            cfg.selected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={cfg.selected}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setMultiTargets((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    selected: checked,
                                    qty: prev[p.id]?.qty || '100',
                                    unit: prev[p.id]?.unit || (p.price_unit || 'BAG'),
                                  },
                                }));
                              }}
                              className="w-4 h-4 accent-[#1b4332] rounded cursor-pointer shrink-0"
                            />
                            <span className="text-xs font-bold text-slate-800 truncate">{p.name}</span>
                          </label>

                          {cfg.selected && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={cfg.qty}
                                onChange={(e) =>
                                  setMultiTargets((prev) => ({
                                    ...prev,
                                    [p.id]: { ...cfg, qty: e.target.value },
                                  }))
                                }
                                placeholder="Qty"
                                className="w-20 px-2 py-1 text-xs font-bold font-mono border border-emerald-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
                                required
                              />
                              <select
                                value={cfg.unit}
                                onChange={(e) =>
                                  setMultiTargets((prev) => ({
                                    ...prev,
                                    [p.id]: { ...cfg, unit: e.target.value },
                                  }))
                                }
                                className="px-2 py-1 text-xs font-bold border border-emerald-300 rounded-lg bg-white text-slate-800"
                              >
                                <option value="BAG">BAG</option>
                                <option value="MAN">MAN</option>
                                <option value="TON">TON</option>
                                <option value="QUINTAL">QUINTAL</option>
                                <option value="KG">KG</option>
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSetTargetModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#1b4332] hover:bg-[#2d6a4f] text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer active:scale-95"
                >
                  {targetFormData.id ? 'Update Target (સુધારો સેવ કરો)' : 'Save All Targets (ટાર્ગેટ સેવ કરો)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IMPORT EXCEL / CSV MODAL (Sauda Register) */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={18} className="text-emerald-300" />
                <h3 className="font-bold text-sm">Import Sauda Data (Excel / CSV)</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-2">
                <p className="font-bold">Excel (.xlsx / .xls) અથવા CSV (.csv / .tsv) ફાઈલ અપલોડ કરો:</p>
                <p className="text-[11px] text-emerald-800">
                  કોઈપણ ફોર્મેટની કોલમ (Date, Seller/Mill, Buyer/Party, City, Product, Bags/Qty, Rate/Sel Rt, Vatav, Status) ઓટો-ડિટેક્ટ થશે.
                </p>
                <button
                  type="button"
                  onClick={() => dealsApi.downloadImportTemplate()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg text-xs font-bold text-emerald-900 cursor-pointer"
                >
                  <Download size={13} />
                  <span>સેમ્પલ ટેમ્પલેટ ડાઉનલોડ કરો (Download Sample CSV)</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select Excel (.xlsx, .xls) or CSV (.csv, .tsv) File <span className="text-rose-500">*</span>
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#1b4332] file:text-white hover:file:bg-[#143427] cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!importFile || isImporting}
                  onClick={async () => {
                    if (!importFile) return;
                    try {
                      setIsImporting(true);
                      const res = await dealsApi.importExcel(importFile);
                      if (res.imported_count > 0) {
                        toast.success(res.message || `${res.imported_count} Sauda deals imported!`);
                      } else {
                        toast.warning(res.errors?.[0] || 'No valid deals found to import.');
                      }
                      if (res.errors?.length && res.imported_count > 0) {
                        toast.warning(`${res.errors.length} row(s) skipped: ${res.errors[0]}`);
                      }
                      setIsImportModalOpen(false);
                      setImportFile(null);
                      queryClient.invalidateQueries({ queryKey: ['deals-register'] });
                      queryClient.invalidateQueries({ queryKey: ['deals-stats'] });
                    } catch (err: any) {
                      toast.error(err.response?.data?.error || 'Failed to import Excel/CSV file.');
                    } finally {
                      setIsImporting(false);
                    }
                  }}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#1b4332] hover:bg-[#143427] rounded-xl shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload size={14} />
                  <span>{isImporting ? 'Importing...' : 'Import Deals Now'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS SUMMARY MODAL (Appears after saving a deal) */}
      {savedDealSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="bg-[#1b4332] text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="text-emerald-400" size={24} />
                <div>
                  <h3 className="font-bold text-base">Sauda Deal Saved Successfully!</h3>
                  <p className="text-xs text-emerald-100">
                    Deal No: {savedDealSummary.deal.deal_number} • Date: {savedDealSummary.deal.date}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSavedDealSummary(null)}
                className="text-white/80 hover:text-white p-1 rounded-md"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4 overflow-y-auto">
              {/* Alert if New Product Bought for the first time */}
              {savedDealSummary.new_product_alert && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-amber-900">
                      ★ NEW PRODUCT ALERT (Module 6 Product Auto-Mapping)
                    </h4>
                    <p className="text-xs text-amber-800 mt-0.5">
                      {savedDealSummary.alert_message ||
                        `Buyer '${savedDealSummary.buyer?.name}' bought '${savedDealSummary.product?.name}' for the FIRST time!`}
                    </p>
                    <p className="text-[11px] text-amber-700 mt-1">
                      Per Rule 4: Target is NOT auto-set for new products. Target remains Manual.
                    </p>
                  </div>
                </div>
              )}

              {/* Automatic side effects checklist */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Automatic Records Created / Updated:
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-800">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <span>
                      <strong>Mill Order:</strong> {savedDealSummary.mill_order_number}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-800">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <span>
                      <strong>Pending Order:</strong> {savedDealSummary.deal.quantity}{' '}
                      {savedDealSummary.deal.quantity_unit} Pending
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-800">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <span>
                      <strong>Order Register:</strong> Row added to Sauda Register
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-800">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <span>
                      <strong>Target Actual:</strong> {savedDealSummary.target_actual || savedDealSummary.deal.quantity} /{' '}
                      {savedDealSummary.target_goal || 0} {savedDealSummary.deal.quantity_unit || 'BAG'}
                    </span>
                  </div>
                </div>
              </div>

              {/* WhatsApp Message Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-700">
                    Ready WhatsApp Message for Mill / Supplier:
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const millPhone =
                          savedDealSummary.mill?.mobile_1 ||
                          savedDealSummary.mill?.phone_office_1 ||
                          savedDealSummary.deal.company_mobile ||
                          '';
                        if (!millPhone) {
                          navigator.clipboard.writeText(savedDealSummary.whatsapp_message_mill);
                          toast.success('Mill WhatsApp message copied (no mobile found on contact)');
                        } else {
                          window.open(
                            formatWhatsAppUrl(millPhone, savedDealSummary.whatsapp_message_mill),
                            '_blank'
                          );
                        }
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 cursor-pointer"
                    >
                      <MessageCircle size={12} /> Send to Mill
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(savedDealSummary.whatsapp_message_mill);
                        toast.success('Mill WhatsApp message copied to clipboard!');
                      }}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-950 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy size={12} /> Copy Mill Text
                    </button>
                  </div>
                </div>
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {savedDealSummary.whatsapp_message_mill}
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap mt-2">
                  <span className="text-xs font-bold text-slate-700">
                    Ready WhatsApp Message for Buyer:
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const buyerPhone =
                          savedDealSummary.buyer?.mobile_1 ||
                          savedDealSummary.buyer?.phone_office_1 ||
                          savedDealSummary.deal.buyer_mobile ||
                          '';
                        if (!buyerPhone) {
                          navigator.clipboard.writeText(savedDealSummary.whatsapp_message_buyer);
                          toast.success('Buyer WhatsApp message copied (no mobile found on contact)');
                        } else {
                          window.open(
                            formatWhatsAppUrl(buyerPhone, savedDealSummary.whatsapp_message_buyer),
                            '_blank'
                          );
                        }
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 cursor-pointer"
                    >
                      <MessageCircle size={12} /> Send to Buyer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(savedDealSummary.whatsapp_message_buyer);
                        toast.success('Buyer WhatsApp message copied to clipboard!');
                      }}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-950 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy size={12} /> Copy Buyer Text
                    </button>
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {savedDealSummary.whatsapp_message_buyer}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  data-testid="modal-view-register-btn"
                  onClick={() => {
                    setSavedDealSummary(null);
                    setActiveTab('REGISTER');
                    setSearchParams({ mode: 'register' });
                  }}
                  className="px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg border border-emerald-300 cursor-pointer"
                >
                  View in Sauda Register (F7)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printContractNote({
                      deal: savedDealSummary.deal,
                      buyer: savedDealSummary.buyer,
                      mill: savedDealSummary.mill,
                      product: savedDealSummary.product,
                    })
                  }
                  className="px-3.5 py-2 text-xs font-bold text-sky-900 bg-sky-100 hover:bg-sky-200 rounded-lg border border-sky-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadContractPdf({
                      deal: savedDealSummary.deal,
                      buyer: savedDealSummary.buyer,
                      mill: savedDealSummary.mill,
                      product: savedDealSummary.product,
                    })
                  }
                  className="px-3.5 py-2 text-xs font-bold text-indigo-900 bg-indigo-100 hover:bg-indigo-200 rounded-lg border border-indigo-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleShareContractWhatsApp({
                      deal: savedDealSummary.deal,
                      buyer: savedDealSummary.buyer,
                      mill: savedDealSummary.mill,
                      product: savedDealSummary.product,
                      phone:
                        savedDealSummary.buyer?.mobile_1 ||
                        savedDealSummary.buyer?.phone_office_1 ||
                        savedDealSummary.deal.buyer_mobile ||
                        '',
                      message: savedDealSummary.whatsapp_message_buyer,
                      partyLabel: 'Buyer',
                    })
                  }
                  className="px-3.5 py-2 text-xs font-bold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 rounded-lg border border-emerald-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 size={14} />
                  Share PDF (Buyer)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleShareContractWhatsApp({
                      deal: savedDealSummary.deal,
                      buyer: savedDealSummary.buyer,
                      mill: savedDealSummary.mill,
                      product: savedDealSummary.product,
                      phone:
                        savedDealSummary.mill?.mobile_1 ||
                        savedDealSummary.mill?.phone_office_1 ||
                        savedDealSummary.deal.company_mobile ||
                        '',
                      message: savedDealSummary.whatsapp_message_mill,
                      partyLabel: 'Mill',
                    })
                  }
                  className="px-3.5 py-2 text-xs font-bold text-teal-900 bg-teal-100 hover:bg-teal-200 rounded-lg border border-teal-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 size={14} />
                  Share PDF (Mill)
                </button>
              </div>
              <button
                onClick={() => setSavedDealSummary(null)}
                className="px-5 py-2 text-xs font-bold text-white bg-[#1b4332] hover:bg-[#143427] rounded-lg shadow-xs cursor-pointer"
              >
                Done (Enter Next Sauda)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANAGE PRODUCTS MODAL (Inside Sauda Entry per Item 6) */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings size={18} />
                <h3 className="font-bold text-sm">Manage Commodity Products</h3>
              </div>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="text-white/80 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Quick Add Product */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Add New Commodity Product:</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newProductName}
                    onChange={(e) => setNewProductName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddProduct();
                      }
                    }}
                    placeholder="Product Name (e.g. Kapas Khol, Maize, Pellet)"
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-[#1b4332] focus:outline-none font-semibold text-slate-800"
                  />
                  <button
                    onClick={handleAddProduct}
                    className="px-3.5 py-1.5 bg-[#1b4332] hover:bg-[#143427] text-white text-xs font-bold rounded shadow-xs shrink-0"
                  >
                    Add Product
                  </button>
                </div>
              </div>

              {/* Product List */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">
                  All Commodity Products ({products.length}):
                </label>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {products.map((p) => (
                    <div
                      key={p.id}
                      className="px-3 py-2 flex items-center justify-between text-xs hover:bg-slate-50"
                    >
                      <span className={cn('font-semibold', p.is_active ? 'text-slate-900' : 'text-slate-400 line-through')}>
                        {p.name}
                      </span>
                      <button
                        onClick={() => handleToggleProduct(p)}
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-bold border transition-colors',
                          p.is_active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        )}
                      >
                        {p.is_active ? 'Active' : 'Deactivated'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
              <a
                href="/crm/products"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-[#1b4332] hover:underline flex items-center gap-1"
              >
                <span>Go to Product Master (સંપૂર્ણ માસ્ટર) →</span>
              </a>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="px-4 py-1.5 bg-slate-800 text-white rounded text-xs font-bold cursor-pointer hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Sauda Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(dealToDelete)}
        onClose={() => !deleteMutation.isPending && setDealToDelete(null)}
        onConfirm={() => {
          if (dealToDelete) {
            deleteMutation.mutate(dealToDelete.id);
          }
        }}
        isLoading={deleteMutation.isPending}
        title="Sauda Delete કરો (Delete Sauda Deal)"
        confirmText="Yes, Delete Sauda"
        cancelText="Cancel"
        message={
          dealToDelete
            ? `Are you sure you want to delete Sauda #${dealToDelete.deal_number} (${
                dealToDelete.buyer_contact_name || dealToDelete.buyer_name || 'Buyer'
              } — ${dealToDelete.product_name_display || dealToDelete.product_name || 'Product'}, ${
                dealToDelete.quantity
              } ${dealToDelete.quantity_unit || 'BAG'})? Its linked Mill Order, Pending Order, and Target actuals will also be updated.`
            : ''
        }
      />
    </div>
  );
};
export default DealsPage;
