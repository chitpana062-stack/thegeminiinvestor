import {
  ComputedTransaction,
  Holding,
  PortfolioSummary,
  StockProfile,
  StockQuote,
  Transaction,
} from '../types/portfolio';

const LEDGER_STORAGE_KEY = 'thegeminiinvestor_ledger_v1';
const INITIALIZED_KEY = 'thegeminiinvestor_initialized_v1';
const LEDGER_HIDE_MIGRATION_KEY = 'thegeminiinvestor_ledger_hide_baseline_v2';

export const PORTFOLIO_COLORS = [
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#3B82F6', // Blue
  '#8B5CF6', // Purple
  '#06B6D4', // Cyan
  '#EC4899', // Pink
  '#84CC16', // Lime
  '#F97316', // Orange
  '#14B8A6', // Teal
  '#6366F1', // Indigo
];

const BASELINE_SEED_TRANSACTIONS: Transaction[] = [
  {
    id: 'seed-nvda-1',
    date: '2026-06-15',
    ticker: 'NVDA',
    type: 'BUY',
    shares: 11.8362,
    price: 141.5015,
    fee: 0,
    note: 'ซื้อหุ้น NVDA จำนวน 11.8362 หุ้น ที่ราคา 141.50 USD',
    createdAt: 1781510400000,
    hideFromLedger: true,
  },
  {
    id: 'seed-rbrk-1',
    date: '2026-07-10',
    ticker: 'RBRK',
    type: 'BUY',
    shares: 3.0529,
    price: 53.70,
    fee: 0,
    note: 'ซื้อหุ้น RBRK จำนวน 3.0529 หุ้น ที่ราคา 53.70 USD',
    createdAt: 1783670400000,
    hideFromLedger: true,
  },
  {
    id: 'seed-rklb-1',
    date: '2026-08-20',
    ticker: 'RKLB',
    type: 'BUY',
    shares: 6.08,
    price: 45.41,
    fee: 0,
    note: 'ซื้อหุ้น RKLB จำนวน 6.08 หุ้น ที่ราคา 45.41 USD',
    createdAt: 1787212800000,
    hideFromLedger: true,
  },
  {
    id: 'seed-googl-1',
    date: '2026-09-12',
    ticker: 'GOOGL',
    type: 'BUY',
    shares: 1.0003,
    price: 178.01,
    fee: 0,
    note: 'ซื้อหุ้น GOOGL จำนวน 1.0003 หุ้น ที่ราคา 178.01 USD',
    createdAt: 1789200000000,
    hideFromLedger: true,
  },
];

const INITIAL_SEED_TRANSACTIONS: Transaction[] = [
  ...BASELINE_SEED_TRANSACTIONS,
  {
    id: 'seed-nvda-2',
    date: '2026-12-04',
    ticker: 'NVDA',
    type: 'BUY',
    shares: 1.1147,
    price: 138.82,
    fee: 0.25,
    note: 'ซื้อหุ้น NVDA จำนวน 1.1147 หุ้น ที่ราคา 138.82 USD',
    createdAt: 1796342400000,
  },
];

function isVisibleSeedNvda(tx: Transaction): boolean {
  return tx.ticker?.toUpperCase().trim() === 'NVDA' && tx.date === '2026-12-04';
}

export function loadTransactions(): Transaction[] {
  try {
    const initialized = localStorage.getItem(INITIALIZED_KEY);
    const migrated = localStorage.getItem(LEDGER_HIDE_MIGRATION_KEY);
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!initialized) {
      localStorage.setItem(INITIALIZED_KEY, 'true');
      localStorage.setItem(LEDGER_HIDE_MIGRATION_KEY, 'true');
      localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(INITIAL_SEED_TRANSACTIONS));
      return INITIAL_SEED_TRANSACTIONS;
    }

    const parsed: Transaction[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];

    if (!migrated) {
      const existingIds = new Set(list.map((tx) => tx.id));
      const wasPreviousCleanupRun = Boolean(
        localStorage.getItem('thegeminiinvestor_ledger_nvda_20261204_v1')
      );

      // Hide everything currently in history except NVDA on 2026-12-04, while keeping all in portfolio
      const nextList: Transaction[] = list.map((tx) => ({
        ...tx,
        hideFromLedger: isVisibleSeedNvda(tx) ? false : true,
      }));

      // If previous cleanup wiped baseline holdings from localStorage, restore them into portfolio (hidden from ledger)
      if (wasPreviousCleanupRun) {
        for (const baseTx of BASELINE_SEED_TRANSACTIONS) {
          if (!existingIds.has(baseTx.id)) {
            nextList.push(baseTx);
          }
        }
      }

      localStorage.setItem(LEDGER_HIDE_MIGRATION_KEY, 'true');
      localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(nextList));
      return nextList;
    }

    return list;
  } catch {
    return [];
  }
}

export function saveTransactions(transactions: Transaction[]): void {
  localStorage.setItem(INITIALIZED_KEY, 'true');
  localStorage.setItem(LEDGER_HIDE_MIGRATION_KEY, 'true');
  localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(transactions));
}

export function clearAllTransactions(): void {
  localStorage.setItem(INITIALIZED_KEY, 'true');
  localStorage.setItem(LEDGER_HIDE_MIGRATION_KEY, 'true');
  localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify([]));
}

export function sortTransactionsChronologically(transactions: Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => {
    const dateCompare = a.date.localeCompare(b.date);
    if (dateCompare !== 0) return dateCompare;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    if (a.type !== b.type) return a.type === 'BUY' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

export interface CalculationResult {
  holdings: Holding[];
  computedTransactions: ComputedTransaction[];
  summary: PortfolioSummary;
}

export function calculatePortfolio(
  transactions: Transaction[],
  quotes: Record<string, StockQuote>,
  profiles: Record<string, StockProfile>,
  benchmarks: { sp500Ytd: number | null; nasdaq100Ytd: number | null }
): CalculationResult {
  const sorted = sortTransactionsChronologically(transactions);

  const positions: Record<string, { shares: number; avgCost: number }> = {};
  const computedTransactions: ComputedTransaction[] = [];
  let totalRealizedPnl = 0;

  for (const tx of sorted) {
    const ticker = tx.ticker.toUpperCase().trim();
    if (!positions[ticker]) {
      positions[ticker] = { shares: 0, avgCost: 0 };
    }

    const pos = positions[ticker];
    const shares = Math.max(0, Number(tx.shares) || 0);
    const price = Math.max(0, Number(tx.price) || 0);
    const fee = Math.max(0, Number(tx.fee) || 0);

    if (tx.type === 'BUY') {
      const totalNewShares = pos.shares + shares;
      const newAvgCost =
        totalNewShares > 1e-10
          ? (pos.shares * pos.avgCost + shares * price + fee) / totalNewShares
          : 0;
      pos.shares = totalNewShares;
      pos.avgCost = newAvgCost;

      computedTransactions.push({
        ...tx,
        ticker,
        netValue: shares * price + fee,
        realizedPnl: null,
        avgCostAfter: pos.avgCost,
        sharesAfter: pos.shares,
      });
    } else {
      // SELL: average cost stays the same
      const realizedPnl = (price - pos.avgCost) * shares - fee;
      totalRealizedPnl += realizedPnl;

      const remaining = pos.shares - shares;
      pos.shares = remaining < 1e-8 ? 0 : remaining;
      if (pos.shares === 0) {
        pos.avgCost = 0;
      }

      computedTransactions.push({
        ...tx,
        ticker,
        netValue: shares * price - fee,
        realizedPnl,
        avgCostAfter: pos.avgCost,
        sharesAfter: pos.shares,
      });
    }
  }

  // Build active holdings (shares > 0)
  const rawHoldings: Omit<Holding, 'allocationPercent' | 'color'>[] = [];
  let totalMarketValue = 0;
  let totalCost = 0;

  for (const [ticker, pos] of Object.entries(positions)) {
    if (pos.shares <= 1e-8) continue;

    const quote = quotes[ticker];
    const hasQuote = Boolean(quote && Number.isFinite(quote.currentPrice) && quote.currentPrice > 0);
    const marketPrice = hasQuote ? quote.currentPrice : pos.avgCost;
    const dayChangePercent = hasQuote ? quote.changePercent : 0;
    const marketValue = pos.shares * marketPrice;
    const holdingTotalCost = pos.shares * pos.avgCost;
    const unrealizedPnl = marketValue - holdingTotalCost;
    const unrealizedPnlPercent =
      holdingTotalCost > 0 ? (unrealizedPnl / holdingTotalCost) * 100 : 0;

    totalMarketValue += marketValue;
    totalCost += holdingTotalCost;

    rawHoldings.push({
      ticker,
      shares: pos.shares,
      avgCost: pos.avgCost,
      totalCost: holdingTotalCost,
      marketPrice,
      dayChangePercent,
      marketValue,
      unrealizedPnl,
      unrealizedPnlPercent,
      hasQuote,
      profile: profiles[ticker],
    });
  }

  // Sort by market value descending
  rawHoldings.sort((a, b) => b.marketValue - a.marketValue);

  const holdings: Holding[] = rawHoldings.map((item, idx) => ({
    ...item,
    allocationPercent: totalMarketValue > 0 ? (item.marketValue / totalMarketValue) * 100 : 0,
    color: PORTFOLIO_COLORS[idx % PORTFOLIO_COLORS.length],
  }));

  const totalUnrealizedPnl = totalMarketValue - totalCost;
  const totalUnrealizedPnlPercent = totalCost > 0 ? (totalUnrealizedPnl / totalCost) * 100 : 0;

  const alphaSp500 =
    benchmarks.sp500Ytd !== null ? totalUnrealizedPnlPercent - benchmarks.sp500Ytd : null;
  const alphaNasdaq100 =
    benchmarks.nasdaq100Ytd !== null ? totalUnrealizedPnlPercent - benchmarks.nasdaq100Ytd : null;

  // Return computedTransactions newest-first for the Ledger display
  const ledgerNewestFirst = [...computedTransactions].reverse();

  return {
    holdings,
    computedTransactions: ledgerNewestFirst,
    summary: {
      totalMarketValue,
      totalCost,
      totalUnrealizedPnl,
      totalUnrealizedPnlPercent,
      totalRealizedPnl,
      sp500YtdPercent: benchmarks.sp500Ytd,
      nasdaq100YtdPercent: benchmarks.nasdaq100Ytd,
      alphaSp500,
      alphaNasdaq100,
    },
  };
}

export function validateTransaction(
  existingTransactions: Transaction[],
  candidate: Omit<Transaction, 'id' | 'createdAt'>
): { valid: boolean; error?: string } {
  const ticker = candidate.ticker.toUpperCase().trim();
  if (!ticker) return { valid: false, error: 'กรุณาระบุชื่อย่อหุ้น (Ticker)' };
  if (!candidate.date) return { valid: false, error: 'กรุณาระบุวันที่ทำรายการ' };
  if (!Number.isFinite(candidate.shares) || candidate.shares <= 0) {
    return { valid: false, error: 'จำนวนหุ้นต้องมากกว่า 0' };
  }
  if (!Number.isFinite(candidate.price) || candidate.price <= 0) {
    return { valid: false, error: 'ราคาต่อหุ้นต้องมากกว่า 0' };
  }
  if (!Number.isFinite(candidate.fee) || candidate.fee < 0) {
    return { valid: false, error: 'ค่าธรรมเนียมต้องไม่ติดลบ' };
  }

  if (candidate.type === 'SELL') {
    const simulated: Transaction[] = [
      ...existingTransactions,
      {
        ...candidate,
        ticker,
        id: '__candidate__',
        createdAt: Date.now(),
      },
    ];
    const sorted = sortTransactionsChronologically(simulated);
    let held = 0;
    for (const tx of sorted) {
      if (tx.ticker.toUpperCase().trim() !== ticker) continue;
      if (tx.type === 'BUY') {
        held += tx.shares;
      } else {
        held -= tx.shares;
        if (held < -1e-8) {
          const available = Math.max(0, held + tx.shares);
          return {
            valid: false,
            error: `ไม่สามารถขาย ${ticker} เกินจำนวนที่ถืออยู่ ณ วันที่ ${candidate.date} (ถืออยู่ ${available.toFixed(4)} หุ้น)`,
          };
        }
      }
    }
  }

  return { valid: true };
}
