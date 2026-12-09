export interface StockMetricsData {
  marketCapitalization?: number;
  peTTM?: number;
  peBasicExclExtraTTM?: number;
  peNormalizedAnnual?: number;
  psTTM?: number;
  psAnnual?: number;
  pbQuarterly?: number;
  pbAnnual?: number;
  grossMarginTTM?: number;
  grossMarginAnnual?: number;
  operatingMarginTTM?: number;
  operatingMarginAnnual?: number;
  netProfitMarginTTM?: number;
  netProfitMarginAnnual?: number;
  roeTTM?: number;
  roeRfy?: number;
  '52WeekHigh'?: number;
  '52WeekLow'?: number;
  beta?: number;
  ipo?: string;
  weburl?: string;
}

export interface EarningsCalendarEvent {
  date: string;
  epsActual: number | null;
  epsEstimate: number | null;
  hour: string; // 'bmo' | 'amc' | 'dmh' | ''
  quarter: number;
  revenueActual: number | null;
  revenueEstimate: number | null;
  symbol: string;
  year: number;
}

export interface EarningsHistoryItem {
  actual: number | null;
  estimate: number | null;
  period: string;
  quarter: number;
  surprise: number | null;
  surprisePercent: number | null;
  symbol: string;
  year: number;
}

export interface AnalystRecommendationItem {
  buy: number;
  hold: number;
  period: string;
  sell: number;
  strongBuy: number;
  strongSell: number;
  symbol: string;
}

export interface FinancialLineItem {
  concept: string;
  unit: string;
  label: string;
  value: number;
}

export interface FinancialReportEntry {
  accessNumber: string;
  symbol: string;
  year: number;
  quarter: number;
  form: string;
  startDate: string;
  endDate: string;
  filedDate: string;
  report: {
    bs?: FinancialLineItem[];
    ic?: FinancialLineItem[];
    cf?: FinancialLineItem[];
  };
}

export interface StockDetailSectionResult<T> {
  data: T | null;
  error: string | null;
}

export interface StockDetailBundle {
  ticker: string;
  fetchedAt: number;
  metrics: StockDetailSectionResult<StockMetricsData>;
  nextEarnings: StockDetailSectionResult<EarningsCalendarEvent | null>;
  earningsHistory: StockDetailSectionResult<EarningsHistoryItem[]>;
  recommendations: StockDetailSectionResult<AnalystRecommendationItem | null>;
  financialsQuarterly: StockDetailSectionResult<FinancialReportEntry[]>;
  financialsAnnual: StockDetailSectionResult<FinancialReportEntry[]>;
}
