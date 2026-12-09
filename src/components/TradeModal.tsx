import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { searchSymbols } from '../services/finnhub';
import { validateTransaction } from '../services/portfolio';
import {
  Holding,
  SearchResultItem,
  StockQuote,
  Transaction,
  TransactionType,
} from '../types/portfolio';
import { formatCurrency, formatShares, generateAutoNote } from '../utils/format';

export interface TradeModalInitialValues {
  type?: TransactionType;
  ticker?: string;
  date?: string;
  shares?: string;
  price?: string;
  fee?: string;
}

interface TradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void;
  existingTransactions: Transaction[];
  holdings: Holding[];
  quotes: Record<string, StockQuote>;
  finnhubApiKey: string;
  initialValues?: TradeModalInitialValues;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  existingTransactions,
  holdings,
  quotes,
  finnhubApiKey,
  initialValues,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [type, setType] = useState<TransactionType>('BUY');
  const [ticker, setTicker] = useState('');
  const [date, setDate] = useState(todayStr);
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [fee, setFee] = useState('0');
  const [note, setNote] = useState('');
  const [noteEditedManually, setNoteEditedManually] = useState(false);

  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const searchTimeoutRef = useRef<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setType(initialValues?.type ?? 'BUY');
    setTicker((initialValues?.ticker ?? '').toUpperCase());
    setDate(initialValues?.date ?? todayStr);
    setShares(initialValues?.shares ?? '');
    const initTicker = (initialValues?.ticker ?? '').toUpperCase();
    const defaultPrice =
      initialValues?.price ??
      (initTicker && quotes[initTicker]?.currentPrice
        ? quotes[initTicker].currentPrice.toFixed(2)
        : '');
    setPrice(defaultPrice);
    setFee(initialValues?.fee ?? '0');
    setNoteEditedManually(false);
    setNote('');
    setFormError(null);
    setSearchError(null);
    setSearchResults([]);
    setShowDropdown(false);
  }, [isOpen, initialValues, todayStr, quotes]);

  // Auto-generate note unless manually edited
  useEffect(() => {
    if (noteEditedManually) return;
    const cleanTicker = ticker.trim().toUpperCase();
    const numShares = parseFloat(shares);
    const numPrice = parseFloat(price);
    if (cleanTicker && Number.isFinite(numShares) && numShares > 0 && Number.isFinite(numPrice) && numPrice > 0) {
      setNote(generateAutoNote(type, cleanTicker, numShares, numPrice));
    } else {
      setNote('');
    }
  }, [type, ticker, shares, price, noteEditedManually]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!isOpen) return null;

  const cleanTicker = ticker.trim().toUpperCase();
  const heldPosition = holdings.find((h) => h.ticker === cleanTicker);
  const liveQuote = cleanTicker ? quotes[cleanTicker] : undefined;

  const handleTickerChange = (val: string) => {
    const upper = val.toUpperCase();
    setTicker(upper);
    setFormError(null);
    setSearchError(null);

    if (searchTimeoutRef.current) {
      window.clearTimeout(searchTimeoutRef.current);
    }

    if (!upper.trim() || !finnhubApiKey) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    setIsSearching(true);
    setShowDropdown(true);
    searchTimeoutRef.current = window.setTimeout(async () => {
      try {
        const results = await searchSymbols(upper, finnhubApiKey);
        setSearchResults(results);
        setSearchError(null);
      } catch (err: unknown) {
        setSearchResults([]);
        setSearchError(err instanceof Error ? err.message : 'ค้นหา Ticker ไม่สำเร็จ');
      } finally {
        setIsSearching(false);
      }
    }, 320);
  };

  const handleSelectSearchItem = (item: SearchResultItem) => {
    const sym = item.symbol.toUpperCase();
    setTicker(sym);
    setShowDropdown(false);
    if (!price && quotes[sym]?.currentPrice) {
      setPrice(quotes[sym].currentPrice.toFixed(2));
    }
  };

  const numShares = parseFloat(shares) || 0;
  const numPrice = parseFloat(price) || 0;
  const numFee = parseFloat(fee) || 0;
  const estimatedNet =
    type === 'BUY' ? numShares * numPrice + numFee : Math.max(0, numShares * numPrice - numFee);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const candidate: Omit<Transaction, 'id' | 'createdAt'> = {
      type,
      ticker: cleanTicker,
      date,
      shares: numShares,
      price: numPrice,
      fee: numFee,
      note:
        note.trim() ||
        (cleanTicker && numShares > 0 && numPrice > 0
          ? generateAutoNote(type, cleanTicker, numShares, numPrice)
          : ''),
    };

    const validation = validateTransaction(existingTransactions, candidate);
    if (!validation.valid) {
      setFormError(validation.error || 'ข้อมูลไม่ถูกต้อง');
      return;
    }

    onSubmit(candidate);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-modal-title"
    >
      <div className="w-full max-w-lg bg-[#131926] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
          <h3 id="trade-modal-title" className="text-base sm:text-lg font-semibold text-white">
            บันทึกซื้อ / ขายหุ้นสหรัฐฯ
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* BUY / SELL Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-slate-400 mb-1.5">ประเภทรายการ</span>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#0B0F19] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setType('BUY');
                  setFormError(null);
                }}
                className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  type === 'BUY'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                BUY (ซื้อ)
              </button>
              <button
                type="button"
                onClick={() => {
                  setType('SELL');
                  setFormError(null);
                }}
                className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  type === 'SELL'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                SELL (ขาย)
              </button>
            </div>
          </div>

          {/* Ticker with Finnhub /search autocomplete */}
          <div className="relative" ref={dropdownRef}>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="trade-ticker" className="text-xs font-medium text-slate-400">
                ชื่อย่อหุ้น (Ticker)
              </label>
              {heldPosition && (
                <span className="text-[11px] font-num text-sky-400">
                  ถืออยู่: {formatShares(heldPosition.shares)} หุ้น
                </span>
              )}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="trade-ticker"
                type="text"
                value={ticker}
                onChange={(e) => handleTickerChange(e.target.value)}
                onFocus={() => {
                  if (searchResults.length > 0) setShowDropdown(true);
                }}
                placeholder="เช่น NVDA, AAPL, MSFT"
                required
                autoComplete="off"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num font-semibold text-white placeholder:text-slate-600 placeholder:font-sans focus:outline-none focus:border-blue-500 uppercase"
              />
              {isSearching && (
                <Loader2 className="w-4 h-4 text-blue-400 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {showDropdown && (searchResults.length > 0 || searchError) && (
              <div className="absolute z-20 mt-1.5 w-full max-h-52 overflow-y-auto rounded-xl bg-[#0E1422] border border-slate-700 shadow-2xl divide-y divide-slate-800/70">
                {searchError ? (
                  <div className="px-3.5 py-2.5 text-xs text-rose-400">{searchError}</div>
                ) : (
                  searchResults.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => handleSelectSearchItem(item)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/70 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-num font-bold text-white">{item.symbol}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[260px]">
                          {item.description}
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">{item.type}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Date & Shares */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="trade-date" className="block text-xs font-medium text-slate-400 mb-1.5">
                วันที่ทำรายการ
              </label>
              <input
                id="trade-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="trade-shares" className="text-xs font-medium text-slate-400">
                  จำนวนหุ้น (รองรับเศษส่วน)
                </label>
                {type === 'SELL' && heldPosition && (
                  <button
                    type="button"
                    onClick={() => setShares(heldPosition.shares.toString())}
                    className="text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    ขายทั้งหมด
                  </button>
                )}
              </div>
              <input
                id="trade-shares"
                type="number"
                step="any"
                min="0.000001"
                value={shares}
                onChange={(e) => {
                  setShares(e.target.value);
                  setFormError(null);
                }}
                placeholder="0.0000"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Price & Fee */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="trade-price" className="text-xs font-medium text-slate-400">
                  ราคา/หุ้น ($ USD)
                </label>
                {liveQuote && (
                  <button
                    type="button"
                    onClick={() => setPrice(liveQuote.currentPrice.toFixed(2))}
                    className="text-[11px] font-num text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    ใช้ราคาตลาด (${liveQuote.currentPrice.toFixed(2)})
                  </button>
                )}
              </div>
              <input
                id="trade-price"
                type="number"
                step="any"
                min="0.0001"
                value={price}
                onChange={(e) => {
                  setPrice(e.target.value);
                  setFormError(null);
                }}
                placeholder="0.00"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="trade-fee" className="block text-xs font-medium text-slate-400 mb-1.5">
                ค่าธรรมเนียม ($ USD)
              </label>
              <input
                id="trade-fee"
                type="number"
                step="any"
                min="0"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label htmlFor="trade-note" className="block text-xs font-medium text-slate-400 mb-1.5">
              หมายเหตุ (สร้างให้อัตโนมัติ)
            </label>
            <input
              id="trade-note"
              type="text"
              value={note}
              onChange={(e) => {
                setNoteEditedManually(true);
                setNote(e.target.value);
              }}
              placeholder="เช่น ซื้อหุ้น NVDA จำนวน 1.1147 หุ้น ที่ราคา 138.82 USD"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-xs sm:text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Net Value Preview */}
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800/80 text-xs">
            <span className="text-slate-400">
              {type === 'BUY' ? 'ยอดรวมสุทธิที่จ่าย (รวมค่าธรรมเนียม)' : 'ยอดรวมสุทธิที่ได้รับ (หักค่าธรรมเนียม)'}
            </span>
            <span className="font-num text-sm font-semibold text-white">
              {formatCurrency(estimatedNet)}
            </span>
          </div>

          {formError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {formError}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer ${
                type === 'BUY'
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              บันทึกรายการ {type}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
