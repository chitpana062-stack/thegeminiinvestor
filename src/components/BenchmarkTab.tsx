import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, KeyRound, Loader2 } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BENCHMARK_TIMEFRAMES,
  BenchmarkTimeframe,
  buildDailyTwrRecords,
  computeTimeframePerformance,
  DailyHistoryStore,
  HISTORICAL_START_DATE,
  loadDailyHistoryStore,
  syncDailyHistoryQueue,
} from '../services/twelveData';
import { Holding, StockQuote, Transaction } from '../types/portfolio';
import { formatCurrency, formatPercent } from '../utils/format';

interface BenchmarkTabProps {
  transactions: Transaction[];
  holdings: Holding[];
  quotes: Record<string, StockQuote>;
  twelveDataKey: string;
}

const SECTOR_COLORS = [
  '#3B82F6',
  '#8B5CF6',
  '#10B981',
  '#F59E0B',
  '#06B6D4',
  '#EC4899',
  '#84CC16',
];

export const BenchmarkTab: React.FC<BenchmarkTabProps> = ({
  transactions,
  holdings,
  quotes,
  twelveDataKey,
}) => {
  const [timeframe, setTimeframe] = useState<BenchmarkTimeframe>('All');
  const [historyStore, setHistoryStore] = useState<DailyHistoryStore>(() =>
    loadDailyHistoryStore()
  );
  const [queueStatus, setQueueStatus] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const uniqueTickers = useMemo(() => {
    const set = new Set<string>(['SPY', 'QQQ']);
    for (const tx of transactions) {
      set.add(tx.ticker.toUpperCase().trim());
    }
    return Array.from(set);
  }, [transactions]);

  const earliestNeededDate = useMemo(() => {
    let minDate = HISTORICAL_START_DATE;
    for (const tx of transactions) {
      if (tx.date && tx.date < minDate) {
        minDate = tx.date;
      }
    }
    return minDate;
  }, [transactions]);

  const earliestPortfolioDate = useMemo(() => {
    if (transactions.length === 0) return null;
    let minDate = transactions[0].date;
    for (const tx of transactions) {
      if (tx.date < minDate) minDate = tx.date;
    }
    return minDate;
  }, [transactions]);

  const runSync = async (forceRefresh = false) => {
    if (!twelveDataKey || isSyncing) return;
    setIsSyncing(true);
    setFetchError(null);
    try {
      const updated = await syncDailyHistoryQueue(
        uniqueTickers,
        earliestNeededDate,
        twelveDataKey,
        forceRefresh,
        ({ store, statusText, error }) => {
          setHistoryStore(store);
          setQueueStatus(statusText);
          if (error) setFetchError(error);
        }
      );
      setHistoryStore(updated);
    } finally {
      setIsSyncing(false);
      setQueueStatus(null);
    }
  };

  useEffect(() => {
    if (!twelveDataKey) return;
    runSync(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [twelveDataKey, uniqueTickers.join(','), earliestNeededDate]);

  // Build daily TWR records reactively whenever historyStore, transactions, or live Finnhub quotes change
  const dailyRecords = useMemo(
    () => buildDailyTwrRecords(transactions, historyStore, quotes),
    [transactions, historyStore, quotes]
  );

  // Compute performance across all 7 timeframes
  const allTimeframeRows = useMemo(
    () =>
      BENCHMARK_TIMEFRAMES.map((tf) =>
        computeTimeframePerformance(dailyRecords, tf, earliestPortfolioDate)
      ),
    [dailyRecords, earliestPortfolioDate]
  );

  const activeRow = useMemo(
    () => allTimeframeRows.find((r) => r.timeframe === timeframe) ?? allTimeframeRows[4],
    [allTimeframeRows, timeframe]
  );

  const ytdRow = useMemo(
    () => allTimeframeRows.find((r) => r.timeframe === 'YTD') ?? allTimeframeRows[4],
    [allTimeframeRows]
  );

  // Sector Allocation aggregation from current holdings
  const sectorAllocations = useMemo(() => {
    const map = new Map<
      string,
      { sector: string; tickers: string[]; marketValue: number; allocationPercent: number }
    >();

    for (const h of holdings) {
      const sec = h.profile?.sector || 'US Equity';
      const existing = map.get(sec);
      if (existing) {
        existing.tickers.push(h.ticker);
        existing.marketValue += h.marketValue;
        existing.allocationPercent += h.allocationPercent;
      } else {
        map.set(sec, {
          sector: sec,
          tickers: [h.ticker],
          marketValue: h.marketValue,
          allocationPercent: h.allocationPercent,
        });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.marketValue - a.marketValue)
      .map((item, idx) => ({
        ...item,
        color: SECTOR_COLORS[idx % SECTOR_COLORS.length],
      }));
  }, [holdings]);

  const hasChartData = activeRow && activeRow.series.length >= 2;

  const renderSignedPct = (val: number | null, bold = false) => {
    if (val === null || !Number.isFinite(val)) {
      return <span className="font-num text-slate-500">—</span>;
    }
    const isPos = val >= 0;
    return (
      <span
        className={`font-num ${bold ? 'font-bold' : 'font-semibold'} ${
          isPos ? 'text-emerald-400' : 'text-rose-400'
        }`}
      >
        {formatPercent(val, true)}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Error / Queue Status Banner */}
      {fetchError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-200"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{fetchError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFetchError(null)}
            className="text-xs text-rose-300 underline cursor-pointer"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Top Row: Left Chart (8 cols) + Right Summary & Sector Cards (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Chart Card */}
        <div className="lg:col-span-8 bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col">
          {/* Timeframe Selector & Sync Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0B0F19] border border-slate-800 flex-wrap">
              {BENCHMARK_TIMEFRAMES.map((tf) => {
                const isActive = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-num font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>

            {queueStatus && (
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-sky-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{queueStatus}</span>
                </span>
              </div>
            )}
          </div>

          {/* Chart Legend & Date Range */}
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-2 text-xs">
            <div className="inline-flex items-center gap-1.5 text-slate-200">
              <span className="w-3 h-3 rounded-full border-2 border-emerald-500 bg-emerald-500/30" />
              <span>พอร์ตโฟลิโอของคุณ (%)</span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-slate-200">
              <span className="w-3 h-3 rounded-full border-2 border-blue-500 bg-blue-500/30" />
              <span>Nasdaq 100 (%)</span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-slate-200">
              <span className="w-3 h-3 rounded-full border-2 border-slate-400 bg-slate-400/30" />
              <span>S&amp;P 500 (%)</span>
            </div>
            {hasChartData && (
              <span className="font-num text-[11px] text-slate-400">
                ({activeRow.series[0].date} ถึง {activeRow.series[activeRow.series.length - 1].date})
              </span>
            )}
          </div>

          {/* Recharts Cumulative TWR Area/Line Chart */}
          {!twelveDataKey && !hasChartData ? (
            <div className="flex-1 min-h-[320px] flex flex-col items-center justify-center text-center p-6 rounded-xl bg-[#0B0F19] border border-slate-800/70 space-y-3">
              <KeyRound className="w-8 h-8 text-amber-400" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  ต้องใช้ Twelve Data API Key สำหรับดึงราคาปิดรายวันย้อนหลัง
                </p>
                <p className="text-xs text-slate-400 max-w-md">
                  กรุณาใส่ TWELVE_DATA_API_KEY ในไฟล์ <span className="font-num text-slate-200">src/config.ts</span> เพื่อสร้างกราฟ Time-Weighted Return เทียบ S&amp;P 500 และ Nasdaq 100
                </p>
              </div>
            </div>
          ) : !hasChartData ? (
            <div className="flex-1 min-h-[320px] flex flex-col items-center justify-center text-center p-6 rounded-xl bg-[#0B0F19] border border-slate-800/70 gap-2">
              {isSyncing ? (
                <>
                  <Loader2 className="w-7 h-7 text-blue-400 animate-spin" />
                  <p className="text-xs text-slate-300">
                    {queueStatus || 'กำลังโหลดราคาปิดรายวันจาก Twelve Data...'}
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  ยังไม่มีข้อมูลราคาปิดรายวันเพียงพอสำหรับช่วงเวลา {timeframe}
                </p>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-[320px] w-full mt-1">
              <ResponsiveContainer width="100%" height={340}>
                <ComposedChart
                  data={activeRow.series}
                  margin={{ top: 10, right: 12, left: 0, bottom: 10 }}
                >
                  <defs>
                    <linearGradient id="portfolioAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    tickLine={false}
                    minTickGap={18}
                    angle={-35}
                    textAnchor="end"
                    height={46}
                  />
                  <YAxis
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val}%`}
                    width={46}
                  />
                  <ReferenceLine y={0} stroke="#334155" strokeDasharray="3 3" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload;
                      return (
                        <div className="bg-[#0B0F19] border border-slate-700 rounded-xl p-3 shadow-2xl text-xs space-y-1.5">
                          <div className="font-num font-semibold text-white border-b border-slate-800 pb-1">
                            {pt.date}
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-emerald-400">พอร์ตของคุณ</span>
                            <span className="font-num font-semibold text-emerald-400">
                              {formatPercent(pt.portfolioPct, true)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-blue-400">Nasdaq 100 (QQQ)</span>
                            <span className="font-num font-semibold text-blue-400">
                              {formatPercent(pt.nasdaqPct, true)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-300">S&amp;P 500 (SPY)</span>
                            <span className="font-num font-semibold text-slate-300">
                              {formatPercent(pt.sp500Pct, true)}
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="portfolioPct"
                    stroke="#10B981"
                    strokeWidth={2.2}
                    fill="url(#portfolioAreaGrad)"
                    dot={false}
                    activeDot={{ r: 4, fill: '#10B981' }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="nasdaqPct"
                    stroke="#3B82F6"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: '#3B82F6' }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="sp500Pct"
                    stroke="#94A3B8"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: '#94A3B8' }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right Column: Benchmark Summary + Sector Allocation */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Card 1: YTD Benchmark Comparison */}
          <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-300">ผลตอบแทนพอร์ต (YTD)</span>
              {renderSignedPct(ytdRow?.portfolioPct ?? null, true)}
            </div>
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-300">S&amp;P 500 (SPY)</span>
              {renderSignedPct(ytdRow?.sp500Pct ?? null)}
            </div>
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-300">Nasdaq 100 (QQQ)</span>
              {renderSignedPct(ytdRow?.nasdaqPct ?? null)}
            </div>

            <div className="border-t border-slate-800/80 pt-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-200 font-medium">ส่วนต่างชนะ/แพ้ S&amp;P 500</span>
                {renderSignedPct(ytdRow?.alphaSp500 ?? null, true)}
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-200 font-medium">ส่วนต่างชนะ/แพ้ Nasdaq 100</span>
                {renderSignedPct(ytdRow?.alphaNasdaq ?? null, true)}
              </div>
            </div>
          </div>

          {/* Card 2: Sector Allocation */}
          <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex-1 flex flex-col">
            <div>
              <h2 className="text-base font-semibold text-white">
                สัดส่วนตาม Sector (Sector Allocation)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                สรุปน้ำหนักและมูลค่าของแต่ละ Sector ในพอร์ตปัจจุบัน
              </p>
            </div>

            {sectorAllocations.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-500">
                ยังไม่มีหุ้นในพอร์ต
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {sectorAllocations.map((sec) => (
                  <div key={sec.sector} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-200">
                        {sec.sector}{' '}
                        <span className="text-slate-400 font-num">
                          ({sec.tickers.join(', ')})
                        </span>
                      </span>
                      <span className="font-num text-slate-200 whitespace-nowrap shrink-0">
                        {sec.allocationPercent.toFixed(2)}% · {formatCurrency(sec.marketValue)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(3, sec.allocationPercent))}%`,
                          backgroundColor: sec.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Full-Width Comparison Table (7D – All) */}
      <section
        aria-label="ตารางเปรียบเทียบผลตอบแทนทุกช่วงเวลา"
        className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5"
      >
        <div className="pb-3.5 border-b border-slate-800/70">
          <h2 className="text-base sm:text-lg font-semibold text-white">
            ตารางเปรียบเทียบผลตอบแทนทุกช่วงเวลา (7D – All)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            อัปเดตตัวเลขทุกช่วงเวลาทันทีเมื่อราคาหุ้นและดัชนี SPY / QQQ ขยับจาก Finnhub
          </p>
        </div>

        <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5">
          <table className="w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/70 text-[12px] text-slate-400 font-medium">
                <th className="py-3 pr-4 font-medium">ช่วงเวลา</th>
                <th className="py-3 px-3 text-right font-medium">พอร์ตของคุณ</th>
                <th className="py-3 px-3 text-right font-medium">S&amp;P 500 (SPY)</th>
                <th className="py-3 px-3 text-right font-medium">Nasdaq 100 (QQQ)</th>
                <th className="py-3 px-3 text-right font-medium">Alpha vs S&amp;P 500</th>
                <th className="py-3 pl-3 text-right font-medium">Alpha vs Nasdaq 100</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {allTimeframeRows.map((row) => {
                const isSelected = row.timeframe === timeframe;
                return (
                  <tr
                    key={row.timeframe}
                    onClick={() => setTimeframe(row.timeframe)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-600/10' : 'hover:bg-slate-800/25'
                    }`}
                  >
                    <td className="py-3.5 pr-4 font-num text-xs sm:text-[13px] font-bold text-white">
                      {row.timeframe}
                    </td>
                    <td className="py-3.5 px-3 text-right text-xs sm:text-[13px]">
                      {renderSignedPct(row.portfolioPct, true)}
                    </td>
                    <td className="py-3.5 px-3 text-right text-xs sm:text-[13px]">
                      {renderSignedPct(row.sp500Pct)}
                    </td>
                    <td className="py-3.5 px-3 text-right text-xs sm:text-[13px]">
                      {renderSignedPct(row.nasdaqPct)}
                    </td>
                    <td className="py-3.5 px-3 text-right text-xs sm:text-[13px]">
                      {renderSignedPct(row.alphaSp500, true)}
                    </td>
                    <td className="py-3.5 pl-3 text-right text-xs sm:text-[13px]">
                      {renderSignedPct(row.alphaNasdaq, true)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
