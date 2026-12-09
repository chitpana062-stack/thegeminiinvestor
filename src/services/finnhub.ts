import {
  FINNHUB_API_KEY,
  isValidConfiguredKey,
  TWELVE_DATA_API_KEY,
} from '../config';
import {
  GeminiCompanyInfo,
  SearchResultItem,
  StockProfile,
  StockQuote,
} from '../types/portfolio';
import {
  AnalystRecommendationItem,
  EarningsCalendarEvent,
  EarningsHistoryItem,
  FinancialReportEntry,
  StockDetailBundle,
  StockMetricsData,
} from '../types/stockDetail';
import {
  fetchTwelveDataJson,
  getUsEasternDateFromMs,
  getUsEasternToday,
  isDailyHistorySyncing,
  loadDailyHistoryStore,
} from './twelveData';

const PROFILES_CACHE_STORAGE = 'thegeminiinvestor_profiles_v1';

const PROFILE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const STOCK_DETAIL_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export class FinnhubApiError extends Error {
  status?: number;
  isRateLimit: boolean;
  isAuthError: boolean;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'FinnhubApiError';
    this.status = status;
    this.isRateLimit = status === 429;
    this.isAuthError = status === 401 || status === 403;
  }
}

export function getFinnhubApiKey(): string {
  return isValidConfiguredKey(FINNHUB_API_KEY) ? FINNHUB_API_KEY.trim() : '';
}

export function getTwelveDataApiKey(): string {
  return isValidConfiguredKey(TWELVE_DATA_API_KEY) ? TWELVE_DATA_API_KEY.trim() : '';
}

export function loadProfilesCache(): Record<string, StockProfile> {
  try {
    const raw = localStorage.getItem(PROFILES_CACHE_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveProfilesCache(profiles: Record<string, StockProfile>): void {
  try {
    localStorage.setItem(PROFILES_CACHE_STORAGE, JSON.stringify(profiles));
  } catch {
    // ignore storage quota errors
  }
}

async function finnhubFetch<T>(path: string, apiKey: string): Promise<T> {
  if (!apiKey) {
    throw new FinnhubApiError('ยังไม่ได้ตั้งค่า Finnhub API Key', 401);
  }
  const separator = path.includes('?') ? '&' : '?';
  const url = `https://finnhub.io/api/v1${path}${separator}token=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 429) {
      throw new FinnhubApiError('Finnhub API ติด Rate Limit กรุณารอสักครู่แล้วลองใหม่', 429);
    }
    if (res.status === 401 || res.status === 403) {
      throw new FinnhubApiError('Finnhub API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง', res.status);
    }
    throw new FinnhubApiError(`Finnhub API ผิดพลาด (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

interface FinnhubQuoteRaw {
  c: number;
  d: number | null;
  dp: number | null;
  h: number;
  l: number;
  o: number;
  pc: number;
  t: number;
}

export async function fetchQuote(symbol: string, apiKey: string): Promise<StockQuote> {
  const upper = symbol.toUpperCase().trim();
  const data = await finnhubFetch<FinnhubQuoteRaw>(
    `/quote?symbol=${encodeURIComponent(upper)}`,
    apiKey
  );

  if (!data || typeof data.c !== 'number' || data.c === 0) {
    throw new FinnhubApiError(`ไม่พบข้อมูลราคาสำหรับ ${upper}`);
  }

  const previousClose = data.pc || data.c;
  const change = data.d ?? data.c - previousClose;
  const changePercent =
    data.dp ?? (previousClose > 0 ? ((data.c - previousClose) / previousClose) * 100 : 0);

  return {
    symbol: upper,
    currentPrice: data.c,
    previousClose,
    change,
    changePercent,
    high: data.h,
    low: data.l,
    open: data.o,
    timestamp: Date.now(),
    marketDate: data.t && data.t > 0 ? getUsEasternDateFromMs(data.t * 1000) : undefined,
    isExtended: false,
  };
}

const EXTENDED_QUOTE_TTL_MS = 3 * 60 * 1000; // 3 minutes cache to protect 8/min Twelve Data quota
const extendedQuoteCache = new Map<
  string,
  { price: number; changePercent: number; fetchedAt: number }
>();

export async function fetchTwelveDataExtendedQuote(
  symbol: string,
  twelveDataKey: string,
  allowNetworkFetch = true
): Promise<{ price: number; changePercent: number } | null> {
  if (!twelveDataKey) return null;
  const upper = symbol.toUpperCase().trim();
  const cached = extendedQuoteCache.get(upper);
  if (cached && Date.now() - cached.fetchedAt < EXTENDED_QUOTE_TTL_MS) {
    return { price: cached.price, changePercent: cached.changePercent };
  }
  if (!allowNetworkFetch || isDailyHistorySyncing()) {
    return cached ? { price: cached.price, changePercent: cached.changePercent } : null;
  }

  try {
    const data = await fetchTwelveDataJson<{
      status?: string;
      code?: number;
      message?: string;
      extended_price?: string;
      close?: string;
      previous_close?: string;
      percent_change?: string;
    }>(
      `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(upper)}&prepost=true&apikey=${encodeURIComponent(twelveDataKey)}`,
      upper,
      undefined,
      0
    );
    const extendedPrice = parseFloat(data.extended_price || data.close || '');
    const prevClose = parseFloat(data.previous_close || '');
    if (!Number.isFinite(extendedPrice) || extendedPrice <= 0) return null;
    const changePercent =
      Number.isFinite(prevClose) && prevClose > 0
        ? ((extendedPrice - prevClose) / prevClose) * 100
        : parseFloat(data.percent_change || '') || 0;
    const result = { price: extendedPrice, changePercent };
    extendedQuoteCache.set(upper, { ...result, fetchedAt: Date.now() });
    return result;
  } catch {
    return cached ? { price: cached.price, changePercent: cached.changePercent } : null;
  }
}

interface FinnhubProfile2Raw {
  name?: string;
  ticker?: string;
  logo?: string;
  finnhubIndustry?: string;
  weburl?: string;
  ipo?: string;
  country?: string;
  marketCapitalization?: number;
}

export function extractDomainFromUrl(url?: string): string {
  if (!url) return '';
  try {
    const withProto = url.startsWith('http') ? url : `https://${url}`;
    return new URL(withProto).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export async function fetchStockProfile(
  symbol: string,
  apiKey: string,
  cache: Record<string, StockProfile>,
  forceRefresh = false
): Promise<StockProfile | null> {
  const upper = symbol.toUpperCase().trim();
  const cached = cache[upper];
  if (!forceRefresh && cached && Date.now() - cached.updatedAt < PROFILE_TTL_MS) {
    return cached;
  }
  if (!apiKey) return cached ?? null;

  try {
    const data = await finnhubFetch<FinnhubProfile2Raw>(
      `/stock/profile2?symbol=${encodeURIComponent(upper)}`,
      apiKey
    );
    if (!data || (!data.name && !data.ticker)) {
      return cached ?? null;
    }
    const domain = extractDomainFromUrl(data.weburl) || cached?.domain || '';
    const profile: StockProfile = {
      ticker: upper,
      name: data.name || cached?.name || upper,
      logo: data.logo || cached?.logo || '',
      sector: data.finnhubIndustry || cached?.sector || '',
      industry: data.finnhubIndustry || cached?.industry || '',
      weburl: data.weburl || cached?.weburl,
      domain,
      ipo: data.ipo || cached?.ipo,
      country: data.country || cached?.country,
      descriptionTh: cached?.descriptionTh,
      updatedAt: Date.now(),
      geminiFetchedAt: cached?.geminiFetchedAt,
    };
    return profile;
  } catch (err) {
    if (err instanceof FinnhubApiError && (err.isRateLimit || err.isAuthError)) {
      throw err;
    }
    return cached ?? null;
  }
}

interface FinnhubSearchResponse {
  count: number;
  result: SearchResultItem[];
}

export async function searchSymbols(query: string, apiKey: string): Promise<SearchResultItem[]> {
  const trimmed = query.trim();
  if (!trimmed || !apiKey) return [];
  const data = await finnhubFetch<FinnhubSearchResponse>(
    `/search?q=${encodeURIComponent(trimmed)}`,
    apiKey
  );
  const items = Array.isArray(data.result) ? data.result : [];
  // Prioritize clean US tickers (no dot suffix like .L, .TO)
  return items
    .filter((item) => item.symbol && !item.symbol.includes('.'))
    .slice(0, 10);
}

const PREV_YEAR_CLOSE_CACHE = 'thegeminiinvestor_prev_year_close_v2';

function loadPrevYearCloseCache(): Record<string, number> {
  try {
    localStorage.removeItem('thegeminiinvestor_prev_year_close_v1');
    const raw = localStorage.getItem(PREV_YEAR_CLOSE_CACHE);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePrevYearCloseCache(cache: Record<string, number>): void {
  try {
    localStorage.setItem(PREV_YEAR_CLOSE_CACHE, JSON.stringify(cache));
  } catch {
    // ignore quota errors
  }
}

export function computeYtdFromCache(symbol: string, currentPrice?: number): number | null {
  if (!currentPrice || currentPrice <= 0) return null;
  const upper = symbol.toUpperCase().trim();
  const prevYear = parseInt(getUsEasternToday().slice(0, 4), 10) - 1;
  const cache = loadPrevYearCloseCache();
  let prevClose = cache[`${upper}_${prevYear}`];

  if (!prevClose || prevClose <= 0) {
    const history = loadDailyHistoryStore();
    const closes = history[upper]?.closes;
    if (closes) {
      const prevYearDates = Object.keys(closes)
        .filter((d) => d.startsWith(`${prevYear}-`))
        .sort();
      const lastDate = prevYearDates[prevYearDates.length - 1];
      if (lastDate && closes[lastDate] > 0) {
        prevClose = closes[lastDate];
      }
    }
  }

  if (!prevClose || prevClose <= 0) return null;
  return ((currentPrice - prevClose) / prevClose) * 100;
}

export async function fetchYtdReturnPercent(
  symbol: string,
  finnhubKey: string,
  twelveDataKey: string,
  currentPrice?: number
): Promise<number | null> {
  const upper = symbol.toUpperCase().trim();
  const currentYear = parseInt(getUsEasternToday().slice(0, 4), 10);
  const prevYear = currentYear - 1;
  const cacheKey = `${upper}_${prevYear}`;

  const cache = loadPrevYearCloseCache();
  let prevYearLastClose: number | undefined = cache[cacheKey];

  // 0. Reuse cached daily history store if Dec close of prevYear is already stored (0 API calls)
  if (!prevYearLastClose || prevYearLastClose <= 0) {
    const history = loadDailyHistoryStore();
    const closes = history[upper]?.closes;
    if (closes) {
      const prevYearDates = Object.keys(closes)
        .filter((d) => d.startsWith(`${prevYear}-`))
        .sort();
      const lastDate = prevYearDates[prevYearDates.length - 1];
      if (lastDate && closes[lastDate] > 0) {
        prevYearLastClose = closes[lastDate];
        cache[cacheKey] = prevYearLastClose;
        savePrevYearCloseCache(cache);
      }
    }
  }

  // 1. Fetch previous year's last trading day close from Twelve Data (end_date Jan 1 includes Dec 31)
  if ((!prevYearLastClose || prevYearLastClose <= 0) && twelveDataKey) {
    try {
      const data = await fetchTwelveDataJson<{
        status?: string;
        code?: number;
        message?: string;
        values?: Array<{ datetime: string; close: string }>;
      }>(
        `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(upper)}&interval=1day&start_date=${prevYear}-12-20&end_date=${currentYear}-01-01&order=DESC&outputsize=5&apikey=${encodeURIComponent(twelveDataKey)}`,
        `${upper} YTD`,
        undefined,
        1
      );
      const lastBar = Array.isArray(data?.values) ? data.values[0] : null;
      const closeVal = lastBar ? parseFloat(lastBar.close) : NaN;
      if (Number.isFinite(closeVal) && closeVal > 0) {
        prevYearLastClose = closeVal;
        cache[cacheKey] = closeVal;
        savePrevYearCloseCache(cache);
      }
    } catch {
      // ignore and fall through
    }
  }

  // 2. Fallback to Finnhub candle for previous year's last trading day close
  if ((!prevYearLastClose || prevYearLastClose <= 0) && finnhubKey) {
    try {
      const from = Math.floor(new Date(`${prevYear}-12-20T00:00:00Z`).getTime() / 1000);
      const jan1Ts = Math.floor(new Date(`${currentYear}-01-01T00:00:00Z`).getTime() / 1000);
      const to = Math.floor(Date.now() / 1000);
      const url = `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(upper)}&resolution=D&from=${from}&to=${to}&token=${encodeURIComponent(finnhubKey)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data?.s === 'ok' && Array.isArray(data.c) && Array.isArray(data.t) && data.c.length > 0) {
          let lastPrevYearIdx = -1;
          for (let i = 0; i < data.t.length; i++) {
            if (data.t[i] < jan1Ts) {
              lastPrevYearIdx = i;
            }
          }
          const closeVal =
            lastPrevYearIdx >= 0 ? data.c[lastPrevYearIdx] : data.o?.[0] || data.c[0];
          if (Number.isFinite(closeVal) && closeVal > 0) {
            prevYearLastClose = closeVal;
            cache[cacheKey] = closeVal;
            savePrevYearCloseCache(cache);
          }
        }
      }
    } catch {
      // ignore if restricted on free tier
    }
  }

  // 3. Get latest price (prefer live quote, fallback to Twelve Data latest price)
  let latestPrice = currentPrice;
  if ((!latestPrice || latestPrice <= 0) && twelveDataKey) {
    try {
      const data = await fetchTwelveDataJson<{
        status?: string;
        code?: number;
        message?: string;
        price?: string;
      }>(
        `https://api.twelvedata.com/price?symbol=${encodeURIComponent(upper)}&apikey=${encodeURIComponent(twelveDataKey)}`,
        upper,
        undefined,
        0
      );
      const p = parseFloat(data?.price || '');
      if (Number.isFinite(p) && p > 0) latestPrice = p;
    } catch {
      // ignore
    }
  }

  if (prevYearLastClose && prevYearLastClose > 0 && latestPrice && latestPrice > 0) {
    return ((latestPrice - prevYearLastClose) / prevYearLastClose) * 100;
  }

  return null;
}

function getStockDetailCacheKey(symbol: string): string {
  return `thegeminiinvestor_stock_detail_v1_${symbol.toUpperCase().trim()}`;
}

export function loadStockDetailCache(symbol: string): StockDetailBundle | null {
  try {
    const raw = localStorage.getItem(getStockDetailCacheKey(symbol));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StockDetailBundle;
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
    if (Date.now() - parsed.fetchedAt > STOCK_DETAIL_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveStockDetailCache(bundle: StockDetailBundle): void {
  try {
    localStorage.setItem(getStockDetailCacheKey(bundle.ticker), JSON.stringify(bundle));
  } catch {
    // ignore quota errors
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  return fallback;
}

export async function fetchStockDetailBundle(
  symbol: string,
  apiKey: string,
  forceRefresh = false
): Promise<StockDetailBundle> {
  const upper = symbol.toUpperCase().trim();

  if (!forceRefresh) {
    const cached = loadStockDetailCache(upper);
    if (cached) return cached;
  }

  if (!apiKey) {
    const msg = 'ยังไม่ได้ตั้งค่า Finnhub API Key กรุณาตั้งค่าเพื่อดูข้อมูลบริษัทและงบการเงิน';
    return {
      ticker: upper,
      fetchedAt: Date.now(),
      metrics: { data: null, error: msg },
      nextEarnings: { data: null, error: msg },
      earningsHistory: { data: null, error: msg },
      recommendations: { data: null, error: msg },
      financialsQuarterly: { data: null, error: msg },
      financialsAnnual: { data: null, error: msg },
    };
  }

  const today = new Date();
  const fromDate = today.toISOString().slice(0, 10);
  const futureDate = new Date(today.getTime() + 180 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [
    profileRes,
    metricRes,
    calendarRes,
    earningsRes,
    recRes,
    finQRes,
    finARes,
  ] = await Promise.allSettled([
    finnhubFetch<FinnhubProfile2Raw>(`/stock/profile2?symbol=${encodeURIComponent(upper)}`, apiKey),
    finnhubFetch<{ metric?: StockMetricsData }>(
      `/stock/metric?symbol=${encodeURIComponent(upper)}&metric=all`,
      apiKey
    ),
    finnhubFetch<{ earningsCalendar?: EarningsCalendarEvent[] }>(
      `/calendar/earnings?from=${fromDate}&to=${futureDate}&symbol=${encodeURIComponent(upper)}`,
      apiKey
    ),
    finnhubFetch<EarningsHistoryItem[]>(
      `/stock/earnings?symbol=${encodeURIComponent(upper)}&limit=4`,
      apiKey
    ),
    finnhubFetch<AnalystRecommendationItem[]>(
      `/stock/recommendation?symbol=${encodeURIComponent(upper)}`,
      apiKey
    ),
    finnhubFetch<{ data?: FinancialReportEntry[] }>(
      `/stock/financials-reported?symbol=${encodeURIComponent(upper)}&freq=quarterly`,
      apiKey
    ),
    finnhubFetch<{ data?: FinancialReportEntry[] }>(
      `/stock/financials-reported?symbol=${encodeURIComponent(upper)}&freq=annual`,
      apiKey
    ),
  ]);

  // 1. Profile2 + Metrics
  let metricsSection: StockDetailBundle['metrics'];
  if (metricRes.status === 'fulfilled') {
    const prof = profileRes.status === 'fulfilled' ? profileRes.value : {};
    const m = metricRes.value?.metric ?? {};
    metricsSection = {
      data: {
        ...m,
        marketCapitalization: m.marketCapitalization ?? prof?.marketCapitalization,
        ipo: prof?.ipo,
        weburl: prof?.weburl,
      },
      error: null,
    };
  } else {
    metricsSection = {
      data: null,
      error: extractErrorMessage(metricRes.reason, 'ไม่สามารถโหลดอัตราส่วนสำคัญได้'),
    };
  }

  // 2. Next Earnings Calendar
  let nextEarningsSection: StockDetailBundle['nextEarnings'];
  if (calendarRes.status === 'fulfilled') {
    const events = Array.isArray(calendarRes.value?.earningsCalendar)
      ? [...calendarRes.value.earningsCalendar]
      : [];
    events.sort((a, b) => a.date.localeCompare(b.date));
    const upcoming = events.find((e) => e.date >= fromDate) ?? events[0] ?? null;
    nextEarningsSection = { data: upcoming, error: null };
  } else {
    nextEarningsSection = {
      data: null,
      error: extractErrorMessage(calendarRes.reason, 'ไม่สามารถโหลดปฏิทินงบถัดไปได้'),
    };
  }

  // 3. Past 4 Quarters EPS History
  let earningsHistorySection: StockDetailBundle['earningsHistory'];
  if (earningsRes.status === 'fulfilled') {
    const list = Array.isArray(earningsRes.value) ? earningsRes.value.slice(0, 4) : [];
    earningsHistorySection = { data: list, error: null };
  } else {
    earningsHistorySection = {
      data: null,
      error: extractErrorMessage(earningsRes.reason, 'ไม่สามารถโหลดข้อมูลงบย้อนหลังได้'),
    };
  }

  // 4. Analyst Recommendations (latest month)
  let recSection: StockDetailBundle['recommendations'];
  if (recRes.status === 'fulfilled') {
    const list = Array.isArray(recRes.value) ? recRes.value : [];
    const sorted = [...list].sort((a, b) => b.period.localeCompare(a.period));
    recSection = { data: sorted[0] ?? null, error: null };
  } else {
    recSection = {
      data: null,
      error: extractErrorMessage(recRes.reason, 'ไม่สามารถโหลดความเห็นนักวิเคราะห์ได้'),
    };
  }

  // 5. SEC EDGAR Financials (10-Q / 10-K)
  const financialsQuarterly: StockDetailBundle['financialsQuarterly'] =
    finQRes.status === 'fulfilled'
      ? {
          data: Array.isArray(finQRes.value?.data) ? finQRes.value.data.slice(0, 4) : [],
          error: null,
        }
      : {
          data: null,
          error: extractErrorMessage(finQRes.reason, 'ไม่สามารถโหลดงบ 10-Q ได้'),
        };

  const financialsAnnual: StockDetailBundle['financialsAnnual'] =
    finARes.status === 'fulfilled'
      ? {
          data: Array.isArray(finARes.value?.data) ? finARes.value.data.slice(0, 4) : [],
          error: null,
        }
      : {
          data: null,
          error: extractErrorMessage(finARes.reason, 'ไม่สามารถโหลดงบ 10-K ได้'),
        };

  const bundle: StockDetailBundle = {
    ticker: upper,
    fetchedAt: Date.now(),
    metrics: metricsSection,
    nextEarnings: nextEarningsSection,
    earningsHistory: earningsHistorySection,
    recommendations: recSection,
    financialsQuarterly,
    financialsAnnual,
  };

  // Cache only if at least one section succeeded
  const anySuccess =
    !metricsSection.error ||
    !earningsHistorySection.error ||
    !recSection.error ||
    !financialsQuarterly.error;
  if (anySuccess) {
    saveStockDetailCache(bundle);
  }

  return bundle;
}

const GEMINI_COMPANY_CACHE_STORAGE = 'thegeminiinvestor_gemini_profiles_v1';

export function loadGeminiCompanyCache(): Record<string, GeminiCompanyInfo> {
  try {
    const raw = localStorage.getItem(GEMINI_COMPANY_CACHE_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveGeminiCompanyCache(cache: Record<string, GeminiCompanyInfo>): void {
  try {
    localStorage.setItem(GEMINI_COMPANY_CACHE_STORAGE, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchGeminiCompanyProfile(
  symbol: string,
  forceRefresh = false,
  hints?: {
    companyName?: string;
    industry?: string;
    weburl?: string;
    country?: string;
    ipo?: string;
  }
): Promise<GeminiCompanyInfo | null> {
  const upper = symbol.toUpperCase().trim();
  const cache = loadGeminiCompanyCache();
  if (!forceRefresh && cache[upper] && cache[upper].descriptionTh?.trim()) {
    return cache[upper];
  }

  try {
    const res = await fetch('/api/company-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticker: upper,
        companyName: hints?.companyName,
        industry: hints?.industry,
        weburl: hints?.weburl,
        country: hints?.country,
        ipo: hints?.ipo,
      }),
    });
    if (!res.ok) {
      return cache[upper] ?? null;
    }
    const data = (await res.json()) as GeminiCompanyInfo & { partialSource?: string };
    if (!data || !data.ticker || !data.descriptionTh?.trim()) {
      return cache[upper] ?? null;
    }
    // Cache permanently when we got a Thai summary (either from Gemini or Thai Wikipedia)
    if (data.partialSource !== 'wikipedia-en') {
      const updated = { ...cache, [upper]: data };
      saveGeminiCompanyCache(updated);
    }
    return data;
  } catch {
    return cache[upper] ?? null;
  }
}

export function mergeStockProfile(
  symbol: string,
  finnhub: StockProfile | null | undefined,
  gemini: GeminiCompanyInfo | null | undefined
): StockProfile {
  const upper = symbol.toUpperCase().trim();
  const weburl = finnhub?.weburl || gemini?.website || '';
  const domain =
    extractDomainFromUrl(weburl) ||
    finnhub?.domain ||
    gemini?.domain ||
    '';

  return {
    ticker: upper,
    name: (finnhub?.name && finnhub.name !== upper ? finnhub.name : '') || gemini?.name || finnhub?.name || upper,
    logo: finnhub?.logo || '',
    sector:
      (finnhub?.sector && finnhub.sector !== 'US Equity' ? finnhub.sector : '') ||
      gemini?.sector ||
      finnhub?.sector ||
      'US Equity',
    industry: finnhub?.industry || gemini?.industry || '',
    weburl: weburl || undefined,
    domain: domain || undefined,
    ipo: finnhub?.ipo || (gemini?.ipoYear ? gemini.ipoYear : undefined),
    country: finnhub?.country || gemini?.country || undefined,
    descriptionTh: gemini?.descriptionTh || finnhub?.descriptionTh || undefined,
    updatedAt: finnhub?.updatedAt ?? Date.now(),
    geminiFetchedAt: gemini ? Date.now() : finnhub?.geminiFetchedAt,
  };
}
