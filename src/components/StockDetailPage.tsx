import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  ExternalLink,
  FileSpreadsheet,
} from 'lucide-react';
import { fetchStockDetailBundle } from '../services/finnhub';
import { Holding } from '../types/portfolio';
import { FinancialLineItem, StockDetailBundle } from '../types/stockDetail';
import { formatCompactFinancial, formatCurrency, formatPercent } from '../utils/format';
import { TickerLogo } from './TickerLogo';
import { TradingViewChart } from './TradingViewChart';

interface StockDetailPageProps {
  holding: Holding;
  finnhubApiKey: string;
  onRefreshCompanyProfile: (ticker: string) => Promise<void>;
  onBack: () => void;
}

type SecFormFreq = '10-Q' | '10-K';
type SecStatementTab = 'ic' | 'bs' | 'cf' | 'all';

export const StockDetailPage: React.FC<StockDetailPageProps> = ({
  holding,
  finnhubApiKey,
  onRefreshCompanyProfile,
  onBack,
}) => {
  const [bundle, setBundle] = useState<StockDetailBundle | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [secFreq, setSecFreq] = useState<SecFormFreq>('10-Q');
  const [secTab, setSecTab] = useState<SecStatementTab>('ic');

  const loadDetails = async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const [data] = await Promise.all([
        fetchStockDetailBundle(holding.ticker, finnhubApiKey, forceRefresh),
        forceRefresh ? onRefreshCompanyProfile(holding.ticker) : Promise.resolve(),
      ]);
      setBundle(data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDetails(false);
    if (!holding.profile?.descriptionTh?.trim()) {
      onRefreshCompanyProfile(holding.ticker).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding.ticker, finnhubApiKey]);

  const dayPositive = holding.dayChangePercent >= 0;
  const companyName = holding.profile?.name || holding.ticker;
  const companyWebsite = bundle?.metrics.data?.weburl || holding.profile?.weburl;

  const formatMetricNumber = (val?: number, suffix = '') => {
    if (val === undefined || val === null || !Number.isFinite(val)) return '—';
    return `${val.toFixed(2)}${suffix}`;
  };

  const formatMarketCap = (capInMillions?: number) => {
    if (!capInMillions || !Number.isFinite(capInMillions)) return '—';
    return formatCompactFinancial(capInMillions * 1e6);
  };

  const formatEarningsHour = (hour?: string) => {
    if (hour === 'amc') return 'หลังปิดตลาด';
    if (hour === 'bmo') return 'ก่อนเปิดตลาด';
    if (hour === 'dmh') return 'ระหว่างตลาดเปิด';
    return '';
  };

  // Analyst recommendation computed rows
  const analystSummary = useMemo(() => {
    const rec = bundle?.recommendations.data;
    if (!rec) return null;
    const total = rec.strongBuy + rec.buy + rec.hold + rec.sell + rec.strongSell;
    if (total <= 0) return null;

    const rows = [
      { key: 'Strong Buy', count: rec.strongBuy, color: '#10B981' },
      { key: 'Buy', count: rec.buy, color: '#34D399' },
      { key: 'Hold', count: rec.hold, color: '#F59E0B' },
      { key: 'Sell', count: rec.sell, color: '#FB923C' },
      { key: 'Strong Sell', count: rec.strongSell, color: '#EF4444' },
    ].map((r) => ({
      ...r,
      pct: Math.round((r.count / total) * 100),
    }));

    // Weighted consensus score (5 = Strong Buy, 1 = Strong Sell)
    const weightedScore =
      (rec.strongBuy * 5 + rec.buy * 4 + rec.hold * 3 + rec.sell * 2 + rec.strongSell * 1) /
      total;

    let label = 'Hold';
    let badgeClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    if (weightedScore >= 4.2) {
      label = 'Strong Buy';
      badgeClass = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    } else if (weightedScore >= 3.5) {
      label = 'Buy';
      badgeClass = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    } else if (weightedScore < 2.0) {
      label = 'Strong Sell';
      badgeClass = 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    } else if (weightedScore < 2.6) {
      label = 'Sell';
      badgeClass = 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    }

    return {
      total,
      rows,
      label,
      badgeClass,
      period: rec.period,
    };
  }, [bundle?.recommendations.data]);

  // SEC EDGAR 10-Q / 10-K table rows
  const secTableData = useMemo(() => {
    const section =
      secFreq === '10-Q' ? bundle?.financialsQuarterly : bundle?.financialsAnnual;
    if (!section || section.error) {
      return { error: section?.error ?? null, periods: [], rows: [] };
    }

    const filings = (section.data ?? []).slice(0, 4);
    if (filings.length === 0) {
      return { error: null, periods: [], rows: [] };
    }

    const periods = filings.map((f) =>
      f.endDate ? f.endDate.slice(0, 10) : `${f.year}${f.quarter ? ` Q${f.quarter}` : ''}`
    );

    const getItemsForFiling = (filing: (typeof filings)[number]): FinancialLineItem[] => {
      if (secTab === 'ic') return filing.report?.ic ?? [];
      if (secTab === 'bs') return filing.report?.bs ?? [];
      if (secTab === 'cf') return filing.report?.cf ?? [];
      return [
        ...(filing.report?.ic ?? []),
        ...(filing.report?.bs ?? []),
        ...(filing.report?.cf ?? []),
      ];
    };

    const rowMap = new Map<
      string,
      { key: string; label: string; unit: string; values: (number | null)[] }
    >();

    filings.forEach((filing, colIdx) => {
      const items = getItemsForFiling(filing);
      for (const item of items) {
        const key = item.concept || item.label;
        if (!key) continue;
        if (!rowMap.has(key)) {
          rowMap.set(key, {
            key,
            label: item.label || item.concept,
            unit: item.unit || 'usd',
            values: Array(filings.length).fill(null),
          });
        }
        const entry = rowMap.get(key)!;
        if (entry.values[colIdx] === null) {
          entry.values[colIdx] = item.value;
        }
      }
    });

    return {
      error: null,
      periods,
      rows: Array.from(rowMap.values()),
    };
  }, [bundle?.financialsQuarterly, bundle?.financialsAnnual, secFreq, secTab]);

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 pb-12">
      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 pt-4 space-y-5">
        {/* Top Stock Detail Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
          <div className="flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#131926] border border-slate-800 hover:border-slate-700 text-xs sm:text-sm font-medium text-slate-200 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ย้อนกลับ</span>
            </button>

            <TickerLogo
              ticker={holding.ticker}
              logoUrl={holding.profile?.logo}
              domain={holding.profile?.domain}
              website={holding.profile?.weburl || companyWebsite}
              accentColor={holding.color}
              size="md"
            />

            <div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="text-base sm:text-lg font-bold text-white">
                  {holding.ticker} — {companyName}
                </h1>
                <div className="flex items-baseline gap-2 font-num">
                  <span className="text-base sm:text-lg font-bold text-white">
                    {holding.hasQuote ? formatCurrency(holding.marketPrice) : '—'}
                  </span>
                  {holding.hasQuote && (
                    <span
                      className={`text-xs sm:text-sm font-semibold ${
                        dayPositive ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPercent(holding.dayChangePercent, true)}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-400">
                {holding.profile?.sector || 'US Equity'} · กราฟ Real-Time จาก TradingView
              </p>
            </div>
          </div>
        </header>

        {/* 1. TradingView Advanced Chart Widget */}
        <TradingViewChart ticker={holding.ticker} />

        {/* 2. Company Info & Quarterly Financials (Finnhub) */}
        <section aria-label="ข้อมูลบริษัทและงบไตรมาส" className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-sky-400" />
              <h2 className="text-base sm:text-lg font-semibold text-white">
                ข้อมูลบริษัท &amp; งบไตรมาส (Finnhub)
              </h2>
            </div>
            <span className="text-xs font-medium text-emerald-400">
              ข้อมูลล่าสุดจาก Finnhub ({holding.ticker})
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            {/* Card 2a: Company Info & Key Ratios */}
            <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3.5">
                <h3 className="text-sm font-semibold text-white">
                  ข้อมูลบริษัท &amp; อัตราส่วนสำคัญ
                </h3>
                {companyWebsite && (
                  <a
                    href={companyWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                  >
                    <span>เว็บไซต์บริษัท</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {/* ข้อมูลบริษัท (Thai summary + metadata) */}
              <div className="mb-3.5 p-3 rounded-xl bg-[#0B0F19] border border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-sky-400">ข้อมูลบริษัท</span>
                  {(holding.profile?.industry || holding.profile?.country) && (
                    <span className="text-[11px] text-slate-400 truncate max-w-[200px]">
                      {[holding.profile?.industry, holding.profile?.country]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                </div>
                {holding.profile?.descriptionTh ? (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {holding.profile.descriptionTh}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">กำลังโหลดข้อมูลบริษัท...</p>
                )}
              </div>

              {isLoading ? (
                <div className="grid grid-cols-2 gap-2.5 flex-1">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-14 rounded-xl bg-[#0B0F19] border border-slate-800/70 animate-pulse"
                    />
                  ))}
                </div>
              ) : bundle?.metrics.error ? (
                <div className="flex-1 flex items-center justify-center p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 text-center">
                  <div className="space-y-1.5">
                    <AlertCircle className="w-5 h-5 mx-auto text-rose-400" />
                    <p>{bundle.metrics.error}</p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      label: 'Market Cap',
                      value: formatMarketCap(bundle?.metrics.data?.marketCapitalization),
                    },
                    {
                      label: 'P/E (TTM)',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.peBasicExclExtraTTM ??
                          bundle?.metrics.data?.peTTM ??
                          bundle?.metrics.data?.peNormalizedAnnual
                      ),
                    },
                    {
                      label: 'P/S (TTM)',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.psTTM ?? bundle?.metrics.data?.psAnnual
                      ),
                    },
                    {
                      label: 'P/B',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.pbQuarterly ?? bundle?.metrics.data?.pbAnnual
                      ),
                    },
                    {
                      label: 'Gross Margin',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.grossMarginTTM ??
                          bundle?.metrics.data?.grossMarginAnnual,
                        '%'
                      ),
                    },
                    {
                      label: 'Operating Margin',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.operatingMarginTTM ??
                          bundle?.metrics.data?.operatingMarginAnnual,
                        '%'
                      ),
                    },
                    {
                      label: 'Net Margin',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.netProfitMarginTTM ??
                          bundle?.metrics.data?.netProfitMarginAnnual,
                        '%'
                      ),
                    },
                    {
                      label: 'ROE (TTM)',
                      value: formatMetricNumber(
                        bundle?.metrics.data?.roeTTM ?? bundle?.metrics.data?.roeRfy,
                        '%'
                      ),
                    },
                    {
                      label: '52W High / Low',
                      value:
                        bundle?.metrics.data?.['52WeekHigh'] &&
                        bundle?.metrics.data?.['52WeekLow']
                          ? `$${bundle.metrics.data['52WeekHigh'].toFixed(2)} / $${bundle.metrics.data['52WeekLow'].toFixed(2)}`
                          : '—',
                    },
                    {
                      label: 'Beta / IPO',
                      value: `${formatMetricNumber(bundle?.metrics.data?.beta)} · ${
                        bundle?.metrics.data?.ipo
                          ? bundle.metrics.data.ipo.slice(0, 4)
                          : holding.profile?.ipo
                            ? holding.profile.ipo.slice(0, 4)
                            : '—'
                      }`,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="px-3 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800/80"
                    >
                      <div className="text-[11px] text-slate-400">{item.label}</div>
                      <div className="mt-0.5 font-num text-xs sm:text-[13px] font-semibold text-white truncate">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Card 2b: Earnings Calendar & Quarterly EPS */}
            <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col">
              <h3 className="text-sm font-semibold text-white pb-3.5">
                ปฏิทินงบ &amp; ผลกำไรรายไตรมาส (EPS)
              </h3>

              {isLoading ? (
                <div className="space-y-3 flex-1">
                  <div className="h-16 rounded-xl bg-[#0B0F19] border border-slate-800/70 animate-pulse" />
                  <div className="h-44 rounded-xl bg-[#0B0F19] border border-slate-800/70 animate-pulse" />
                </div>
              ) : (
                <div className="space-y-3.5 flex-1 flex flex-col">
                  {/* Next Earnings Box */}
                  {bundle?.nextEarnings.error ? (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                      {bundle.nextEarnings.error}
                    </div>
                  ) : bundle?.nextEarnings.data ? (
                    <div className="p-3.5 rounded-xl bg-[#0B0F19] border border-slate-800/80 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400">วันประกาศงบถัดไป</span>
                        <span className="font-num font-semibold text-amber-400">
                          {bundle.nextEarnings.data.date}
                          {formatEarningsHour(bundle.nextEarnings.data.hour) &&
                            ` (${formatEarningsHour(bundle.nextEarnings.data.hour)})`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-num text-slate-400">
                        <span>
                          Q{bundle.nextEarnings.data.quarter} {bundle.nextEarnings.data.year} ·
                          คาดการณ์ EPS:{' '}
                          <span className="text-slate-200">
                            {bundle.nextEarnings.data.epsEstimate !== null
                              ? `$${bundle.nextEarnings.data.epsEstimate.toFixed(2)}`
                              : '—'}
                          </span>
                        </span>
                        <span>
                          รายได้คาด:{' '}
                          <span className="text-slate-200">
                            {formatCompactFinancial(bundle.nextEarnings.data.revenueEstimate)}
                          </span>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-[#0B0F19] border border-slate-800/80 text-xs text-slate-400">
                      ยังไม่มีกำหนดการประกาศงบถัดไปในปฏิทิน
                    </div>
                  )}

                  {/* 4 Quarters EPS History Table */}
                  {bundle?.earningsHistory.error ? (
                    <div className="flex-1 flex items-center justify-center p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 text-center">
                      {bundle.earningsHistory.error}
                    </div>
                  ) : !bundle?.earningsHistory.data?.length ? (
                    <div className="flex-1 flex items-center justify-center p-4 rounded-xl bg-[#0B0F19] border border-slate-800/80 text-xs text-slate-400">
                      ไม่พบข้อมูลผลกำไรรายไตรมาส
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800/80 text-[11px] text-slate-400">
                            <th className="py-2 pr-2 font-medium">งวด</th>
                            <th className="py-2 px-2 text-right font-medium">EPS จริง</th>
                            <th className="py-2 px-2 text-right font-medium">คาดการณ์</th>
                            <th className="py-2 pl-2 text-right font-medium">Surprise</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-num text-xs">
                          {bundle.earningsHistory.data.map((q) => {
                            const surprise = q.surprisePercent ?? 0;
                            const isBeat = surprise >= 0;
                            return (
                              <tr key={`${q.period}-${q.quarter}`}>
                                <td className="py-2.5 pr-2 text-slate-200 whitespace-nowrap">
                                  {q.quarter && q.year ? `Q${q.quarter} ${q.year}` : q.period}
                                </td>
                                <td className="py-2.5 px-2 text-right font-semibold text-white">
                                  {q.actual !== null ? `$${q.actual.toFixed(2)}` : '—'}
                                </td>
                                <td className="py-2.5 px-2 text-right text-slate-300">
                                  {q.estimate !== null ? `$${q.estimate.toFixed(2)}` : '—'}
                                </td>
                                <td
                                  className={`py-2.5 pl-2 text-right font-medium ${
                                    q.surprisePercent === null
                                      ? 'text-slate-400'
                                      : isBeat
                                        ? 'text-emerald-400'
                                        : 'text-rose-400'
                                  }`}
                                >
                                  {q.surprisePercent !== null
                                    ? formatPercent(q.surprisePercent, true)
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Card 2c: Analyst Recommendations */}
            <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3.5">
                <h3 className="text-sm font-semibold text-white">
                  ความเห็นนักวิเคราะห์ (Analysts)
                </h3>
                {analystSummary && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${analystSummary.badgeClass}`}
                  >
                    {analystSummary.label} ({analystSummary.total} ราย)
                  </span>
                )}
              </div>

              {isLoading ? (
                <div className="space-y-3 flex-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-8 rounded-lg bg-slate-800/70 animate-pulse" />
                  ))}
                </div>
              ) : bundle?.recommendations.error ? (
                <div className="flex-1 flex items-center justify-center p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 text-center">
                  <div className="space-y-1.5">
                    <AlertCircle className="w-5 h-5 mx-auto text-rose-400" />
                    <p>{bundle.recommendations.error}</p>
                  </div>
                </div>
              ) : !analystSummary ? (
                <div className="flex-1 flex items-center justify-center p-4 rounded-xl bg-[#0B0F19] border border-slate-800/80 text-xs text-slate-400">
                  ไม่พบข้อมูลความเห็นนักวิเคราะห์
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-3">
                    {analystSummary.rows.map((row) => (
                      <div key={row.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300 font-medium">{row.key}</span>
                          <span className="font-num text-slate-200">
                            {row.count} ({row.pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(row.count > 0 ? 3 : 0, row.pct)}%`,
                              backgroundColor: row.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-800/60 text-[11px] font-num text-slate-500">
                    อัปเดตเดือน: {analystSummary.period}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. SEC EDGAR Financials (10-Q / 10-K) */}
        <section
          aria-label="งบการเงินทางการ SEC EDGAR"
          className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-white">
                  งบการเงินทางการ SEC EDGAR (10-Q / 10-K)
                </h2>
                <p className="mt-0.5 text-xs text-emerald-400/90">
                  ข้อมูลงบ SEC (10-Q / 10-K) จาก Finnhub ({holding.ticker})
                </p>
              </div>
            </div>

            {/* 10-Q / 10-K Switch */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0B0F19] border border-slate-800">
              <button
                type="button"
                onClick={() => setSecFreq('10-Q')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  secFreq === '10-Q'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                10-Q (รายไตรมาส)
              </button>
              <button
                type="button"
                onClick={() => setSecFreq('10-K')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  secFreq === '10-K'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                10-K (รายปี)
              </button>
            </div>
          </div>

          {/* Statement Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/70 pb-3">
            {[
              { id: 'ic' as SecStatementTab, label: 'งบกำไรขาดทุน' },
              { id: 'bs' as SecStatementTab, label: 'งบดุล' },
              { id: 'cf' as SecStatementTab, label: 'งบกระแสเงินสด' },
              { id: 'all' as SecStatementTab, label: 'ทุกรายการ XBRL' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSecTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  secTab === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Financials Table */}
          {isLoading ? (
            <div className="space-y-2.5 py-2">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-9 rounded-lg bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : secTableData.error ? (
            <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{secTableData.error}</span>
            </div>
          ) : secTableData.rows.length === 0 ? (
            <div className="py-10 text-center text-xs sm:text-sm text-slate-400">
              ไม่พบรายการงบการเงิน {secFreq} ในหมวดนี้สำหรับ {holding.ticker}
            </div>
          ) : (
            <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5 max-h-[520px] overflow-y-auto">
              <table className="w-full min-w-[700px] text-left border-collapse">
                <thead className="sticky top-0 bg-[#131926] z-10">
                  <tr className="border-b border-slate-800 text-[12px] text-slate-400 font-medium">
                    <th className="py-3 pr-4 font-medium">รายการ ({secFreq})</th>
                    {secTableData.periods.map((period) => (
                      <th
                        key={period}
                        className="py-3 px-3 text-right font-num font-medium whitespace-nowrap"
                      >
                        {period}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {secTableData.rows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-800/25 transition-colors">
                      <td className="py-3 pr-4 text-xs sm:text-[13px] text-slate-200 max-w-[340px]">
                        <div className="font-medium truncate" title={row.label}>
                          {row.label}
                        </div>
                        {secTab === 'all' && row.key !== row.label && (
                          <div className="text-[10px] font-num text-slate-500 truncate">
                            {row.key}
                          </div>
                        )}
                      </td>
                      {row.values.map((val, idx) => (
                        <td
                          key={idx}
                          className={`py-3 px-3 text-right font-num text-xs sm:text-[13px] whitespace-nowrap ${
                            val !== null && val < 0 ? 'text-rose-400' : 'text-slate-200'
                          }`}
                        >
                          {formatCompactFinancial(val, row.unit)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
