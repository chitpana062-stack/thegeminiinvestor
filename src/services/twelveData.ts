import { isValidConfiguredKey, TWELVE_DATA_API_KEY } from '../config';
import { StockQuote, Transaction } from '../types/portfolio';
import { sortTransactionsChronologically } from './portfolio';

const LEGACY_DAILY_HISTORY_CACHE_KEY = 'thegeminiinvestor_daily_history_v1';
const DAILY_HISTORY_CACHE_KEY = 'thegeminiinvestor_daily_history_v2';

export const HISTORICAL_START_DATE = '2025-01-03';

export type BenchmarkTimeframe = '7D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'All';

export const BENCHMARK_TIMEFRAMES: BenchmarkTimeframe[] = [
  '7D',
  '1M',
  '3M',
  '6M',
  'YTD',
  '1Y',
  'All',
];

export interface SymbolHistoryCache {
  closes: Record<string, number>; // YYYY-MM-DD -> close price
  lastUpdatedAt: number;
  latestDate: string;
  earliestDate: string;
  requestedStartDate?: string;
}

export type DailyHistoryStore = Record<string, SymbolHistoryCache>;

export function loadDailyHistoryStore(): DailyHistoryStore {
  try {
    if (localStorage.getItem(LEGACY_DAILY_HISTORY_CACHE_KEY)) {
      localStorage.removeItem(LEGACY_DAILY_HISTORY_CACHE_KEY);
    }
    const raw = localStorage.getItem(DAILY_HISTORY_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDailyHistoryStore(store: DailyHistoryStore): void {
  try {
    localStorage.setItem(DAILY_HISTORY_CACHE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota limits
  }
}

function getUsEasternParts(date = new Date()): {
  dateStr: string;
  weekday: number; // 0 Sun .. 6 Sat
  hour: number;
  minute: number;
} {
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    const wdStr = get('weekday');
    const wdMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const hourRaw = parseInt(get('hour'), 10);
    const minuteRaw = parseInt(get('minute'), 10);
    return {
      dateStr: `${year}-${month}-${day}`,
      weekday: wdMap[wdStr] ?? date.getUTCDay(),
      hour: Number.isFinite(hourRaw) ? hourRaw % 24 : 16,
      minute: Number.isFinite(minuteRaw) ? minuteRaw : 0,
    };
  } catch {
    return {
      dateStr: date.toISOString().slice(0, 10),
      weekday: date.getUTCDay(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
    };
  }
}

export function getUsEasternToday(): string {
  return getUsEasternParts().dateStr;
}

export function getUsEasternDateFromMs(ms: number): string {
  return getUsEasternParts(new Date(ms)).dateStr;
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function isUsRegularMarketOpen(ms = Date.now()): boolean {
  const ny = getUsEasternParts(new Date(ms));
  if (ny.weekday < 1 || ny.weekday > 5) return false;
  const mins = ny.hour * 60 + ny.minute;
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

function getExpectedLatestTradingDate(): string {
  const ny = getUsEasternParts();
  let dateStr = ny.dateStr;
  let weekday = ny.weekday;

  // On weekdays before 16:15 ET, latest daily close is the previous trading day
  if (weekday >= 1 && weekday <= 5 && (ny.hour < 16 || (ny.hour === 16 && ny.minute < 15))) {
    dateStr = addDays(dateStr, -1);
    weekday = (weekday + 6) % 7;
  }

  if (weekday === 0) {
    dateStr = addDays(dateStr, -2);
  } else if (weekday === 6) {
    dateStr = addDays(dateStr, -1);
  }

  return dateStr;
}

function getEffectiveMarketDateNow(): string {
  const ny = getUsEasternParts();
  // During/after today's regular US market open (>= 09:30 ET on Mon-Fri), today is the active trading date
  if (ny.weekday >= 1 && ny.weekday <= 5 && (ny.hour > 9 || (ny.hour === 9 && ny.minute >= 30))) {
    return ny.dateStr;
  }
  return getExpectedLatestTradingDate();
}

// Unified global rate limiter + serialized queue for Twelve Data Free Tier (8 credits/min)
const callTimestamps: number[] = [];
const MAX_CALLS_PER_MINUTE = 6;
const WINDOW_MS = 63000;
let queueTail: Promise<unknown> = Promise.resolve();
let activeHistorySyncCount = 0;

export function isDailyHistorySyncing(): boolean {
  return activeHistorySyncCount > 0;
}

async function waitForRateLimitSlot(
  onStatus?: (msg: string) => void,
  label?: string
): Promise<void> {
  while (true) {
    const now = Date.now();
    while (callTimestamps.length > 0 && now - callTimestamps[0] >= WINDOW_MS) {
      callTimestamps.shift();
    }
    if (callTimestamps.length < MAX_CALLS_PER_MINUTE) {
      callTimestamps.push(now);
      return;
    }
    const waitMs = WINDOW_MS - (now - callTimestamps[0]) + 300;
    const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
    if (onStatus) {
      onStatus(
        `จำกัด 8 calls/นาที (Twelve Data) — รอ ${waitSec} วินาทีก่อนดึง ${label || 'ข้อมูลถัดไป'}...`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 1000)));
  }
}

async function waitSecondsWithStatus(
  seconds: number,
  label: string,
  onStatus?: (msg: string) => void
): Promise<void> {
  for (let remaining = seconds; remaining > 0; remaining--) {
    if (onStatus) {
      onStatus(`Twelve Data ติด Rate Limit — รอ ${remaining} วินาทีแล้วลอง ${label} ใหม่...`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

export async function fetchTwelveDataJson<T extends { status?: string; code?: number; message?: string }>(
  url: string,
  label: string,
  onStatus?: (msg: string) => void,
  maxRetries = 2
): Promise<T> {
  const runTask = async (): Promise<T> => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await waitForRateLimitSlot(onStatus, label);

      const res = await fetch(url);
      if (res.status === 429) {
        if (attempt < maxRetries) {
          await waitSecondsWithStatus(63, label, onStatus);
          continue;
        }
        throw new Error(`Twelve Data ติด Rate Limit (429) สำหรับ ${label} กรุณารอ 1 นาทีแล้วลองใหม่`);
      }

      if (!res.ok) {
        throw new Error(`Twelve Data API ผิดพลาด (${res.status}) สำหรับ ${label}`);
      }

      const data = (await res.json()) as T;
      if (data?.status === 'error') {
        if (data.code === 429) {
          if (attempt < maxRetries) {
            await waitSecondsWithStatus(63, label, onStatus);
            continue;
          }
          throw new Error(`Twelve Data ติด Rate Limit (8 calls/นาที) สำหรับ ${label}`);
        }
        throw new Error(data.message || `ไม่สามารถดึงข้อมูลจาก Twelve Data สำหรับ ${label}`);
      }

      return data;
    }

    throw new Error(`ไม่สามารถดึงข้อมูลจาก Twelve Data สำหรับ ${label}`);
  };

  const next = queueTail.then(runTask, runTask);
  queueTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

interface TwelveDataTimeSeriesResponse {
  status?: string;
  code?: number;
  message?: string;
  values?: Array<{ datetime: string; close: string }>;
}

async function fetchTwelveDataSeries(
  symbol: string,
  apiKey: string,
  startDate: string,
  endDate: string,
  onStatus?: (msg: string) => void
): Promise<Record<string, number>> {
  // Twelve Data end_date can exclude the boundary date, so query +1 day to always include latest bar
  const inclusiveEndDate = addDays(endDate, 1);
  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&start_date=${startDate}&end_date=${inclusiveEndDate}&order=ASC&outputsize=5000&apikey=${encodeURIComponent(apiKey)}`;

  const data = await fetchTwelveDataJson<TwelveDataTimeSeriesResponse>(
    url,
    symbol,
    onStatus,
    2
  );

  const closes: Record<string, number> = {};
  if (Array.isArray(data.values)) {
    for (const bar of data.values) {
      const price = parseFloat(bar.close);
      if (bar.datetime && Number.isFinite(price) && price > 0) {
        closes[bar.datetime.slice(0, 10)] = price;
      }
    }
  }
  return closes;
}

export async function syncDailyHistoryQueue(
  symbols: string[],
  earliestNeededDate: string,
  twelveDataKey: string,
  forceRefresh: boolean,
  onProgress: (info: {
    store: DailyHistoryStore;
    statusText: string | null;
    error: string | null;
  }) => void
): Promise<DailyHistoryStore> {
  const store = loadDailyHistoryStore();
  const effectiveKey =
    twelveDataKey || (isValidConfiguredKey(TWELVE_DATA_API_KEY) ? TWELVE_DATA_API_KEY.trim() : '');
  if (!effectiveKey) {
    return store;
  }

  const today = getUsEasternToday();
  const expectedLatest = getExpectedLatestTradingDate();
  const uniqueSymbols = Array.from(new Set(symbols.map((s) => s.toUpperCase().trim()))).filter(
    Boolean
  );

  let updatedStore: DailyHistoryStore = { ...store };
  let lastError: string | null = null;

  activeHistorySyncCount++;
  try {
    for (let i = 0; i < uniqueSymbols.length; i++) {
      const sym = uniqueSymbols[i];
      const existing = updatedStore[sym];
      const hasCoverageStart = Boolean(
        existing &&
          ((existing.requestedStartDate && existing.requestedStartDate <= earliestNeededDate) ||
            (existing.earliestDate && existing.earliestDate <= addDays(earliestNeededDate, 5)))
      );
      const hasCoverageEnd = Boolean(
        existing &&
          existing.latestDate &&
          existing.latestDate >= expectedLatest &&
          (expectedLatest < today || Date.now() - existing.lastUpdatedAt < 6 * 60 * 60 * 1000)
      );

      if (!forceRefresh && hasCoverageStart && hasCoverageEnd) {
        continue;
      }

      let fetchStart = earliestNeededDate;
      if (!forceRefresh && existing && hasCoverageStart && existing.latestDate) {
        // Re-fetch from 3 days prior to latest cached date to fix any incomplete close bars safely
        fetchStart = addDays(existing.latestDate, -3);
        if (fetchStart < earliestNeededDate) {
          fetchStart = earliestNeededDate;
        }
      }

      onProgress({
        store: updatedStore,
        statusText: `กำลังโหลดราคาย้อนหลัง ${sym} (${i + 1}/${uniqueSymbols.length})...`,
        error: lastError,
      });

      try {
        const newCloses = await fetchTwelveDataSeries(
          sym,
          effectiveKey,
          fetchStart,
          today,
          (waitMsg) =>
            onProgress({
              store: updatedStore,
              statusText: waitMsg,
              error: lastError,
            })
        );

        const mergedCloses = {
          ...(existing?.closes ?? {}),
          ...newCloses,
        };
        const allDates = Object.keys(mergedCloses).sort();

        if (allDates.length > 0) {
          const nextRequestedStart =
            existing?.requestedStartDate && existing.requestedStartDate < fetchStart
              ? existing.requestedStartDate
              : fetchStart;
          updatedStore = {
            ...updatedStore,
            [sym]: {
              closes: mergedCloses,
              lastUpdatedAt: Date.now(),
              earliestDate: allDates[0],
              latestDate: allDates[allDates.length - 1],
              requestedStartDate: nextRequestedStart,
            },
          };
          saveDailyHistoryStore(updatedStore);
          onProgress({
            store: updatedStore,
            statusText: `อัปเดต ${sym} สำเร็จ (${i + 1}/${uniqueSymbols.length})`,
            error: lastError,
          });
        }
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : `โหลด ${sym} ไม่สำเร็จ`;
        onProgress({
          store: updatedStore,
          statusText: null,
          error: lastError,
        });
      }
    }
  } finally {
    activeHistorySyncCount = Math.max(0, activeHistorySyncCount - 1);
  }

  onProgress({
    store: updatedStore,
    statusText: null,
    error: lastError,
  });

  return updatedStore;
}

export interface BenchmarkPoint {
  date: string; // YYYY-MM-DD
  label: string; // MM-DD or YY-MM-DD
  portfolioPct: number;
  nasdaqPct: number;
  sp500Pct: number;
}

export interface TimeframePerformanceRow {
  timeframe: BenchmarkTimeframe;
  startDate?: string;
  endDate?: string;
  portfolioPct: number | null;
  sp500Pct: number | null;
  nasdaqPct: number | null;
  alphaSp500: number | null;
  alphaNasdaq: number | null;
  series: BenchmarkPoint[];
}

// Total-return (dividend-adjusted) effective base on 2025-01-03 from Twelve Data adjust=all
const SPY_2025_01_03_ADJ_RATIO = 580.5562 / 591.95001;
const QQQ_2025_01_03_ADJ_RATIO = 514.2303 / 518.58002;

interface DailyPortfolioRecord {
  date: string;
  portfolioValue: number;
  totalCostBasis: number;
  spyClose: number;
  qqqClose: number;
}

export function buildDailyTwrRecords(
  transactions: Transaction[],
  historyStore: DailyHistoryStore,
  liveQuotes: Record<string, StockQuote>
): DailyPortfolioRecord[] {
  const spyCloses = historyStore['SPY']?.closes ?? {};
  const qqqCloses = historyStore['QQQ']?.closes ?? {};

  const nyToday = getUsEasternToday();
  const benchmarkQuoteDate =
    [liveQuotes['SPY']?.marketDate, liveQuotes['QQQ']?.marketDate]
      .filter((d): d is string => Boolean(d && d <= nyToday))
      .sort()
      .pop() || getEffectiveMarketDateNow();

  const dateSet = new Set<string>(
    [...Object.keys(spyCloses), ...Object.keys(qqqCloses)].filter((d) => d <= nyToday)
  );
  if (
    benchmarkQuoteDate <= nyToday &&
    (liveQuotes['SPY']?.currentPrice || liveQuotes['QQQ']?.currentPrice)
  ) {
    dateSet.add(benchmarkQuoteDate);
  }

  const tradingDates = Array.from(dateSet).sort();
  if (tradingDates.length === 0) return [];

  // Compute current active holdings and total cost basis using weighted-average cost
  const sortedTxs = sortTransactionsChronologically(transactions);
  const positions: Record<string, { shares: number; avgCost: number }> = {};
  for (const tx of sortedTxs) {
    const ticker = tx.ticker.toUpperCase().trim();
    if (!positions[ticker]) {
      positions[ticker] = { shares: 0, avgCost: 0 };
    }
    const pos = positions[ticker];
    const shares = Math.max(0, Number(tx.shares) || 0);
    const price = Math.max(0, Number(tx.price) || 0);
    const fee = Math.max(0, Number(tx.fee) || 0);

    if (tx.type === 'BUY') {
      const nextShares = pos.shares + shares;
      pos.avgCost =
        nextShares > 1e-10 ? (pos.shares * pos.avgCost + shares * price + fee) / nextShares : 0;
      pos.shares = nextShares;
    } else {
      const rem = pos.shares - shares;
      pos.shares = rem < 1e-8 ? 0 : rem;
      if (pos.shares === 0) pos.avgCost = 0;
    }
  }

  const activeHoldings: Array<{ ticker: string; shares: number; avgCost: number }> = [];
  let totalCostBasis = 0;
  for (const [ticker, pos] of Object.entries(positions)) {
    if (pos.shares <= 1e-8) continue;
    activeHoldings.push({ ticker, shares: pos.shares, avgCost: pos.avgCost });
    totalCostBasis += pos.shares * pos.avgCost;
  }

  const lastKnownClose: Record<string, number> = {};
  for (const h of activeHoldings) {
    const entry = historyStore[h.ticker];
    if (entry?.earliestDate && entry.closes[entry.earliestDate]) {
      lastKnownClose[h.ticker] = entry.closes[entry.earliestDate];
    } else {
      lastKnownClose[h.ticker] = h.avgCost;
    }
  }

  const records: DailyPortfolioRecord[] = [];
  let lastSpy = 0;
  let lastQqq = 0;

  for (const date of tradingDates) {
    const isLiveBar = date === benchmarkQuoteDate;

    if (spyCloses[date]) lastSpy = spyCloses[date];
    if (qqqCloses[date]) lastQqq = qqqCloses[date];
    if (isLiveBar && liveQuotes['SPY']?.currentPrice) lastSpy = liveQuotes['SPY'].currentPrice;
    if (isLiveBar && liveQuotes['QQQ']?.currentPrice) lastQqq = liveQuotes['QQQ'].currentPrice;

    for (const [sym, entry] of Object.entries(historyStore)) {
      if (entry.closes[date]) {
        lastKnownClose[sym] = entry.closes[date];
      }
      if (isLiveBar && liveQuotes[sym]?.currentPrice && Object.keys(entry.closes).length > 0) {
        lastKnownClose[sym] = liveQuotes[sym].currentPrice;
      }
    }

    let portfolioValue = 0;
    for (const h of activeHoldings) {
      const entry = historyStore[h.ticker];
      const tickerHasHistory = Boolean(entry && Object.keys(entry.closes).length > 0);
      const price =
        (isLiveBar && tickerHasHistory && liveQuotes[h.ticker]?.currentPrice) ||
        entry?.closes[date] ||
        lastKnownClose[h.ticker] ||
        h.avgCost;
      portfolioValue += h.shares * price;
    }

    if (lastSpy > 0 && lastQqq > 0) {
      records.push({
        date,
        portfolioValue,
        totalCostBasis,
        spyClose: lastSpy,
        qqqClose: lastQqq,
      });
    }
  }

  return records;
}

function getBaseIndexForTimeframe(
  records: DailyPortfolioRecord[],
  timeframe: BenchmarkTimeframe,
  earliestPortfolioDate: string | null
): number {
  const lastIdx = records.length - 1;
  if (lastIdx <= 0) return 0;

  if (timeframe === '7D') return Math.max(0, lastIdx - 5);
  if (timeframe === '1M') return Math.max(0, lastIdx - 21);
  if (timeframe === '3M') return Math.max(0, lastIdx - 63);
  if (timeframe === '6M') return Math.max(0, lastIdx - 126);
  if (timeframe === 'YTD') {
    const latestYearPrefix = `${records[lastIdx].date.slice(0, 4)}-`;
    const firstOfYearIdx = records.findIndex((r) => r.date.startsWith(latestYearPrefix));
    return firstOfYearIdx >= 0 ? firstOfYearIdx : 0;
  }
  if (timeframe === '1Y') return Math.max(0, lastIdx - 259);

  if (earliestPortfolioDate && earliestPortfolioDate < HISTORICAL_START_DATE) {
    const idx = records.findIndex((r) => r.date >= earliestPortfolioDate);
    return idx >= 0 ? idx : 0;
  }
  const allStartIdx = records.findIndex((r) => r.date >= HISTORICAL_START_DATE);
  return allStartIdx >= 0 ? allStartIdx : 0;
}

export function computeTimeframePerformance(
  records: DailyPortfolioRecord[],
  timeframe: BenchmarkTimeframe,
  earliestPortfolioDate: string | null
): TimeframePerformanceRow {
  if (records.length < 2) {
    return {
      timeframe,
      portfolioPct: null,
      sp500Pct: null,
      nasdaqPct: null,
      alphaSp500: null,
      alphaNasdaq: null,
      series: [],
    };
  }

  const baseIdx = getBaseIndexForTimeframe(records, timeframe, earliestPortfolioDate);
  const slice = records.slice(baseIdx);
  if (slice.length < 2) {
    return {
      timeframe,
      portfolioPct: null,
      sp500Pct: null,
      nasdaqPct: null,
      alphaSp500: null,
      alphaNasdaq: null,
      series: [],
    };
  }

  const hasPortfolioActivity = slice.some((rec) => rec.portfolioValue > 0 && rec.totalCostBasis > 0);
  const isAllTimeframe = timeframe === 'All';
  const basePort = isAllTimeframe
    ? slice[0].totalCostBasis > 0
      ? slice[0].totalCostBasis
      : slice[0].portfolioValue
    : slice[0].portfolioValue;

  const baseSpy =
    isAllTimeframe && slice[0].date === HISTORICAL_START_DATE
      ? slice[0].spyClose * SPY_2025_01_03_ADJ_RATIO
      : slice[0].spyClose;
  const baseQqq =
    isAllTimeframe && slice[0].date === HISTORICAL_START_DATE
      ? slice[0].qqqClose * QQQ_2025_01_03_ADJ_RATIO
      : slice[0].qqqClose;

  const spansMultipleYears =
    slice[0].date.slice(0, 4) !== slice[slice.length - 1].date.slice(0, 4);

  const series: BenchmarkPoint[] = slice.map((rec, idx) => {
    const portfolioPct =
      !hasPortfolioActivity || idx === 0 || basePort <= 0
        ? 0
        : ((rec.portfolioValue - basePort) / basePort) * 100;
    const sp500Pct =
      idx === 0 || baseSpy <= 0 ? 0 : ((rec.spyClose - baseSpy) / baseSpy) * 100;
    const nasdaqPct =
      idx === 0 || baseQqq <= 0 ? 0 : ((rec.qqqClose - baseQqq) / baseQqq) * 100;
    return {
      date: rec.date,
      label: spansMultipleYears ? rec.date.slice(2, 10) : rec.date.slice(5, 10),
      portfolioPct: Number(portfolioPct.toFixed(2)),
      sp500Pct: Number(sp500Pct.toFixed(2)),
      nasdaqPct: Number(nasdaqPct.toFixed(2)),
    };
  });

  const lastPoint = series[series.length - 1];
  const portfolioPct = hasPortfolioActivity ? lastPoint.portfolioPct : null;
  const alphaSp500 =
    portfolioPct !== null ? Number((portfolioPct - lastPoint.sp500Pct).toFixed(2)) : null;
  const alphaNasdaq =
    portfolioPct !== null ? Number((portfolioPct - lastPoint.nasdaqPct).toFixed(2)) : null;

  return {
    timeframe,
    startDate: slice[0].date,
    endDate: slice[slice.length - 1].date,
    portfolioPct,
    sp500Pct: lastPoint.sp500Pct,
    nasdaqPct: lastPoint.nasdaqPct,
    alphaSp500,
    alphaNasdaq,
    series,
  };
}
