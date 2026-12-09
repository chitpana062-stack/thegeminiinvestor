import React from 'react';
import { PortfolioSummary } from '../types/portfolio';
import { formatCurrency, formatPercent } from '../utils/format';

interface SummaryCardsProps {
  summary: PortfolioSummary;
  isLoading: boolean;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({ summary, isLoading }) => {
  const unrealizedPositive = summary.totalUnrealizedPnl >= 0;
  const realizedPositive = summary.totalRealizedPnl >= 0;

  return (
    <section
      aria-label="สรุปภาพรวมพอร์ต"
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-3.5"
    >
      {/* Card 1: Total Portfolio Value */}
      <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
        <span className="text-xs sm:text-[13px] text-slate-400 font-medium">
          มูลค่าพอร์ตปัจจุบัน
        </span>
        {isLoading ? (
          <div className="mt-2.5 space-y-2">
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse" />
            <div className="h-4 w-24 bg-slate-800/70 rounded animate-pulse" />
          </div>
        ) : (
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-bold font-num text-white tracking-tight">
              {formatCurrency(summary.totalMarketValue)}
            </div>
            <div className="mt-1 text-xs font-num text-slate-400">
              ต้นทุน: {formatCurrency(summary.totalCost)}
            </div>
          </div>
        )}
      </div>

      {/* Card 2: Unrealized P&L */}
      <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
        <span className="text-xs sm:text-[13px] text-slate-400 font-medium">
          กำไรที่ยังไม่รับรู้ (Unrealized)
        </span>
        {isLoading ? (
          <div className="mt-2.5 space-y-2">
            <div className="h-7 w-28 bg-slate-800 rounded animate-pulse" />
            <div className="h-4 w-16 bg-slate-800/70 rounded animate-pulse" />
          </div>
        ) : (
          <div className="mt-2">
            <div
              className={`text-xl sm:text-2xl font-bold font-num tracking-tight ${
                unrealizedPositive ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(summary.totalUnrealizedPnl, true)}
            </div>
            <div
              className={`mt-1 text-xs font-num font-medium ${
                unrealizedPositive ? 'text-emerald-400/90' : 'text-rose-400/90'
              }`}
            >
              {formatPercent(summary.totalUnrealizedPnlPercent, true)}
            </div>
          </div>
        )}
      </div>

      {/* Card 3: Realized P&L */}
      <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
        <span className="text-xs sm:text-[13px] text-slate-400 font-medium">
          กำไรที่รับรู้แล้ว (Realized)
        </span>
        {isLoading ? (
          <div className="mt-2.5 space-y-2">
            <div className="h-7 w-24 bg-slate-800 rounded animate-pulse" />
            <div className="h-4 w-28 bg-slate-800/70 rounded animate-pulse" />
          </div>
        ) : (
          <div className="mt-2">
            <div
              className={`text-xl sm:text-2xl font-bold font-num tracking-tight ${
                realizedPositive ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(summary.totalRealizedPnl, true)}
            </div>
            <div className="mt-1 text-xs text-slate-400">จากการขายที่บันทึกเพิ่ม</div>
          </div>
        )}
      </div>

      {/* Card 4: Alpha vs S&P 500 */}
      <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
        <span className="text-xs sm:text-[13px] text-slate-400 font-medium">
          Alpha เทียบ S&amp;P 500
        </span>
        {isLoading ? (
          <div className="mt-2.5 space-y-2">
            <div className="h-7 w-20 bg-slate-800 rounded animate-pulse" />
            <div className="h-4 w-28 bg-slate-800/70 rounded animate-pulse" />
          </div>
        ) : (
          <div className="mt-2">
            <div
              className={`text-xl sm:text-2xl font-bold font-num tracking-tight ${
                summary.alphaSp500 === null
                  ? 'text-slate-400'
                  : summary.alphaSp500 >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }`}
            >
              {summary.alphaSp500 !== null ? formatPercent(summary.alphaSp500, true) : '—'}
            </div>
            <div className="mt-1 text-xs font-num text-slate-400">
              S&amp;P 500 YTD:{' '}
              {summary.sp500YtdPercent !== null
                ? formatPercent(summary.sp500YtdPercent, true)
                : '—'}
            </div>
          </div>
        )}
      </div>

      {/* Card 5: Alpha vs Nasdaq 100 */}
      <div className="col-span-2 sm:col-span-1 bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
        <span className="text-xs sm:text-[13px] text-slate-400 font-medium">
          Alpha เทียบ Nasdaq 100
        </span>
        {isLoading ? (
          <div className="mt-2.5 space-y-2">
            <div className="h-7 w-20 bg-slate-800 rounded animate-pulse" />
            <div className="h-4 w-28 bg-slate-800/70 rounded animate-pulse" />
          </div>
        ) : (
          <div className="mt-2">
            <div
              className={`text-xl sm:text-2xl font-bold font-num tracking-tight ${
                summary.alphaNasdaq100 === null
                  ? 'text-slate-400'
                  : summary.alphaNasdaq100 >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }`}
            >
              {summary.alphaNasdaq100 !== null
                ? formatPercent(summary.alphaNasdaq100, true)
                : '—'}
            </div>
            <div className="mt-1 text-xs font-num text-slate-400">
              Nasdaq 100 YTD:{' '}
              {summary.nasdaq100YtdPercent !== null
                ? formatPercent(summary.nasdaq100YtdPercent, true)
                : '—'}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
