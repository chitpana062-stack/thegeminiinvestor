import React from 'react';
import { ConnectionMode, Holding, TransactionType } from '../types/portfolio';
import {
  formatCurrency,
  formatPercent,
  formatShares,
  formatTimeHHMMSS,
} from '../utils/format';
import { TickerLogo } from './TickerLogo';

interface HoldingsTableProps {
  holdings: Holding[];
  connectionMode: ConnectionMode;
  lastUpdatedAt: number | null;
  includeExtendedHours: boolean;
  onToggleExtendedHours: (val: boolean) => void;
  onQuickTrade: (ticker: string, type: TransactionType) => void;
  onSelectStock: (holding: Holding) => void;
  onOpenNewTrade: () => void;
  isLoading: boolean;
}

export const HoldingsTable: React.FC<HoldingsTableProps> = ({
  holdings,
  connectionMode,
  lastUpdatedAt,
  includeExtendedHours,
  onToggleExtendedHours,
  onQuickTrade,
  onSelectStock,
  onOpenNewTrade,
  isLoading,
}) => {
  const renderConnectionStatus = () => {
    const timeText = lastUpdatedAt ? formatTimeHHMMSS(lastUpdatedAt) : '--:--:--';
    if (connectionMode === 'no-key') {
      return (
        <div className="flex items-center gap-2 text-xs text-amber-400">
          <span>ยังไม่ได้ตั้งค่า FINNHUB_API_KEY ในไฟล์ src/config.ts (แสดงราคาทุนชั่วคราว)</span>
        </div>
      );
    }
    if (connectionMode === 'websocket') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-num text-emerald-400">
          <span>Real-Time WebSocket (Finnhub): {timeText}</span>
        </div>
      );
    }
    if (connectionMode === 'polling') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-num text-sky-400">
          <span>REST Polling (Finnhub 30s): {timeText}</span>
        </div>
      );
    }
    if (connectionMode === 'connecting') {
      return <span className="text-xs text-slate-400">กำลังเชื่อมต่อ Finnhub...</span>;
    }
    return (
      <span className="text-xs text-rose-400">
        การเชื่อมต่อขาดหาย · อัปเดตล่าสุด {timeText}
      </span>
    );
  };

  return (
    <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col h-full">
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800/70">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-white">
            รายการถือครอง (Holdings)
          </h2>
          <div className="mt-0.5">{renderConnectionStatus()}</div>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0E131F] border border-slate-800 text-xs text-slate-200 cursor-pointer select-none hover:border-slate-700 transition-colors">
          <input
            type="checkbox"
            checked={includeExtendedHours}
            onChange={(e) => onToggleExtendedHours(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
          />
          <span className="whitespace-nowrap">รวมราคา Pre/Post-Market</span>
        </label>
      </div>

      {/* Table Content */}
      {isLoading ? (
        <div className="py-4 space-y-3">
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 py-3 border-b border-slate-800/50 last:border-b-0"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-800 animate-pulse" />
                <div className="space-y-1.5">
                  <div className="h-4 w-16 bg-slate-800 rounded animate-pulse" />
                  <div className="h-3 w-24 bg-slate-800/70 rounded animate-pulse" />
                </div>
              </div>
              <div className="h-4 w-16 bg-slate-800 rounded animate-pulse" />
              <div className="h-4 w-16 bg-slate-800 rounded animate-pulse hidden sm:block" />
              <div className="h-4 w-20 bg-slate-800 rounded animate-pulse" />
              <div className="h-7 w-24 bg-slate-800 rounded animate-pulse" />
            </div>
          ))}
        </div>
      ) : holdings.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-14 text-center">
          <p className="text-sm text-slate-300 font-medium">ยังไม่มีหุ้นที่ถือครองในพอร์ต</p>
          <p className="mt-1 text-xs text-slate-400">
            บันทึกการซื้อหุ้นรายการแรกเพื่อเริ่มติดตามผลตอบแทนแบบ Real-Time
          </p>
          <button
            type="button"
            onClick={onOpenNewTrade}
            className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
          >
            + บันทึกซื้อ/ขายรายการแรก
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/70 text-[12px] text-slate-400 font-medium">
                <th className="py-3 pr-3 font-medium">หุ้น</th>
                <th className="py-3 px-2.5 text-right font-medium">จำนวนหุ้น</th>
                <th className="py-3 px-2.5 text-right font-medium">ต้นทุนเฉลี่ย</th>
                <th className="py-3 px-2.5 text-right font-medium">ราคาตลาด</th>
                <th className="py-3 px-2.5 text-right font-medium">มูลค่าปัจจุบัน</th>
                <th className="py-3 px-3 text-right font-medium">สัดส่วน</th>
                <th className="py-3 px-2.5 text-right font-medium">กำไร/ขาดทุน</th>
                <th className="py-3 pl-3 text-center font-medium">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {holdings.map((item) => {
                const dayPositive = item.dayChangePercent >= 0;
                const pnlPositive = item.unrealizedPnl >= 0;
                return (
                  <tr
                    key={item.ticker}
                    className="hover:bg-slate-800/25 transition-colors group"
                  >
                    {/* Stock: Logo + Ticker + Sector (clickable) */}
                    <td className="py-3.5 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectStock(item)}
                        className="flex items-center gap-3 text-left cursor-pointer group/btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
                      >
                        <TickerLogo
                          ticker={item.ticker}
                          logoUrl={item.profile?.logo}
                          domain={item.profile?.domain}
                          website={item.profile?.weburl}
                          accentColor={item.color}
                        />
                        <div>
                          <div className="text-sm font-bold text-white group-hover/btn:text-blue-400 transition-colors">
                            {item.ticker}
                          </div>
                          <div className="text-[11px] text-sky-400/90 leading-tight max-w-[130px] truncate">
                            {item.profile?.sector || 'US Equity'}
                          </div>
                        </div>
                      </button>
                    </td>

                    {/* Shares */}
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-slate-200">
                      {formatShares(item.shares)}
                    </td>

                    {/* Avg Cost */}
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-slate-300">
                      {formatCurrency(item.avgCost)}
                    </td>

                    {/* Market Price + Day % */}
                    <td className="py-3.5 px-2.5 text-right font-num">
                      <div className="text-[13px] font-medium text-white">
                        {item.hasQuote ? formatCurrency(item.marketPrice) : '—'}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          !item.hasQuote
                            ? 'text-slate-500'
                            : dayPositive
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {item.hasQuote ? formatPercent(item.dayChangePercent, true) : 'รอราคา'}
                      </div>
                    </td>

                    {/* Current Market Value */}
                    <td className="py-3.5 px-2.5 text-right font-num text-[13px] font-semibold text-white">
                      {formatCurrency(item.marketValue)}
                    </td>

                    {/* Allocation % + Progress bar */}
                    <td className="py-3.5 px-3 text-right">
                      <div className="inline-flex flex-col items-end gap-1.5">
                        <span className="font-num text-[12px] text-slate-200">
                          {item.allocationPercent.toFixed(2)}%
                        </span>
                        <div className="w-14 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, Math.max(4, item.allocationPercent))}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Unrealized P&L ($ & %) */}
                    <td className="py-3.5 px-2.5 text-right font-num">
                      <div
                        className={`text-[13px] font-semibold ${
                          pnlPositive ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatCurrency(item.unrealizedPnl, true)}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          pnlPositive ? 'text-emerald-400/90' : 'text-rose-400/90'
                        }`}
                      >
                        {formatPercent(item.unrealizedPnlPercent, true)}
                      </div>
                    </td>

                    {/* Actions: ซื้อ / ขาย */}
                    <td className="py-3.5 pl-3 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onQuickTrade(item.ticker, 'BUY')}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          ซื้อ
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickTrade(item.ticker, 'SELL')}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          ขาย
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
