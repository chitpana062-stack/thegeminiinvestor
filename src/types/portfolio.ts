export type TransactionType = 'BUY' | 'SELL';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  ticker: string;
  type: TransactionType;
  shares: number;
  price: number;
  fee: number;
  note: string;
  createdAt: number;
  hideFromLedger?: boolean;
}

export interface ComputedTransaction extends Transaction {
  netValue: number;
  realizedPnl: number | null;
  avgCostAfter: number;
  sharesAfter: number;
}

export interface StockProfile {
  ticker: string;
  name: string;
  logo: string;
  sector: string;
  industry?: string;
  weburl?: string;
  domain?: string;
  ipo?: string;
  country?: string;
  descriptionTh?: string;
  updatedAt: number;
  geminiFetchedAt?: number;
}

export interface GeminiCompanyInfo {
  ticker: string;
  name: string;
  sector: string;
  industry: string;
  website: string;
  domain: string;
  ipoYear: string;
  country: string;
  descriptionTh: string;
}

export interface StockQuote {
  symbol: string;
  currentPrice: number;
  previousClose: number;
  change: number;
  changePercent: number;
  high?: number;
  low?: number;
  open?: number;
  timestamp: number;
  marketDate?: string; // YYYY-MM-DD in US Eastern time
  isExtended?: boolean;
}

export interface Holding {
  ticker: string;
  shares: number;
  avgCost: number;
  totalCost: number;
  marketPrice: number;
  dayChangePercent: number;
  marketValue: number;
  allocationPercent: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  color: string;
  hasQuote: boolean;
  profile?: StockProfile;
}

export interface PortfolioSummary {
  totalMarketValue: number;
  totalCost: number;
  totalUnrealizedPnl: number;
  totalUnrealizedPnlPercent: number;
  totalRealizedPnl: number;
  sp500YtdPercent: number | null;
  nasdaq100YtdPercent: number | null;
  alphaSp500: number | null;
  alphaNasdaq100: number | null;
}

export type ConnectionMode = 'websocket' | 'polling' | 'connecting' | 'disconnected' | 'no-key';

export type MainTab = 'overview' | 'benchmark' | 'calculator';

export interface SearchResultItem {
  symbol: string;
  displaySymbol: string;
  description: string;
  type: string;
}
