import React, { useMemo, useState } from 'react';
import { ComputedTransaction, StockProfile } from '../types/portfolio';
import { formatCurrency, formatShares } from '../utils/format';
import { TickerLogo } from './TickerLogo';
import { PORTFOLIO_COLORS } from '../services/portfolio';

function getTickerColor(ticker: string): string {
  let hash = 0;
  for (let i = 0; i < ticker.length; i++) {
    hash = (hash * 31 + ticker.charCodeAt(i)) >>> 0;
  }
  return PORTFOLIO_COLORS[hash % PORTFOLIO_COLORS.length];
}

interface TransactionLedgerProps {
  transactions: ComputedTransaction[];
  profiles: Record<string, StockProfile>;
  onDeleteTransaction: (tx: ComputedTransaction) => void;
}

export const TransactionLedger: React.FC<TransactionLedgerProps> = ({
  transactions,
  profiles,
  onDeleteTransaction,
}) => {
  const [tickerFilter, setTickerFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');

  const visibleTransactions = useMemo(
    () => transactions.filter((tx) => !tx.hideFromLedger),
    [transactions]
  );

  const uniqueTickers = useMemo(() => {
    const set = new Set<string>();
    for (const tx of visibleTransactions) {
      set.add(tx.ticker);
    }
    return Array.from(set).sort();
  }, [visibleTransactions]);

  const filtered = useMemo(() => {
    return visibleTransactions.filter((tx) => {
      if (tickerFilter !== 'ALL' && tx.ticker !== tickerFilter) return false;
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      return true;
    });
  }, [visibleTransactions, tickerFilter, typeFilter]);

  return (
    <section
      aria-label="ประวัติการบันทึกซื้อขาย"
      className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5"
    >
      {/* Header & Filters */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800/70">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-white">
            ประวัติการบันทึกซื้อขาย (Transaction Ledger)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            รายการซื้อขายที่บันทึกเพิ่มเติมจะคำนวณต้นทุนถัวเฉลี่ย (Weighted Average) และกำไรที่รับรู้ให้อัตโนมัติ
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="กรองตามหุ้น"
            value={tickerFilter}
            onChange={(e) => setTickerFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#0E131F] border border-slate-800 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="ALL">ทุกหุ้น ({uniqueTickers.length} ตัว)</option>
            {uniqueTickers.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="กรองตามประเภท"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'BUY' | 'SELL')}
            className="px-3 py-2 rounded-xl bg-[#0E131F] border border-slate-800 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="ALL">ทุกประเภท</option>
            <option value="BUY">BUY</option>
            <option value="SELL">SELL</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="py-10 text-center text-xs sm:text-sm text-slate-400">
          ไม่พบรายการซื้อขายที่ตรงกับเงื่อนไข
        </div>
      ) : (
        <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5">
          <table className="w-full min-w-[880px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/70 text-[12px] text-slate-400 font-medium">
                <th className="py-3 pr-3 font-medium">วันที่</th>
                <th className="py-3 px-2.5 font-medium">หุ้น</th>
                <th className="py-3 px-2.5 font-medium">ประเภท</th>
                <th className="py-3 px-2.5 text-right font-medium">จำนวนหุ้น</th>
                <th className="py-3 px-2.5 text-right font-medium">ราคา/หุ้น</th>
                <th className="py-3 px-2.5 text-right font-medium">มูลค่าสุทธิ</th>
                <th className="py-3 px-2.5 text-right font-medium">Realized P&amp;L</th>
                <th className="py-3 px-3 font-medium">หมายเหตุ</th>
                <th className="py-3 pl-2 text-right font-medium">ลบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((tx) => {
                const isBuy = tx.type === 'BUY';
                const profile = profiles[tx.ticker];
                const realizedPos = (tx.realizedPnl ?? 0) >= 0;
                return (
                  <tr key={tx.id} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-3.5 pr-3 font-num text-[13px] text-slate-300 whitespace-nowrap">
                      {tx.date}
                    </td>
                    <td className="py-3.5 px-2.5">
                      <div className="flex items-center gap-2.5">
                        <TickerLogo
                          ticker={tx.ticker}
                          logoUrl={profile?.logo}
                          domain={profile?.domain}
                          website={profile?.weburl}
                          accentColor={getTickerColor(tx.ticker)}
                          size="sm"
                        />
                        <span className="text-sm font-bold text-white">{tx.ticker}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-2.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-num font-semibold tracking-wide ${
                          isBuy
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-slate-200">
                      {formatShares(tx.shares)}
                    </td>
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-slate-200">
                      {formatCurrency(tx.price)}
                    </td>
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] font-medium text-white">
                      {formatCurrency(tx.netValue)}
                    </td>
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] font-medium">
                      {tx.realizedPnl === null ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <span className={realizedPos ? 'text-emerald-400' : 'text-rose-400'}>
                          {formatCurrency(tx.realizedPnl, true)}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-300 max-w-[280px] truncate">
                      {tx.note || '—'}
                    </td>
                    <td className="py-3.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx)}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                      >
                        ลบ
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
