import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { AllocationCard } from './components/AllocationCard';
import { BenchmarkTab } from './components/BenchmarkTab';
import { CalculatorTab } from './components/CalculatorTab';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { Header } from './components/Header';
import { HoldingsTable } from './components/HoldingsTable';
import { ScanSlipModal } from './components/ScanSlipModal';
import { StockDetailPage } from './components/StockDetailPage';
import { SummaryCards } from './components/SummaryCards';
import { TradeModal, TradeModalInitialValues } from './components/TradeModal';
import { TransactionLedger } from './components/TransactionLedger';
import {
  computeYtdFromCache,
  fetchGeminiCompanyProfile,
  fetchQuote,
  fetchStockProfile,
  fetchTwelveDataExtendedQuote,
  fetchYtdReturnPercent,
  FinnhubApiError,
  getFinnhubApiKey,
  getTwelveDataApiKey,
  loadGeminiCompanyCache,
  loadProfilesCache,
  mergeStockProfile,
  saveProfilesCache,
} from './services/finnhub';
import {
  calculatePortfolio,
  loadTransactions,
  saveTransactions,
} from './services/portfolio';
import { getUsEasternDateFromMs, isUsRegularMarketOpen } from './services/twelveData';
import {
  ComputedTransaction,
  ConnectionMode,
  Holding,
  MainTab,
  StockProfile,
  StockQuote,
  Transaction,
  TransactionType,
} from './types/portfolio';

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('overview');
  const [transactions, setTransactions] = useState<Transaction[]>(() => loadTransactions());
  const [profiles, setProfiles] = useState<Record<string, StockProfile>>(() => {
    const finnhubCached = loadProfilesCache();
    const geminiCached = loadGeminiCompanyCache();
    const allTickers = new Set([
      ...Object.keys(finnhubCached),
      ...Object.keys(geminiCached),
    ]);
    const merged: Record<string, StockProfile> = {};
    for (const sym of allTickers) {
      merged[sym] = mergeStockProfile(sym, finnhubCached[sym], geminiCached[sym]);
    }
    return merged;
  });
  const [quotes, setQuotes] = useState<Record<string, StockQuote>>({});
  const [regularQuotes, setRegularQuotes] = useState<Record<string, StockQuote>>({});
  const [benchmarks, setBenchmarks] = useState<{
    sp500Ytd: number | null;
    nasdaq100Ytd: number | null;
  }>({ sp500Ytd: null, nasdaq100Ytd: null });

  const finnhubKey = getFinnhubApiKey();
  const twelveDataKey = getTwelveDataApiKey();

  const [includeExtendedHours, setIncludeExtendedHours] = useState<boolean>(true);
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() =>
    getFinnhubApiKey() ? 'connecting' : 'no-key'
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [apiAlert, setApiAlert] = useState<string | null>(null);

  // Modals
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [tradeInitialValues, setTradeInitialValues] = useState<
    TradeModalInitialValues | undefined
  >(undefined);
  const [scanSlipOpen, setScanSlipOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ComputedTransaction | null>(null);
  const [selectedDetailTicker, setSelectedDetailTicker] = useState<string | null>(null);

  const includeExtendedRef = useRef(includeExtendedHours);
  includeExtendedRef.current = includeExtendedHours;

  // Unique tickers present in ledger (to fetch profiles & quotes)
  const activeTickers = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      set.add(tx.ticker.toUpperCase().trim());
    }
    return Array.from(set).sort();
  }, [transactions]);

  const activeTickersKey = activeTickers.join(',');

  // Fetch /quote for all active tickers + SPY & QQQ + profiles + YTD benchmarks
  const fetchAllMarketData = useCallback(
    async (showInitialSkeleton = false, fromPoll = false) => {
      if (!finnhubKey) {
        setConnectionMode('no-key');
        setIsInitialLoading(false);
        return;
      }

      if (showInitialSkeleton) {
        setIsInitialLoading(true);
      }

      const symbolsToFetch = Array.from(new Set([...activeTickers, 'SPY', 'QQQ']));
      const nextQuotes: Record<string, StockQuote> = {};
      let encounteredError: string | null = null;

      try {
        // Fetch quotes sequentially in small batches to respect Finnhub rate limits
        const results = await Promise.allSettled(
          symbolsToFetch.map(async (sym) => {
            const q = await fetchQuote(sym, finnhubKey);
            if (includeExtendedRef.current && twelveDataKey && sym !== 'SPY' && sym !== 'QQQ') {
              const ext = await fetchTwelveDataExtendedQuote(sym, twelveDataKey, !fromPoll);
              if (ext) {
                return {
                  sym,
                  regular: q,
                  effective: {
                    ...q,
                    currentPrice: ext.price,
                    changePercent: ext.changePercent,
                    marketDate: q.marketDate,
                    isExtended: true,
                  },
                };
              }
            }
            return { sym, regular: q, effective: q };
          })
        );

        const nextRegular: Record<string, StockQuote> = {};
        for (const res of results) {
          if (res.status === 'fulfilled') {
            nextRegular[res.value.sym] = res.value.regular;
            nextQuotes[res.value.sym] = res.value.effective;
          } else if (res.reason instanceof FinnhubApiError) {
            encounteredError = res.reason.message;
          }
        }

        if (Object.keys(nextQuotes).length > 0) {
          setRegularQuotes((prev) => ({ ...prev, ...nextRegular }));
          setQuotes((prev) => ({ ...prev, ...nextQuotes }));
          setLastUpdatedAt(Date.now());
        }

        // Fetch Finnhub profiles for tickers missing or expired in cache, preserving Gemini fields
        const cached = loadProfilesCache();
        const geminiCached = loadGeminiCompanyCache();
        const updatedProfiles = { ...cached };
        let profilesChanged = false;

        for (const sym of activeTickers) {
          if (!updatedProfiles[sym] || Date.now() - updatedProfiles[sym].updatedAt > 7 * 86400000) {
            try {
              const prof = await fetchStockProfile(sym, finnhubKey, updatedProfiles);
              if (prof) {
                updatedProfiles[sym] = mergeStockProfile(sym, prof, geminiCached[sym]);
                profilesChanged = true;
              }
            } catch (err) {
              if (err instanceof FinnhubApiError && !encounteredError) {
                encounteredError = err.message;
              }
            }
          }
        }

        if (profilesChanged) {
          saveProfilesCache(updatedProfiles);
          setProfiles((prev) => ({ ...prev, ...updatedProfiles }));
        }

        // Fetch YTD Benchmarks for SPY & QQQ
        const spyPrice = nextQuotes['SPY']?.currentPrice;
        const qqqPrice = nextQuotes['QQQ']?.currentPrice;
        const [spyYtd, qqqYtd] = await Promise.all([
          fetchYtdReturnPercent('SPY', finnhubKey, twelveDataKey, spyPrice),
          fetchYtdReturnPercent('QQQ', finnhubKey, twelveDataKey, qqqPrice),
        ]);

        setBenchmarks((prev) => ({
          sp500Ytd: spyYtd !== null ? spyYtd : prev.sp500Ytd,
          nasdaq100Ytd: qqqYtd !== null ? qqqYtd : prev.nasdaq100Ytd,
        }));

        setApiAlert(encounteredError);
      } catch (err: unknown) {
        setApiAlert(
          err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลราคาหุ้นจาก Finnhub ได้'
        );
      } finally {
        setIsInitialLoading(false);
      }
    },
    [finnhubKey, twelveDataKey, activeTickers]
  );

  // Initial load when key or tickers change
  useEffect(() => {
    if (!finnhubKey) {
      setConnectionMode('no-key');
      setQuotes({});
      setRegularQuotes({});
      setBenchmarks({ sp500Ytd: null, nasdaq100Ytd: null });
      return;
    }
    fetchAllMarketData(Object.keys(quotes).length === 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finnhubKey, twelveDataKey, activeTickersKey]);

  // Fetch Gemini basic company info (with Google Search) ONCE per uncached ticker & cache permanently
  const inFlightGeminiRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (activeTickers.length === 0) return;

    const geminiCached = loadGeminiCompanyCache();
    const missing = activeTickers.filter(
      (sym) => !geminiCached[sym]?.descriptionTh?.trim() && !inFlightGeminiRef.current.has(sym)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    missing.forEach((sym) => inFlightGeminiRef.current.add(sym));

    (async () => {
      try {
        for (const sym of missing) {
          if (cancelled) break;
          const existingProf = loadProfilesCache()[sym];
          const geminiInfo = await fetchGeminiCompanyProfile(sym, false, {
            companyName: existingProf?.name,
            industry: existingProf?.industry,
            weburl: existingProf?.weburl,
            country: existingProf?.country,
            ipo: existingProf?.ipo,
          });
          if (geminiInfo && !cancelled) {
            const currentProfiles = loadProfilesCache();
            const merged = mergeStockProfile(sym, currentProfiles[sym], geminiInfo);
            const nextCache = { ...currentProfiles, [sym]: merged };
            saveProfilesCache(nextCache);
            setProfiles((prev) => ({
              ...prev,
              [sym]: mergeStockProfile(sym, prev[sym], geminiInfo),
            }));
          }
        }
      } finally {
        missing.forEach((sym) => inFlightGeminiRef.current.delete(sym));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTickersKey, activeTickers]);

  const handleRefreshCompanyProfile = useCallback(
    async (ticker: string) => {
      const upper = ticker.toUpperCase().trim();
      const currentProfiles = loadProfilesCache();
      const finnhubProf = finnhubKey
        ? await fetchStockProfile(upper, finnhubKey, currentProfiles, true).catch(
            () => currentProfiles[upper] ?? null
          )
        : currentProfiles[upper] ?? null;

      const geminiProf = await fetchGeminiCompanyProfile(upper, true, {
        companyName: finnhubProf?.name,
        industry: finnhubProf?.industry,
        weburl: finnhubProf?.weburl,
        country: finnhubProf?.country,
        ipo: finnhubProf?.ipo,
      });

      const merged = mergeStockProfile(upper, finnhubProf, geminiProf);
      const nextCache = { ...loadProfilesCache(), [upper]: merged };
      saveProfilesCache(nextCache);
      setProfiles((prev) => ({ ...prev, [upper]: merged }));
    },
    [finnhubKey]
  );

  // Re-apply regular vs extended quotes when toggle changes
  const handleToggleExtendedHours = (checked: boolean) => {
    setIncludeExtendedHours(checked);
    if (!checked) {
      setQuotes((prev) => ({ ...prev, ...regularQuotes }));
    } else {
      fetchAllMarketData(false);
    }
  };

  // WebSocket real-time streaming + 30s REST fallback
  useEffect(() => {
    if (!finnhubKey) {
      setConnectionMode('no-key');
      return;
    }

    const symbols = Array.from(new Set([...activeTickers, 'SPY', 'QQQ']));
    if (symbols.length === 0) return;

    let ws: WebSocket | null = null;
    let pollInterval: number | null = null;
    let connectTimeout: number | null = null;
    let isDisposed = false;

    const startPollingFallback = () => {
      if (isDisposed || pollInterval !== null) return;
      setConnectionMode('polling');
      pollInterval = window.setInterval(() => {
        fetchAllMarketData(false, true);
      }, 30000);
    };

    try {
      setConnectionMode('connecting');
      ws = new WebSocket(`wss://ws.finnhub.io?token=${encodeURIComponent(finnhubKey)}`);

      connectTimeout = window.setTimeout(() => {
        if (ws && ws.readyState !== WebSocket.OPEN) {
          ws.close();
          startPollingFallback();
        }
      }, 8000);

      ws.onopen = () => {
        if (isDisposed) return;
        if (connectTimeout) window.clearTimeout(connectTimeout);
        setConnectionMode('websocket');
        setLastUpdatedAt(Date.now());
        for (const sym of symbols) {
          ws?.send(JSON.stringify({ type: 'subscribe', symbol: sym }));
        }
      };

      ws.onmessage = (event) => {
        if (isDisposed) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'trade' && Array.isArray(msg.data) && msg.data.length > 0) {
            const latestBySymbol: Record<string, { p: number; t: number }> = {};
            for (const trade of msg.data) {
              if (trade.s && typeof trade.p === 'number' && trade.p > 0) {
                latestBySymbol[trade.s] = { p: trade.p, t: trade.t || Date.now() };
              }
            }

            if (Object.keys(latestBySymbol).length > 0) {
              setLastUpdatedAt(Date.now());
              setQuotes((prev) => {
                const next = { ...prev };
                for (const [sym, info] of Object.entries(latestBySymbol)) {
                  const existing = prev[sym];
                  const prevClose = existing?.previousClose || info.p;
                  const change = info.p - prevClose;
                  const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;

                  // Respect Pre/Post-Market checkbox when updating live ticks
                  if (includeExtendedRef.current || !existing) {
                    next[sym] = {
                      symbol: sym,
                      currentPrice: info.p,
                      previousClose: prevClose,
                      change,
                      changePercent,
                      timestamp: info.t,
                      marketDate: getUsEasternDateFromMs(info.t),
                    };
                  }
                }
                return next;
              });

              if (isUsRegularMarketOpen()) {
                setRegularQuotes((prev) => {
                  const next = { ...prev };
                  for (const [sym, info] of Object.entries(latestBySymbol)) {
                    const existing = prev[sym];
                    const prevClose = existing?.previousClose || info.p;
                    const change = info.p - prevClose;
                    const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;
                    next[sym] = {
                      symbol: sym,
                      currentPrice: info.p,
                      previousClose: prevClose,
                      change,
                      changePercent,
                      timestamp: info.t,
                      marketDate: getUsEasternDateFromMs(info.t),
                    };
                  }
                  return next;
                });
              }
            }
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onerror = () => {
        if (isDisposed) return;
        if (connectTimeout) window.clearTimeout(connectTimeout);
        startPollingFallback();
      };

      ws.onclose = () => {
        if (isDisposed) return;
        if (connectTimeout) window.clearTimeout(connectTimeout);
        startPollingFallback();
      };
    } catch {
      startPollingFallback();
    }

    return () => {
      isDisposed = true;
      if (connectTimeout) window.clearTimeout(connectTimeout);
      if (pollInterval !== null) window.clearInterval(pollInterval);
      if (ws) {
        if (ws.readyState === WebSocket.OPEN) {
          for (const sym of symbols) {
            try {
              ws.send(JSON.stringify({ type: 'unsubscribe', symbol: sym }));
            } catch {
              // ignore
            }
          }
        }
        ws.close();
      }
    };
  }, [finnhubKey, activeTickersKey, fetchAllMarketData]);

  // Recompute SPY / QQQ YTD immediately whenever live quotes update
  const effectiveBenchmarks = useMemo(() => {
    const liveSpy = computeYtdFromCache('SPY', quotes['SPY']?.currentPrice);
    const liveQqq = computeYtdFromCache('QQQ', quotes['QQQ']?.currentPrice);
    return {
      sp500Ytd: liveSpy !== null ? liveSpy : benchmarks.sp500Ytd,
      nasdaq100Ytd: liveQqq !== null ? liveQqq : benchmarks.nasdaq100Ytd,
    };
  }, [quotes, benchmarks]);

  // Always compute holdings dynamically from Transaction Ledger
  const { holdings, computedTransactions, summary } = useMemo(
    () => calculatePortfolio(transactions, quotes, profiles, effectiveBenchmarks),
    [transactions, quotes, profiles, effectiveBenchmarks]
  );

  // Handlers
  const handleAddTransaction = (candidate: Omit<Transaction, 'id' | 'createdAt'>) => {
    const newTx: Transaction = {
      ...candidate,
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    };
    const updated = [...transactions, newTx];
    setTransactions(updated);
    saveTransactions(updated);
  };

  const handleAddMultipleTransactions = (
    candidates: Omit<Transaction, 'id' | 'createdAt'>[]
  ) => {
    const baseTime = Date.now();
    const newTxs: Transaction[] = candidates.map((c, idx) => ({
      ...c,
      id: `tx-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: baseTime + idx,
    }));
    const updated = [...transactions, ...newTxs];
    setTransactions(updated);
    saveTransactions(updated);
  };

  const handleConfirmDeleteTransaction = (id: string) => {
    const updated = transactions.filter((t) => t.id !== id);
    setTransactions(updated);
    saveTransactions(updated);
    setDeleteTarget(null);
  };

  const handleOpenNewTrade = () => {
    setTradeInitialValues(undefined);
    setTradeModalOpen(true);
  };

  const handleQuickTrade = (ticker: string, type: TransactionType) => {
    setTradeInitialValues({ ticker, type });
    setTradeModalOpen(true);
  };

  const selectedDetailHolding = useMemo(
    () =>
      selectedDetailTicker
        ? holdings.find((h) => h.ticker === selectedDetailTicker) ?? null
        : null,
    [holdings, selectedDetailTicker]
  );

  if (selectedDetailHolding) {
    return (
      <StockDetailPage
        holding={selectedDetailHolding}
        finnhubApiKey={finnhubKey}
        onRefreshCompanyProfile={handleRefreshCompanyProfile}
        onBack={() => setSelectedDetailTicker(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 pb-12">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenScanSlip={() => setScanSlipOpen(true)}
        onOpenTradeModal={handleOpenNewTrade}
      />

      <main className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 pt-3 space-y-5">
        {/* API Error / Rate Limit Banner */}
        {apiAlert && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-200"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{apiAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => setApiAlert(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="p-1 rounded-lg text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'overview' && (
          <>
            {/* Top 5 KPI Summary Cards */}
            <SummaryCards summary={summary} isLoading={isInitialLoading} />

            {/* Middle 2-Column Split: Holdings (8 cols) + Portfolio Allocation (4 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-8">
                <HoldingsTable
                  holdings={holdings}
                  connectionMode={connectionMode}
                  lastUpdatedAt={lastUpdatedAt}
                  includeExtendedHours={includeExtendedHours}
                  onToggleExtendedHours={handleToggleExtendedHours}
                  onQuickTrade={handleQuickTrade}
                  onSelectStock={(h) => setSelectedDetailTicker(h.ticker)}
                  onOpenNewTrade={handleOpenNewTrade}
                  isLoading={isInitialLoading}
                />
              </div>

              <div className="lg:col-span-4">
                <AllocationCard holdings={holdings} isLoading={isInitialLoading} />
              </div>
            </div>

            {/* Bottom Transaction Ledger */}
            <TransactionLedger
              transactions={computedTransactions}
              profiles={profiles}
              onDeleteTransaction={(tx) => setDeleteTarget(tx)}
            />
          </>
        )}

        {activeTab === 'benchmark' && (
          <BenchmarkTab
            transactions={transactions}
            holdings={holdings}
            quotes={Object.keys(regularQuotes).length > 0 ? regularQuotes : quotes}
            twelveDataKey={twelveDataKey}
          />
        )}
        {activeTab === 'calculator' && (
          <CalculatorTab
            holdings={holdings}
            summary={summary}
            isLoading={isInitialLoading}
            onOpenNewTrade={handleOpenNewTrade}
          />
        )}
      </main>

      {/* Modals */}
      <TradeModal
        isOpen={tradeModalOpen}
        onClose={() => setTradeModalOpen(false)}
        onSubmit={handleAddTransaction}
        existingTransactions={transactions}
        holdings={holdings}
        quotes={quotes}
        finnhubApiKey={finnhubKey}
        initialValues={tradeInitialValues}
      />

      <ScanSlipModal
        isOpen={scanSlipOpen}
        onClose={() => setScanSlipOpen(false)}
        existingTransactions={transactions}
        onSaveAll={handleAddMultipleTransactions}
      />

      <ConfirmDeleteModal
        transaction={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteTransaction}
      />
    </div>
  );
}
