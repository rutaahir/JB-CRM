import React, { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import html2canvas from 'html2canvas';
import {
  IndianRupee,
  Plus,
  Search,
  Calendar,
  Download,
  Share2,
  Copy,
  Edit2,
  Trash2,
  X,
  RefreshCw,
  Sparkles,
  Layers,
  MessageCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { dailyRatesApi } from '@/api/dailyRates';
import { contactsApi } from '@/api/contacts';
import { useAuth } from '@/context/AuthContext';
import { DailyRateItem, DailyRateSheet } from '@/types';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cn } from '@/lib/utils';

const STANDARD_7_BAGS = [
  '50 KG JOD BAG',
  '50 KG BOPP BAG',
  '50 KG NAFED BAG',
  '50 KG SUGAR BAG',
  '60 KG SUGAR BAG',
  '60 KG NAFED BAG',
  '40 KG BOPP BAG',
];

const STANDARD_10_BAGS = [
  '50 KG JOD BAG',
  '50 KG BOPP BAG',
  '50 KG NAFED BAG',
  '50 KG SUGAR BAG',
  '60 KG SUGAR BAG',
  '60 KG NAFED BAG',
  '45 KG JOD BAG',
  '45 KG NAFED BAG',
  '45 KG BOPP BAG',
  '40 KG BOPP BAG',
];

const QUALITY_PRESETS = [
  'PREMIUM QUALITY',
  'CHALA QUALITY',
  'SUPER QUALITY',
  'STANDARD QUALITY',
];

const VATAV_NOTE_PRESETS = [
  'SECOND DAY PAYMENT VATAV 10 RS PER BAG',
  'SECOND DAY PAYMENT VATAV 1 % PER AMOUNT',
  'CASH PAYMENT / SAME DAY RTGS',
];

const DEFAULT_BROKER_TITLE = 'JALARAM BROKERS ( AHMEDABAD )';
const DEFAULT_BROKER_MOBILES = '9824015920 , 9824012715 , 9824012705';
const DEFAULT_BROKER_OFFICE = 'OFF - (079 ) 29605051 - 29605052';

const formatDisplayDate = (isoDate: string): string => {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoDate;
};

const formatRateValue = (val: string | number): string => {
  const num = Number(val);
  if (isNaN(num)) return String(val);
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
};

export const DailyRatesPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const todayIso = new Date().toISOString().split('T')[0];
  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSheet, setEditingSheet] = useState<DailyRateSheet | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheetToDelete, setSheetToDelete] = useState<DailyRateSheet | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form state
  const [companyContactId, setCompanyContactId] = useState<string>('');
  const [millName, setMillName] = useState<string>('');
  const [qualityLabel, setQualityLabel] = useState<string>('PREMIUM QUALITY');
  const [rateDate, setRateDate] = useState<string>(todayIso);
  const [paymentVatavNote, setPaymentVatavNote] = useState<string>(VATAV_NOTE_PRESETS[0]);
  const [brokerTitle, setBrokerTitle] = useState<string>(DEFAULT_BROKER_TITLE);
  const [brokerMobiles, setBrokerMobiles] = useState<string>(DEFAULT_BROKER_MOBILES);
  const [brokerOfficePhone, setBrokerOfficePhone] = useState<string>(DEFAULT_BROKER_OFFICE);
  const [items, setItems] = useState<Array<{ packing_label: string; rate: string }>>(
    STANDARD_7_BAGS.map((label) => ({ packing_label: label, rate: '' }))
  );

  // Refs for capturing Rate Card PNGs
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const { data: sheets = [], isLoading, refetch } = useQuery({
    queryKey: ['daily-rates', dateFilter, searchTerm],
    queryFn: () =>
      dailyRatesApi.getSheets({
        rate_date: dateFilter || undefined,
        search: searchTerm.trim() || undefined,
      }),
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ['contacts-dropdown-daily-rates'],
    queryFn: () => contactsApi.getDropdownContacts({ party_type: 'COMPANY_MILL' }),
  });

  const openNewModal = () => {
    setEditingSheet(null);
    setCompanyContactId('');
    setMillName('');
    setQualityLabel('PREMIUM QUALITY');
    setRateDate(dateFilter || todayIso);
    setPaymentVatavNote(VATAV_NOTE_PRESETS[0]);
    setBrokerTitle(DEFAULT_BROKER_TITLE);
    setBrokerMobiles(DEFAULT_BROKER_MOBILES);
    setBrokerOfficePhone(DEFAULT_BROKER_OFFICE);
    setItems(STANDARD_7_BAGS.map((label) => ({ packing_label: label, rate: '' })));
    setIsModalOpen(true);
  };

  const openEditModal = (sheet: DailyRateSheet) => {
    setEditingSheet(sheet);
    setCompanyContactId(sheet.company_contact ? String(sheet.company_contact) : '');
    setMillName(sheet.mill_name || '');
    setQualityLabel(sheet.quality_label || 'PREMIUM QUALITY');
    setRateDate(sheet.rate_date || todayIso);
    setPaymentVatavNote(sheet.payment_vatav_note || '');
    setBrokerTitle(sheet.broker_title || DEFAULT_BROKER_TITLE);
    setBrokerMobiles(sheet.broker_mobiles || DEFAULT_BROKER_MOBILES);
    setBrokerOfficePhone(sheet.broker_office_phone || DEFAULT_BROKER_OFFICE);
    setItems(
      sheet.items && sheet.items.length > 0
        ? sheet.items.map((it) => ({
            packing_label: it.packing_label,
            rate: formatRateValue(it.rate),
          }))
        : [{ packing_label: '', rate: '' }]
    );
    setIsModalOpen(true);
  };

  const loadPresetBags = (labels: string[]) => {
    setItems((prev) => {
      const rateByLabel: Record<string, string> = {};
      prev.forEach((r) => {
        if (r.packing_label.trim()) rateByLabel[r.packing_label.trim().toUpperCase()] = r.rate;
      });
      return labels.map((l) => ({
        packing_label: l,
        rate: rateByLabel[l.toUpperCase()] || '',
      }));
    });
  };

  const handleSaveSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!millName.trim()) {
      toast.error('Please enter Mill / Brand Header Name.');
      return;
    }

    const validItems: DailyRateItem[] = items
      .filter((it) => it.packing_label.trim() && it.rate !== '' && !isNaN(Number(it.rate)))
      .map((it, idx) => ({
        packing_label: it.packing_label.trim(),
        rate: Number(it.rate),
        sort_order: idx,
      }));

    if (validItems.length === 0) {
      toast.error('Please enter at least one Bag / Packing variant with a valid Rate (₹).');
      return;
    }

    const payload: Partial<DailyRateSheet> = {
      company_contact: companyContactId ? Number(companyContactId) : null,
      mill_name: millName.trim(),
      quality_label: qualityLabel.trim() || 'PREMIUM QUALITY',
      rate_date: rateDate || todayIso,
      payment_vatav_note: paymentVatavNote.trim(),
      broker_title: brokerTitle.trim() || DEFAULT_BROKER_TITLE,
      broker_mobiles: brokerMobiles.trim() || DEFAULT_BROKER_MOBILES,
      broker_office_phone: brokerOfficePhone.trim() || DEFAULT_BROKER_OFFICE,
      items: validItems,
    };

    try {
      setSaving(true);
      if (editingSheet) {
        await dailyRatesApi.updateSheet(editingSheet.id, payload);
        toast.success(`Daily Rate updated for ${millName.trim()}!`);
      } else {
        await dailyRatesApi.createSheet(payload);
        toast.success(`Daily Rate saved for ${millName.trim()}!`);
      }
      setIsModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['daily-rates'] });
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to save Daily Rate sheet');
    } finally {
      setSaving(false);
    }
  };

  const handleCloneToToday = async (sheet: DailyRateSheet) => {
    try {
      const cloned = await dailyRatesApi.cloneToToday(sheet.id, todayIso);
      toast.success(`Cloned '${sheet.mill_name}' to Today (${formatDisplayDate(todayIso)})!`);
      queryClient.invalidateQueries({ queryKey: ['daily-rates'] });
      openEditModal(cloned);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to clone rate sheet');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!sheetToDelete) return;
    try {
      setDeleting(true);
      await dailyRatesApi.deleteSheet(sheetToDelete.id);
      toast.success(`Deleted rate sheet for ${sheetToDelete.mill_name}`);
      setSheetToDelete(null);
      queryClient.invalidateQueries({ queryKey: ['daily-rates'] });
    } catch {
      toast.error('Failed to delete rate sheet');
    } finally {
      setDeleting(false);
    }
  };

  const buildWhatsAppText = (sheet: DailyRateSheet): string => {
    const lines = [
      `*${sheet.mill_name}*`,
      `*${sheet.quality_label}* — ${formatDisplayDate(sheet.rate_date)}`,
      `--------------------------------`,
      ...sheet.items.map((it) => `${it.packing_label} : *₹${formatRateValue(it.rate)}*`),
      `--------------------------------`,
      `*${sheet.broker_title}*`,
      sheet.broker_mobiles,
      sheet.broker_office_phone,
      sheet.payment_vatav_note ? `*${sheet.payment_vatav_note}*` : '',
    ].filter(Boolean);
    return lines.join('\n');
  };

  const captureCardBlob = async (sheet: DailyRateSheet): Promise<{ blob: Blob; fileName: string }> => {
    const el = cardRefs.current[sheet.id];
    if (!el) throw new Error('Rate card element not found');
    const canvas = await html2canvas(el, {
      scale: 2,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
    });
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to generate PNG'))), 'image/png');
    });
    const safeName = sheet.mill_name.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || 'Rate';
    return { blob, fileName: `Daily-Rate-${safeName}-${sheet.rate_date}.png` };
  };

  const handleDownloadPng = async (sheet: DailyRateSheet) => {
    try {
      const { blob, fileName } = await captureCardBlob(sheet);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Rate Card image downloaded: ${fileName}`);
    } catch {
      toast.error('Failed to download Rate Card image');
    }
  };

  const handleShareWhatsApp = async (sheet: DailyRateSheet) => {
    const text = buildWhatsAppText(sheet);
    try {
      const { blob, fileName } = await captureCardBlob(sheet);
      const imgFile = new File([blob], fileName, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [imgFile] }))) {
        await nav.share({
          files: [imgFile],
          title: `${sheet.mill_name} - Daily Rate`,
          text,
        });
        toast.success('Rate Card shared!');
        return;
      }
      // Desktop fallback: download PNG + open WhatsApp with formatted text
      await handleDownloadPng(sheet);
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    }
  };

  const handleCopyText = (sheet: DailyRateSheet) => {
    navigator.clipboard.writeText(buildWhatsAppText(sheet));
    toast.success('Daily Rate text copied for WhatsApp!');
  };

  return (
    <div className="space-y-4 pb-20 md:pb-10">
      {/* Header */}
      <div className="bg-white px-4 py-4 sm:px-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <IndianRupee className="text-[#1b4332] shrink-0" size={22} />
            <span>Daily Rate Sheet (દૈનિક મિલ ભાવ કાર્ડ)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            દરરોજના મિલ મુજબના બેગ ભાવ (50 KG, 60 KG, 45 KG, 40 KG) તૈયાર કરો અને 1-ક્લિકમાં WhatsApp પર Image કે Text શેર કરો.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl border border-slate-200 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={openNewModal}
              className="px-4 py-2 bg-[#1b4332] hover:bg-[#143427] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
            >
              <Plus size={15} className="text-amber-300" />
              <span>+ Add Daily Rate</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Mill name, Quality, or Bag type..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#1b4332]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDateFilter('')}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer',
              dateFilter === ''
                ? 'bg-[#1b4332] text-white border-[#1b4332]'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            )}
          >
            All Dates
          </button>
          <button
            type="button"
            onClick={() => setDateFilter(todayIso)}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer',
              dateFilter === todayIso
                ? 'bg-[#1b4332] text-white border-[#1b4332]'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            )}
          >
            Today ({formatDisplayDate(todayIso)})
          </button>
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
            <Calendar size={13} className="text-slate-500" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Rate Cards Grid */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          <RefreshCw className="animate-spin inline mr-2" size={16} />
          Loading Daily Rate Sheets...
        </div>
      ) : sheets.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 text-[#1b4332] flex items-center justify-center">
            <IndianRupee size={24} />
          </div>
          <p className="text-sm font-bold text-slate-800">
            હજુ સુધી કોઈ Daily Rate Sheet ઉમેરેલ નથી
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            ઉપર &quot;+ Add Daily Rate&quot; પર ક્લિક કરીને મિલના આજના બેગ ભાવ (50 KG JOD, BOPP, NAFED, SUGAR, 60 KG વગેરે) ઉમેરો અને WhatsApp માટે Rate Card બનાવો.
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={openNewModal}
              className="px-4 py-2 bg-[#1b4332] text-white rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus size={14} /> Create First Rate Card
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sheets.map((sheet) => (
            <div key={sheet.id} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3 space-y-3 flex flex-col justify-between">
              {/* Printable / Capturable Rate Card matching the exact client screenshot */}
              <div
                ref={(el) => {
                  cardRefs.current[sheet.id] = el;
                }}
                className="border-2 border-slate-900 bg-white text-slate-950 font-sans select-text overflow-hidden"
              >
                {/* Row 1: Mill Header */}
                <div className="bg-slate-600 text-white px-3 py-2 font-black text-sm tracking-wide uppercase border-b-2 border-slate-900">
                  {sheet.mill_name}
                </div>

                {/* Row 2: Quality & Date */}
                <div className="grid grid-cols-12 bg-slate-500/80 text-slate-950 font-extrabold text-xs border-b-2 border-slate-900">
                  <div className="col-span-7 px-3 py-1.5 border-r border-slate-900 uppercase">
                    {sheet.quality_label}
                  </div>
                  <div className="col-span-5 px-3 py-1.5 text-center font-mono">
                    {formatDisplayDate(sheet.rate_date)}
                  </div>
                </div>

                {/* Rows: Packing & Rate */}
                <div className="divide-y divide-slate-900">
                  {sheet.items.map((item, idx) => (
                    <div key={item.id || idx} className="grid grid-cols-12 text-xs font-extrabold bg-[#f7f7f2]">
                      <div className="col-span-7 px-3 py-1.5 border-r border-slate-900 uppercase">
                        {item.packing_label}
                      </div>
                      <div className="col-span-5 px-3 py-1.5 text-center font-mono text-sm">
                        {formatRateValue(item.rate)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Broker Footer */}
                <div className="border-t-2 border-slate-900 divide-y divide-slate-900 bg-[#f7f7f2] text-xs font-black">
                  <div className="px-3 py-1.5 uppercase tracking-wide">
                    {sheet.broker_title || DEFAULT_BROKER_TITLE}
                  </div>
                  {sheet.broker_mobiles && (
                    <div className="px-3 py-1.5 font-mono text-[11px] tracking-tight">
                      {sheet.broker_mobiles}
                    </div>
                  )}
                  {sheet.broker_office_phone && (
                    <div className="px-3 py-1.5 font-mono text-[11px]">
                      {sheet.broker_office_phone}
                    </div>
                  )}
                  {sheet.payment_vatav_note && (
                    <div className="px-3 py-1.5 bg-slate-300/80 text-[11px] font-black uppercase">
                      {sheet.payment_vatav_note}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleShareWhatsApp(sheet)}
                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Share PNG Image & Text on WhatsApp"
                  >
                    <MessageCircle size={13} />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPng(sheet)}
                    className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Download Rate Card Image (PNG)"
                  >
                    <Download size={13} />
                    <span>Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyText(sheet)}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Copy Rate Text"
                  >
                    <Copy size={12} />
                    <span>Copy</span>
                  </button>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCloneToToday(sheet)}
                      className="px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-[11px] font-bold cursor-pointer"
                      title="Clone to Today's Date & Update Rates"
                    >
                      Clone Today
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(sheet)}
                      className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
                      title="Edit Rate Sheet"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSheetToDelete(sheet)}
                      className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg cursor-pointer"
                      title="Delete Rate Sheet"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CREATE / EDIT RATE SHEET MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-[#1b4332] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IndianRupee size={18} className="text-amber-300" />
                <h3 className="font-bold text-sm">
                  {editingSheet ? 'Edit Daily Rate Sheet' : 'New Daily Rate Sheet (દૈનિક ભાવ એન્ટ્રી)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveSheet} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              {/* Mill Selection + Custom Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Select Mill from Contact Master (Optional)
                  </label>
                  <select
                    value={companyContactId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCompanyContactId(id);
                      const found = contacts.find((c) => String(c.id) === id);
                      if (found) {
                        const header = found.city
                          ? `${found.name.toUpperCase()} (${found.city.toUpperCase()})`
                          : found.name.toUpperCase();
                        setMillName(header);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-800"
                  >
                    <option value="">-- Choose Mill or Type Custom Below --</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.city ? `(${c.city})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Rate Date (તારીખ)*
                  </label>
                  <input
                    type="date"
                    value={rateDate}
                    onChange={(e) => setRateDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono font-bold text-slate-900"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mill / Brand Header (હેડર નામ)*
                  </label>
                  <input
                    type="text"
                    value={millName}
                    onChange={(e) => setMillName(e.target.value)}
                    placeholder="e.g. RADHESHYAM IND ( BABRA )"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-bold text-slate-900"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Quality / Grade*
                  </label>
                  <input
                    type="text"
                    value={qualityLabel}
                    onChange={(e) => setQualityLabel(e.target.value)}
                    placeholder="e.g. PREMIUM QUALITY or CHALA QUALITY"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-bold text-slate-900"
                    required
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {QUALITY_PRESETS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQualityLabel(q)}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bag Variants & Rates */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Layers size={14} className="text-[#1b4332]" />
                    <span>Bag / Packing Variants &amp; Rates (₹)*</span>
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => loadPresetBags(STANDARD_7_BAGS)}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      Load 7 Bags
                    </button>
                    <button
                      type="button"
                      onClick={() => loadPresetBags(STANDARD_10_BAGS)}
                      className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      Load All 10 Bags
                    </button>
                    <button
                      type="button"
                      onClick={() => setItems([...items, { packing_label: '', rate: '' }])}
                      className="px-2.5 py-1 bg-[#1b4332] text-white rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      + Add Row
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {items.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={row.packing_label}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], packing_label: e.target.value };
                          setItems(next);
                        }}
                        placeholder="e.g. 50 KG JOD BAG"
                        className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-900"
                      />
                      <div className="relative w-28 sm:w-32">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.rate}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx] = { ...next[idx], rate: e.target.value };
                            setItems(next);
                          }}
                          placeholder="2130"
                          className="w-full pl-6 pr-2 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        disabled={items.length <= 1}
                        className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                        title="Remove row"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment & Vatav Note */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Payment &amp; Vatav Note (વટાવ અને પેમેન્ટ શરત)
                </label>
                <input
                  type="text"
                  value={paymentVatavNote}
                  onChange={(e) => setPaymentVatavNote(e.target.value)}
                  placeholder="e.g. SECOND DAY PAYMENT VATAV 10 RS PER BAG"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-bold text-amber-900"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {VATAV_NOTE_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setPaymentVatavNote(v)}
                      className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded text-[10px] font-bold text-amber-900 cursor-pointer"
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              {/* Broker Footer Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Broker Title</label>
                  <input
                    type="text"
                    value={brokerTitle}
                    onChange={(e) => setBrokerTitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Mobile Numbers</label>
                  <input
                    type="text"
                    value={brokerMobiles}
                    onChange={(e) => setBrokerMobiles(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-mono font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Office Phone</label>
                  <input
                    type="text"
                    value={brokerOfficePhone}
                    onChange={(e) => setBrokerOfficePhone(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-mono font-semibold"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#1b4332] hover:bg-[#143427] text-white rounded-xl font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingSheet ? 'Update Rate Sheet' : 'Save Daily Rate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(sheetToDelete)}
        onClose={() => !deleting && setSheetToDelete(null)}
        onConfirm={handleDeleteConfirm}
        isLoading={deleting}
        title="Delete Daily Rate Sheet"
        confirmText="Yes, Delete"
        message={
          sheetToDelete
            ? `Are you sure you want to delete the rate sheet for "${sheetToDelete.mill_name}" (${formatDisplayDate(
                sheetToDelete.rate_date
              )})?`
            : ''
        }
      />
    </div>
  );
};

export default DailyRatesPage;
