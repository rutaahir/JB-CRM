import React, { useState, useEffect, useRef } from 'react';
import { Modal } from '@/components/common/Modal';
import { Product } from '@/types';
import { toast } from 'sonner';
import { Sparkles, Check, Package, DollarSign, Layers, Coins, Info, Scale } from 'lucide-react';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Partial<Product>) => Promise<void>;
  initialData?: Product | null;
  isLoading?: boolean;
}

const COMMON_COMMODITIES = [
  'કપાસ ખોળ (Kapas Khol)',
  'મકાઈ ખોળ (Makai Khol)',
  'હોમિની ફીડ (Hominy Feed)',
  'પેલેટ 10mm (Pellet 10mm)',
  'પેલેટ 8mm (Pellet 8mm)',
  'મિક્સ કેટલફીડ (Mix Cattle Feed)',
  'ઘઉંનું ભુસુ (Wheat Bran)',
  'સોયા ડી.ઓ.સી. (Soyabean DOC)',
  'રાયડા ખોળ (Mustard DOC)',
  'બિનોલા (Cottonseed)',
];

const QUANTITY_UNIT_OPTIONS = [
  { id: 'BAG', label: 'Bag (બોરી)' },
  { id: 'MAN', label: 'Man (મણ / 20kg)' },
  { id: 'TON', label: 'Tone (ટન)' },
  { id: 'QUINTAL', label: 'Quintal (ક્વિન્ટલ)' },
  { id: 'KG', label: 'Kg (કિલો)' },
];

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isLoading = false,
}) => {
  const isEditing = !!initialData;
  const title = isEditing ? 'પ્રોડક્ટ સુધારો (Edit Commodity)' : 'નવી પ્રોડક્ટ ઉમેરો (Add Commodity)';
  const inputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [rateType, setRateType] = useState<'EX_FACTORY' | 'FOR'>('EX_FACTORY');
  const [priceUnit, setPriceUnit] = useState<string>('BAG');
  const [vatavType, setVatavType] = useState<'PERCENT' | 'PER_BAG'>('PERCENT');
  const [vatavPercent, setVatavPercent] = useState<string>('0');
  const [vatavPerBag, setVatavPerBag] = useState<string>('0');
  const [availableUnits, setAvailableUnits] = useState<string[]>(['BAG', 'MAN', 'TON', 'QUINTAL']);
  const [sellerCommissionRate, setSellerCommissionRate] = useState<string>('10');
  const [buyerCommissionRate, setBuyerCommissionRate] = useState<string>('3');
  const [commissionUnit, setCommissionUnit] = useState<string>('BAG');
  const [notes, setNotes] = useState<string>('');
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name || '');
      const initFor = Number(initialData.for_rate || 0);
      const initEx = Number(initialData.xfactory_rate || 0);
      const inferredType = initialData.rate_type || (initFor > 0 && initEx === 0 ? 'FOR' : 'EX_FACTORY');
      setRateType(inferredType);
      setPriceUnit(initialData.price_unit || 'BAG');
      const initVatavType = initialData.vatav_type || 'PERCENT';
      const initVatavVal =
        initialData.vatav_percent !== undefined && initialData.vatav_percent !== null
          ? String(initialData.vatav_percent)
          : '0';
      setVatavType(initVatavType);
      setVatavPercent(initVatavType === 'PERCENT' ? initVatavVal : '0');
      setVatavPerBag(initVatavType === 'PER_BAG' ? initVatavVal : '0');
      setAvailableUnits(
        initialData.available_units && initialData.available_units.length > 0
          ? initialData.available_units
          : ['BAG', 'MAN', 'TON', 'QUINTAL']
      );
      setSellerCommissionRate(
        initialData.seller_commission_rate !== undefined && initialData.seller_commission_rate !== null
          ? String(initialData.seller_commission_rate)
          : '10'
      );
      setBuyerCommissionRate(
        initialData.buyer_commission_rate !== undefined && initialData.buyer_commission_rate !== null
          ? String(initialData.buyer_commission_rate)
          : '3'
      );
      setCommissionUnit(initialData.commission_unit || 'BAG');
      setNotes(initialData.notes || '');
      setIsActive(initialData.is_active ?? true);
    } else {
      setName('');
      setRateType('EX_FACTORY');
      setPriceUnit('BAG');
      setVatavType('PERCENT');
      setVatavPercent('0');
      setVatavPerBag('0');
      setAvailableUnits(['BAG', 'MAN', 'TON', 'QUINTAL']);
      setSellerCommissionRate('10');
      setBuyerCommissionRate('3');
      setCommissionUnit('BAG');
      setNotes('');
      setIsActive(true);
    }
  }, [initialData, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const toggleAvailableUnit = (unitId: string) => {
    if (availableUnits.includes(unitId)) {
      if (availableUnits.length > 1) {
        setAvailableUnits(availableUnits.filter((u) => u !== unitId));
      } else {
        toast.error('ઓછામાં ઓછું એક યુનિટ પસંદ કરવું જરૂરી છે (At least 1 unit required).');
      }
    } else {
      setAvailableUnits([...availableUnits, unitId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error('પ્રોડક્ટનું નામ દાખલ કરો (Please enter product name).');
      return;
    }

    const vatavPctNum = vatavPercent ? parseFloat(vatavPercent) : 0;
    const vatavBagNum = vatavPerBag ? parseFloat(vatavPerBag) : 0;
    const effectiveVatavType: 'PERCENT' | 'PER_BAG' =
      vatavType === 'PER_BAG' || (vatavBagNum > 0 && vatavPctNum === 0) ? 'PER_BAG' : 'PERCENT';
    const effectiveVatavValue = effectiveVatavType === 'PER_BAG' ? vatavBagNum : vatavPctNum;

    await onSubmit({
      name: trimmed,
      rate_type: rateType,
      xfactory_rate: Number(initialData?.xfactory_rate || 0),
      for_rate: Number(initialData?.for_rate || 0),
      price_unit: priceUnit,
      vatav_type: effectiveVatavType,
      vatav_percent: effectiveVatavValue,
      available_units: availableUnits,
      seller_commission_rate: sellerCommissionRate ? parseFloat(sellerCommissionRate) : 0,
      buyer_commission_rate: buyerCommissionRate ? parseFloat(buyerCommissionRate) : 0,
      commission_unit: commissionUnit || 'BAG',
      notes: notes.trim(),
      is_active: isActive,
    });
  };

  const handleSelectSuggestion = (suggested: string) => {
    setName(suggested);
    inputRef.current?.focus();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle="જલારામ બ્રોકર્સ - કેટલ ફીડ અને ઓઇલ કેક પ્રોડક્ટ માસ્ટર"
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto px-1">
        {/* Commodity / Product Name */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
            પ્રોડક્ટનું નામ (Commodity / Item Name) <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="દા.ત. શ્રી વિજય કપાસ ખોળ / Kapas Khol"
              required
              disabled={isLoading}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#0B3B24]/20 focus:border-[#0B3B24] transition-all"
            />
          </div>
          <p className="text-[11px] text-slate-500">
            સૌદા એન્ટ્રી (F6), પેન્ડિંગ ઓર્ડર અને રિકવરીમાં આ નામ દેખાશે.
          </p>
        </div>

        {/* Quick Suggestion Chips */}
        {!isEditing && (
          <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-100 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <Sparkles size={14} className="text-emerald-700" />
              <span>વારંવાર વપરાતી કોમોડિટીઝ (Quick Suggestions):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_COMMODITIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className="px-2.5 py-1 text-xs font-medium rounded-lg bg-white border border-emerald-200 text-emerald-900 hover:bg-emerald-100 hover:border-emerald-300 transition-colors shadow-2xs cursor-pointer flex items-center gap-1"
                >
                  <span>{item}</span>
                  {name === item && <Check size={12} className="text-emerald-700" />}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Rates: Select Ex-Factory OR F.O.R. + Enter Value + Vatav % */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wider">
              <DollarSign size={14} className="text-[#0B3B24]" />
              <span>ભાવ પ્રકાર અને વટાવ (Rate Type & Vatav %):</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRateType('EX_FACTORY')}
                className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  rateType === 'EX_FACTORY'
                    ? 'bg-[#0B3B24] text-white border-[#0B3B24] shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                🏭 Ex-Factory (મીલ રેટ)
              </button>
              <button
                type="button"
                onClick={() => setRateType('FOR')}
                className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  rateType === 'FOR'
                    ? 'bg-sky-700 text-white border-sky-700 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                🚚 F.O.R. (પહોંચ રેટ)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Price Unit (in place of Ex-Factory / FOR rate box) */}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                રેટ યુનિટ (Per Unit):
              </label>
              <select
                value={priceUnit}
                onChange={(e) => setPriceUnit(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24]"
              >
                <option value="BAG">Per BAG (બોરી દીઠ)</option>
                <option value="MAN">Per મણ (20 KG)</option>
                <option value="TON">Per TON (ટન)</option>
                <option value="QUINTAL">Per QUINTAL (ક્વિન્ટલ)</option>
                <option value="KG">Per KG (કિલો)</option>
              </select>
            </div>

            {/* Vatav: 2 boxes for % and ₹/Bag */}
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                વટાવ (Vatav):
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={vatavPercent}
                    onChange={(e) => {
                      const val = e.target.value;
                      setVatavPercent(val);
                      if (parseFloat(val) > 0) {
                        setVatavType('PERCENT');
                        setVatavPerBag('0');
                      }
                    }}
                    placeholder="દા.ત. 1"
                    className={`w-full pl-3 pr-8 py-2 bg-white border rounded-lg text-xs font-bold text-amber-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24] ${
                      vatavType === 'PERCENT' && parseFloat(vatavPercent || '0') > 0
                        ? 'border-amber-500 ring-1 ring-amber-400'
                        : 'border-slate-300'
                    }`}
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 font-bold text-[11px]">
                    %
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={vatavPerBag}
                    onChange={(e) => {
                      const val = e.target.value;
                      setVatavPerBag(val);
                      if (parseFloat(val) > 0) {
                        setVatavType('PER_BAG');
                        setVatavPercent('0');
                      }
                    }}
                    placeholder="દા.ત. 10"
                    className={`w-full pl-3 pr-12 py-2 bg-white border rounded-lg text-xs font-bold text-amber-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24] ${
                      vatavType === 'PER_BAG' && parseFloat(vatavPerBag || '0') > 0
                        ? 'border-amber-500 ring-1 ring-amber-400'
                        : 'border-slate-300'
                    }`}
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 font-bold text-[11px]">
                    ₹/Bag
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Commission / Brokerage (Seller & Buyer) Section */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wider">
              <Coins size={14} className="text-[#0B3B24]" />
              <span>દલાલી / કમિશન વિગત (Commission & Brokerage Rates):</span>
            </div>
            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-full border border-emerald-200">
              મિડલમેન કમિશન (Middleman)
            </span>
          </div>

          <p className="text-[11px] text-slate-500">
            આપણે દલાલ (મિડલમેન) હોવાથી સેલર (મિલ) અને બાયર (વેપારી) બંને પક્ષનું કમિશન રેટ નક્કી કરી શકાય છે.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Commission Rate (Seller) */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Commission Rate (Seller):
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-[11px] font-mono">
                  123
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={sellerCommissionRate}
                  onChange={(e) => setSellerCommissionRate(e.target.value)}
                  placeholder="દા.ત. 10"
                  className="w-full pl-10 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24]"
                />
              </div>
            </div>

            {/* Commission Rate (Buyer) */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Commission Rate (Buyer):
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-[11px] font-mono">
                  123
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={buyerCommissionRate}
                  onChange={(e) => setBuyerCommissionRate(e.target.value)}
                  placeholder="દા.ત. 3"
                  className="w-full pl-10 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24]"
                />
              </div>
            </div>

            {/* Commission Unit */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Unit (કમિશન યુનિટ):
              </label>
              <div className="relative">
                <select
                  value={commissionUnit}
                  onChange={(e) => setCommissionUnit(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24]"
                >
                  <option value="BAG">BAG (બોરી)</option>
                  <option value="MAN">MAN (મણ / 20kg)</option>
                  <option value="TON">TON (ટન)</option>
                  <option value="QUINTAL">QUINTAL (ક્વિન્ટલ)</option>
                  <option value="KG">KG (કિલો)</option>
                  <option value="AMOUNT">Per Amount (રકમ દીઠ / %)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Info Box matching the user screenshot */}
          <div className="p-3 bg-blue-50/80 border border-blue-200/90 rounded-xl flex items-start gap-3 shadow-2xs">
            <Info size={18} className="text-blue-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-blue-900 flex items-center gap-1.5">
                <span>Seller Comm:</span>
                <span className="font-mono text-emerald-800 font-extrabold text-sm">
                  {sellerCommissionRate || '0'}
                </span>
                <span>
                  {commissionUnit === 'AMOUNT' ? '% per Amount' : `per ${commissionUnit}`}
                </span>
              </p>
              <p className="font-bold text-blue-900 flex items-center gap-1.5">
                <span>Buyer Comm:</span>
                <span className="font-mono text-sky-800 font-extrabold text-sm">
                  {buyerCommissionRate || '0'}
                </span>
                <span>
                  {commissionUnit === 'AMOUNT' ? '% per Amount' : `per ${commissionUnit}`}
                </span>
              </p>
              <div className="pt-1.5 border-t border-blue-200/80 mt-1 flex items-center gap-2">
                <span className="text-[11px] text-slate-600 font-semibold">
                  કુલ કમિશન આવક (Total Brokerage Earned):
                </span>
                <span className="font-mono font-black text-emerald-900 text-xs bg-emerald-100/90 px-2 py-0.5 rounded-md border border-emerald-300">
                  {commissionUnit === 'AMOUNT'
                    ? `${(Number(sellerCommissionRate || 0) + Number(buyerCommissionRate || 0)).toFixed(2)}% per Amount`
                    : `₹${(Number(sellerCommissionRate || 0) + Number(buyerCommissionRate || 0)).toFixed(2)} per ${commissionUnit}`}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Available Quantity Units (Tone, Man, Bag, Quintal, Kg) */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
            આ પ્રોડક્ટ કયા કયા જથ્થામાં ઉપલબ્ધ છે? (Available Quantity Units):
          </label>
          <div className="flex flex-wrap gap-2 pt-1">
            {QUANTITY_UNIT_OPTIONS.map((opt) => {
              const isSelected = availableUnits.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleAvailableUnit(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                    isSelected
                      ? 'bg-[#0B3B24] text-white border-[#0B3B24]'
                      : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                  }`}
                >
                  <Check size={12} className={isSelected ? 'text-emerald-300' : 'opacity-0'} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500">
            સૌદા એન્ટ્રી (F6) વખતે અહીં પસંદ કરેલા યુનિટ્સ આપોઆપ જોવા મળશે.
          </p>
        </div>

        {/* Product Notes */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
          <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
            નોંધ (Product Notes):
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="દા.ત. ગુણવત્તા, પેકિંગ, ડિલિવરી શરતો અથવા ખાસ નોંધ..."
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0B3B24] resize-y"
            disabled={isLoading}
          />
          <p className="text-[11px] text-slate-500">
            અહીં લખેલી નોંધ સોદા કોન્ટ્રાક્ટ નોટ (Contract Note PDF &amp; Print) માં દેખાશે.
          </p>
        </div>

        {/* Status Toggle */}
        <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
          <div>
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
              સ્થિતિ (Trading Status)
            </span>
            <p className="text-[11px] text-slate-500 mt-0.5">
              સક્રિય હોય ત્યારે જ સૌદા નોંધણી (Sauda Entry F6) માં દેખાશે.
            </p>
          </div>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="sr-only peer"
              disabled={isLoading}
            />
            <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#0B3B24] relative shadow-inner" />
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded ${
                isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {isActive ? 'Active (સક્રિય)' : 'Inactive (નિષ્ક્રિય)'}
            </span>
          </label>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
          >
            રદ કરો (Cancel)
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="px-5 py-2 text-xs font-bold text-white bg-[#0B3B24] hover:bg-[#124b30] rounded-xl transition-all shadow-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer"
          >
            {isLoading ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>સાચવી રહ્યું છે...</span>
              </>
            ) : (
              <>
                <Package size={14} />
                <span>{isEditing ? 'સુધારો (Update Product)' : 'સાચવો (Save Product)'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};
