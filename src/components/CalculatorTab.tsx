import React, { useEffect, useMemo, useState } from 'react';
import { Holding, PortfolioSummary } from '../types/portfolio';
import { formatCurrency, formatPercent, formatShares } from '../utils/format';
import { SummaryCards } from './SummaryCards';
import { TickerLogo } from './TickerLogo';

type CalcSubTab = 'upside-downside' | 'dca';

interface CalculatorTabProps {
  holdings: Holding[];
  summary: PortfolioSummary;
  isLoading: boolean;
  onOpenNewTrade: () => void;
}

export const CalculatorTab: React.FC<CalculatorTabProps> = ({
  holdings,
  summary,
  isLoading,
  onOpenNewTrade,
}) => {
  const [subTab, setSubTab] = useState<CalcSubTab>('upside-downside');
  const [selectedTicker, setSelectedTicker] = useState<string>(() => holdings[0]?.ticker ?? '');

  // Ensure selectedTicker always points to an existing holding
  useEffect(() => {
    if (holdings.length === 0) {
      setSelectedTicker('');
      return;
    }
    if (!holdings.some((h) => h.ticker === selectedTicker)) {
      setSelectedTicker(holdings[0].ticker);
    }
  }, [holdings, selectedTicker]);

  const selectedHolding = useMemo(
    () => holdings.find((h) => h.ticker === selectedTicker) ?? holdings[0] ?? null,
    [holdings, selectedTicker]
  );

  // Sub-tab (A) Upside / Downside state
  const [targetPriceInput, setTargetPriceInput] = useState<string>('');
  const [downsidePriceInput, setDownsidePriceInput] = useState<string>('');

  // Sub-tab (B) DCA state
  const [investAmountInput, setInvestAmountInput] = useState<string>('500');
  const [dcaBuyPriceInput, setDcaBuyPriceInput] = useState<string>('');
  const [dcaFeeInput, setDcaFeeInput] = useState<string>('0');

  // Reset default simulation values only when user switches selected ticker
  useEffect(() => {
    if (!selectedHolding) return;
    const mkt = selectedHolding.marketPrice;
    setTargetPriceInput((mkt * 1.5).toFixed(2));
    setDownsidePriceInput((mkt * 0.9).toFixed(2));
    setDcaBuyPriceInput(mkt.toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHolding?.ticker]);

  // Upside / Downside live calculations
  const upsideDownsideCalc = useMemo(() => {
    if (!selectedHolding) return null;

    const currentPrice = selectedHolding.marketPrice;
    const currentStockValue = selectedHolding.marketValue;
    const shares = selectedHolding.shares;
    const avgCost = selectedHolding.avgCost;
    const totalPortfolioVal = summary.totalMarketValue;
    const totalPortfolioCost = summary.totalCost;

    const targetPrice = Math.max(0, parseFloat(targetPriceInput) || 0);
    const downsidePrice = Math.max(0, parseFloat(downsidePriceInput) || 0);

    const calcScenario = (scenarioPrice: number) => {
      const pctFromCurrent =
        currentPrice > 0 ? ((scenarioPrice - currentPrice) / currentPrice) * 100 : 0;
      const pnlVsAvgCost = (scenarioPrice - avgCost) * shares;
      const pnlPctVsAvgCost = avgCost > 0 ? (scenarioPrice / avgCost - 1) * 100 : 0;
      const newStockValue = shares * scenarioPrice;
      const diffFromToday = newStockValue - currentStockValue;
      const newPortfolioValue = totalPortfolioVal - currentStockValue + newStockValue;
      const newPortfolioReturnPct =
        totalPortfolioCost > 0 ? (newPortfolioValue / totalPortfolioCost - 1) * 100 : 0;

      return {
        scenarioPrice,
        pctFromCurrent,
        pnlVsAvgCost,
        pnlPctVsAvgCost,
        newStockValue,
        diffFromToday,
        newPortfolioValue,
        newPortfolioReturnPct,
      };
    };

    return {
      upside: calcScenario(targetPrice),
      downside: calcScenario(downsidePrice),
    };
  }, [selectedHolding, summary, targetPriceInput, downsidePriceInput]);

  // DCA live calculations
  const dcaCalc = useMemo(() => {
    if (!selectedHolding) return null;

    const shares = selectedHolding.shares;
    const avgCost = selectedHolding.avgCost;
    const marketPrice = selectedHolding.marketPrice;
    const totalPortfolioVal = summary.totalMarketValue;

    const investAmount = Math.max(0, parseFloat(investAmountInput) || 0);
    const buyPrice = Math.max(0, parseFloat(dcaBuyPriceInput) || 0);
    const fee = Math.max(0, parseFloat(dcaFeeInput) || 0);

    const netInvestForShares = Math.max(0, investAmount - fee);
    const addedShares = buyPrice > 0 ? netInvestForShares / buyPrice : 0;
    const newTotalShares = shares + addedShares;
    const newTotalCost = shares * avgCost + investAmount;
    const newAvgCost = newTotalShares > 0 ? newTotalCost / newTotalShares : 0;
    const avgDiffDollar = newAvgCost - avgCost;
    const avgDiffPct = avgCost > 0 ? (avgDiffDollar / avgCost) * 100 : 0;

    const newPortfolioDenominator = totalPortfolioVal + addedShares * marketPrice;
    const newAllocationPct =
      newPortfolioDenominator > 0
        ? ((newTotalShares * marketPrice) / newPortfolioDenominator) * 100
        : 0;

    const levelRows = [
      { label: 'ลด -20% จากราคาตลาด', mult: 0.8 },
      { label: 'ลด -10% จากราคาตลาด', mult: 0.9 },
      { label: 'ลด -5% จากราคาตลาด', mult: 0.95 },
      { label: 'ราคาตลาดปัจจุบัน', mult: 1.0 },
      { label: 'เพิ่ม +5% จากราคาตลาด', mult: 1.05 },
    ].map((lvl) => {
      const levelPrice = marketPrice * lvl.mult;
      const lvlAdded = levelPrice > 0 ? netInvestForShares / levelPrice : 0;
      const lvlTotalShares = shares + lvlAdded;
      const lvlNewAvg = lvlTotalShares > 0 ? newTotalCost / lvlTotalShares : 0;
      const lvlDiffPct = avgCost > 0 ? ((lvlNewAvg - avgCost) / avgCost) * 100 : 0;
      return {
        label: lvl.label,
        price: levelPrice,
        addedShares: lvlAdded,
        totalShares: lvlTotalShares,
        newAvgCost: lvlNewAvg,
        diffPct: lvlDiffPct,
      };
    });

    return {
      investAmount,
      buyPrice,
      fee,
      addedShares,
      newTotalShares,
      newTotalCost,
      newAvgCost,
      avgDiffDollar,
      avgDiffPct,
      newAllocationPct,
      oldAllocationPct: selectedHolding.allocationPercent,
      levelRows,
    };
  }, [selectedHolding, summary.totalMarketValue, investAmountInput, dcaBuyPriceInput, dcaFeeInput]);

  const renderStockSelectorAndInfo = (showMarketValue: boolean) => {
    if (!selectedHolding) return null;
    return (
      <div className="space-y-3">
        <div>
          <label
            htmlFor="calc-stock-select"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            เลือกหุ้นในพอร์ต
          </label>
          <select
            id="calc-stock-select"
            value={selectedHolding.ticker}
            onChange={(e) => setSelectedTicker(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-medium text-white focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            {holdings.map((h) => (
              <option key={h.ticker} value={h.ticker}>
                {h.ticker} — {h.profile?.name || h.ticker}
              </option>
            ))}
          </select>
        </div>

        {/* Stock Info Card */}
        <div className="p-3.5 rounded-xl bg-[#0B0F19] border border-slate-800/90 flex items-center gap-3.5">
          <TickerLogo
            ticker={selectedHolding.ticker}
            logoUrl={selectedHolding.profile?.logo}
            domain={selectedHolding.profile?.domain}
            website={selectedHolding.profile?.weburl}
            accentColor={selectedHolding.color}
            size="md"
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold text-white">{selectedHolding.ticker}</span>
              <span className="text-xs text-sky-400">
                ({selectedHolding.profile?.sector || 'US Equity'})
              </span>
            </div>
            <div className="text-xs text-slate-300 font-num">
              ถืออยู่ {formatShares(selectedHolding.shares)} หุ้น · ทุนเฉลี่ย{' '}
              {formatCurrency(selectedHolding.avgCost)}
            </div>
            <div className="text-xs text-slate-400 font-num">
              ราคาตลาดปัจจุบัน: {formatCurrency(selectedHolding.marketPrice)}
              {showMarketValue && ` · มูลค่า ${formatCurrency(selectedHolding.marketValue)}`}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top 5 KPI Summary Cards */}
      <SummaryCards summary={summary} isLoading={isLoading} />

      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setSubTab('upside-downside')}
          className={`px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'upside-downside'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-[#131926] border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          คำนวณผลตอบแทนล่วงหน้า (Upside / Downside)
        </button>

        <button
          type="button"
          onClick={() => setSubTab('dca')}
          className={`px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'dca'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-[#131926] border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          คำนวณค่าเฉลี่ยล่วงหน้า (DCA)
        </button>
      </div>

      {/* Empty Holdings Guard */}
      {!selectedHolding ? (
        <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            ยังไม่มีหุ้นที่ถือครองในพอร์ตสำหรับคำนวณล่วงหน้า
          </p>
          <p className="text-xs text-slate-400">
            กรุณาบันทึกรายการซื้อหุ้นก่อน เพื่อให้ระบบดึงจำนวนหุ้นและต้นทุนเฉลี่ยจริงมาจำลองผลตอบแทน
          </p>
          <button
            type="button"
            onClick={onOpenNewTrade}
            className="mt-1 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
          >
            + บันทึกซื้อ/ขาย
          </button>
        </div>
      ) : subTab === 'upside-downside' && upsideDownsideCalc ? (
        /* ================= SUB-TAB (A): UPSIDE / DOWNSIDE ================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Inputs */}
          <div className="lg:col-span-5 bg-[#131926] border border-slate-800/90 rounded-2xl p-5 space-y-5">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-white">
                คำนวณผลตอบแทนล่วงหน้าจากหุ้นที่มีอยู่
              </h2>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                จำลองกำไรเมื่อราคาขึ้นถึงเป้าหมาย และผลขาดทุนหากราคาร่วงลงถึงจุดที่กำหนด
              </p>
            </div>

            {renderStockSelectorAndInfo(true)}

            {/* Target Price (Upside) */}
            <div className="space-y-2">
              <label
                htmlFor="upside-target-input"
                className="block text-xs font-medium text-emerald-400"
              >
                ราคาเป้าหมายขาขึ้น (Target Price $)
              </label>
              <input
                id="upside-target-input"
                type="number"
                step="any"
                min="0"
                value={targetPriceInput}
                onChange={(e) => setTargetPriceInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num font-semibold text-white focus:outline-none focus:border-emerald-500"
              />
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: '+10%', mult: 1.1 },
                  { label: '+25%', mult: 1.25 },
                  { label: '+50%', mult: 1.5 },
                  { label: '+100% (2x)', mult: 2.0 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setTargetPriceInput((selectedHolding.marketPrice * preset.mult).toFixed(2))
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-num font-medium bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Downside Price */}
            <div className="space-y-2">
              <label
                htmlFor="downside-target-input"
                className="block text-xs font-medium text-rose-400"
              >
                ราคาจำลองขาลง (Downside Price $)
              </label>
              <input
                id="downside-target-input"
                type="number"
                step="any"
                min="0"
                value={downsidePriceInput}
                onChange={(e) => setDownsidePriceInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num font-semibold text-white focus:outline-none focus:border-rose-500"
              />
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: '-10%', mult: 0.9 },
                  { label: '-20%', mult: 0.8 },
                  { label: '-30%', mult: 0.7 },
                  { label: '-50%', mult: 0.5 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setDownsidePriceInput((selectedHolding.marketPrice * preset.mult).toFixed(2))
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-num font-medium bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Panel: Upside & Downside Scenario Boxes */}
          <div className="lg:col-span-7 space-y-5">
            {/* Upside Box (Emerald Theme) */}
            <div className="bg-[#131926] border border-emerald-500/30 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-semibold text-emerald-400 font-num">
                  กรณีราคาขึ้นไปที่ {formatCurrency(upsideDownsideCalc.upside.scenarioPrice)}
                </h3>
                <span className="px-2.5 py-1 rounded-full text-xs font-num font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                  {formatPercent(upsideDownsideCalc.upside.pctFromCurrent, true)} จากราคาปัจจุบัน
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. P&L vs Avg Cost */}
                <div className="p-4 rounded-xl bg-[#0B0F19] border border-slate-800/90 space-y-1">
                  <div className="text-xs text-slate-400">กำไร/ขาดทุน เทียบทุนเฉลี่ย</div>
                  <div
                    className={`text-lg sm:text-xl font-bold font-num ${
                      upsideDownsideCalc.upside.pnlVsAvgCost >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(upsideDownsideCalc.upside.pnlVsAvgCost, true)}
                  </div>
                  <div
                    className={`text-xs font-num font-medium ${
                      upsideDownsideCalc.upside.pnlPctVsAvgCost >= 0
                        ? 'text-emerald-400/90'
                        : 'text-rose-400/90'
                    }`}
                  >
                    {formatPercent(upsideDownsideCalc.upside.pnlPctVsAvgCost, true)}
                  </div>
                </div>

                {/* 2. Stock Value */}
                <div className="p-4 rounded-xl bg-[#0B0F19] border border-slate-800/90 space-y-1">
                  <div className="text-xs text-slate-400">มูลค่าหุ้นตัวนี้ที่จะได้</div>
                  <div className="text-lg sm:text-xl font-bold font-num text-white">
                    {formatCurrency(upsideDownsideCalc.upside.newStockValue)}
                  </div>
                  <div className="text-xs font-num text-slate-400">
                    เพิ่มจากวันนี้: {formatCurrency(upsideDownsideCalc.upside.diffFromToday, true)}
                  </div>
                </div>

                {/* 3. New Total Portfolio Value */}
                <div className="p-4 rounded-xl bg-[#0B0F19] border border-slate-800/90 space-y-1">
                  <div className="text-xs text-slate-400">มูลค่าพอร์ตรวมใหม่</div>
                  <div className="text-lg sm:text-xl font-bold font-num text-white">
                    {formatCurrency(upsideDownsideCalc.upside.newPortfolioValue)}
                  </div>
                  <div className="text-xs font-num text-emerald-400">
                    กำไรพอร์ตรวม:{' '}
                    {formatPercent(upsideDownsideCalc.upside.newPortfolioReturnPct, true)}
                  </div>
                </div>
              </div>
            </div>

            {/* Downside Box (Rose Theme) */}
            <div className="bg-[#131926] border border-rose-500/30 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-semibold text-rose-400 font-num">
                  กรณีราคาร่วงลงไปที่ {formatCurrency(upsideDownsideCalc.downside.scenarioPrice)}
                </h3>
                <span className="px-2.5 py-1 rounded-full text-xs font-num font-medium bg-rose-500/15 border border-rose-500/30 text-rose-400">
                  {formatPercent(upsideDownsideCalc.downside.pctFromCurrent, true)} จากราคาปัจจุบัน
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. Loss/Profit vs Avg Cost */}
                <div className="p-4 rounded-xl bg-[#0B0F19] border border-slate-800/90 space-y-1">
                  <div className="text-xs text-slate-400">ขาดทุน/กำไร เทียบทุนเฉลี่ย</div>
                  <div
                    className={`text-lg sm:text-xl font-bold font-num ${
                      upsideDownsideCalc.downside.pnlVsAvgCost >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(upsideDownsideCalc.downside.pnlVsAvgCost, true)}
                  </div>
                  <div
                    className={`text-xs font-num font-medium ${
                      upsideDownsideCalc.downside.pnlPctVsAvgCost >= 0
                        ? 'text-emerald-400/90'
                        : 'text-rose-400/90'
                    }`}
                  >
                    {formatPercent(upsideDownsideCalc.downside.pnlPctVsAvgCost, true)}
                  </div>
                </div>

                {/* 2. Remaining Stock Value */}
                <div className="p-4 rounded-xl bg-[#0B0F19] border border-slate-800/90 space-y-1">
                  <div className="text-xs text-slate-400">มูลค่าหุ้นตัวนี้ที่จะเหลือ</div>
                  <div className="text-lg sm:text-xl font-bold font-num text-white">
                    {formatCurrency(upsideDownsideCalc.downside.newStockValue)}
                  </div>
                  <div className="text-xs font-num text-slate-400">
                    เทียบวันนี้: {formatCurrency(upsideDownsideCalc.downside.diffFromToday, true)}
                  </div>
                </div>

                {/* 3. New Total Portfolio Value */}
                <div className="p-4 rounded-xl bg-[#0B0F19] border border-slate-800/90 space-y-1">
                  <div className="text-xs text-slate-400">มูลค่าพอร์ตรวมใหม่</div>
                  <div className="text-lg sm:text-xl font-bold font-num text-white">
                    {formatCurrency(upsideDownsideCalc.downside.newPortfolioValue)}
                  </div>
                  <div
                    className={`text-xs font-num ${
                      upsideDownsideCalc.downside.newPortfolioReturnPct >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    ผลตอบแทนพอร์ต:{' '}
                    {formatPercent(upsideDownsideCalc.downside.newPortfolioReturnPct, true)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : dcaCalc ? (
        /* ================= SUB-TAB (B): DCA AVERAGING ================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: DCA Inputs */}
          <div className="lg:col-span-5 bg-[#131926] border border-slate-800/90 rounded-2xl p-5 space-y-5">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-white">
                คำนวณต้นทุนเฉลี่ยหุ้นล่วงหน้า
              </h2>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                จำลองการเติมเงินลงทุนเพิ่มจากหุ้นที่คุณถืออยู่จริง เพื่อดูต้นทุนเฉลี่ยใหม่และสัดส่วนพอร์ต
              </p>
            </div>

            {renderStockSelectorAndInfo(false)}

            {/* Investment Amount */}
            <div className="space-y-2">
              <label
                htmlFor="dca-invest-input"
                className="block text-xs font-medium text-slate-300"
              >
                เงินลงทุนที่จะเติมเข้าไป ($ USD)
              </label>
              <input
                id="dca-invest-input"
                type="number"
                step="any"
                min="0"
                value={investAmountInput}
                onChange={(e) => setInvestAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num font-semibold text-white focus:outline-none focus:border-blue-500"
              />
              <div className="flex flex-wrap items-center gap-2">
                {[100, 250, 500, 1000, 2000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setInvestAmountInput(String(amt))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-num font-medium border transition-colors cursor-pointer ${
                      Number(investAmountInput) === amt
                        ? 'bg-blue-600/20 border-blue-500/50 text-blue-300'
                        : 'bg-[#0B0F19] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    ${amt.toLocaleString('en-US')}
                  </button>
                ))}
              </div>
            </div>

            {/* Expected Buy Price & Fee */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-2">
                <label
                  htmlFor="dca-price-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  ราคาที่คาดว่าจะซื้อ ($)
                </label>
                <input
                  id="dca-price-input"
                  type="number"
                  step="any"
                  min="0.0001"
                  value={dcaBuyPriceInput}
                  onChange={(e) => setDcaBuyPriceInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num font-semibold text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="dca-fee-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  ค่าธรรมเนียม ($)
                </label>
                <input
                  id="dca-fee-input"
                  type="number"
                  step="any"
                  min="0"
                  value={dcaFeeInput}
                  onChange={(e) => setDcaFeeInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 text-sm font-num font-semibold text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Buy Price Presets */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { label: '-15%', mult: 0.85, tone: 'emerald' },
                { label: '-10%', mult: 0.9, tone: 'emerald' },
                { label: '-5%', mult: 0.95, tone: 'emerald' },
                { label: 'ราคาปัจจุบัน', mult: 1.0, tone: 'neutral' },
                { label: '+5%', mult: 1.05, tone: 'amber' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setDcaBuyPriceInput((selectedHolding.marketPrice * preset.mult).toFixed(2))
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-num font-medium border transition-colors cursor-pointer ${
                    preset.tone === 'emerald'
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/20'
                      : preset.tone === 'amber'
                        ? 'bg-amber-500/10 border-amber-500/25 text-amber-400 hover:bg-amber-500/20'
                        : 'bg-[#0B0F19] border-slate-700 text-slate-200 hover:border-slate-600'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Panel: 4 Result Cards + Sensitivity Comparison Table */}
          <div className="lg:col-span-7 space-y-5">
            {/* 4 Result Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* 1. New Average Cost */}
              <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 space-y-1">
                <div className="text-xs text-slate-400">ค่าเฉลี่ยใหม่ที่ได้</div>
                <div className="text-xl font-bold font-num text-white">
                  {formatCurrency(dcaCalc.newAvgCost)}
                </div>
                <div className="text-xs font-num font-medium text-amber-400 leading-snug">
                  {formatCurrency(dcaCalc.avgDiffDollar, true)} (
                  {formatPercent(dcaCalc.avgDiffPct, true)})
                </div>
              </div>

              {/* 2. Added Shares */}
              <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 space-y-1">
                <div className="text-xs text-slate-400">หุ้นที่จะได้เพิ่ม</div>
                <div className="text-xl font-bold font-num text-sky-400">
                  +{formatShares(dcaCalc.addedShares)}
                </div>
                <div className="text-xs text-slate-400">หุ้น (Shares)</div>
              </div>

              {/* 3. New Total Shares */}
              <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 space-y-1">
                <div className="text-xs text-slate-400">จำนวนหุ้นรวมใหม่</div>
                <div className="text-xl font-bold font-num text-white">
                  {formatShares(dcaCalc.newTotalShares)}
                </div>
                <div className="text-xs font-num text-slate-400">
                  ทุนรวม: {formatCurrency(dcaCalc.newTotalCost)}
                </div>
              </div>

              {/* 4. New Portfolio Allocation */}
              <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 space-y-1">
                <div className="text-xs text-slate-400">สัดส่วนใหม่ในพอร์ต</div>
                <div className="text-xl font-bold font-num text-emerald-400">
                  {dcaCalc.newAllocationPct.toFixed(2)}%
                </div>
                <div className="text-xs font-num text-slate-400">
                  เดิม: {dcaCalc.oldAllocationPct.toFixed(2)}%
                </div>
              </div>
            </div>

            {/* Comparison Table across price levels */}
            <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5">
              <div className="pb-3.5 border-b border-slate-800/70">
                <h3 className="text-sm sm:text-base font-semibold text-white">
                  ตารางเปรียบเทียบค่าเฉลี่ยใหม่ในแต่ละระดับราคาเข้าซื้อ
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  คำนวณจากเงินลงทุนที่กรอกไว้เทียบกับส่วนลด/ส่วนเพิ่มจากราคาตลาดปัจจุบัน
                </p>
              </div>

              <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5">
                <table className="w-full min-w-[600px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/70 text-[12px] text-slate-400 font-medium">
                      <th className="py-3 pr-3 font-medium">ระดับราคา</th>
                      <th className="py-3 px-2.5 text-right font-medium">ราคาซื้อ ($)</th>
                      <th className="py-3 px-2.5 text-right font-medium">หุ้นที่ได้เพิ่ม</th>
                      <th className="py-3 px-2.5 text-right font-medium">หุ้นรวมใหม่</th>
                      <th className="py-3 px-2.5 text-right font-medium">ค่าเฉลี่ยใหม่</th>
                      <th className="py-3 pl-2.5 text-right font-medium">เทียบทุนเดิม</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {dcaCalc.levelRows.map((row) => {
                      const lowersCost = row.diffPct <= 0;
                      return (
                        <tr
                          key={row.label}
                          className="hover:bg-slate-800/25 transition-colors"
                        >
                          <td className="py-3.5 pr-3 text-xs sm:text-[13px] text-slate-200 font-medium">
                            {row.label}
                          </td>
                          <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-slate-200">
                            {formatCurrency(row.price)}
                          </td>
                          <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-sky-400 font-medium">
                            +{formatShares(row.addedShares)}
                          </td>
                          <td className="py-3.5 px-2.5 text-right font-num text-[13px] text-slate-200">
                            {formatShares(row.totalShares)}
                          </td>
                          <td className="py-3.5 px-2.5 text-right font-num text-[13px] font-semibold text-white">
                            {formatCurrency(row.newAvgCost)}
                          </td>
                          <td
                            className={`py-3.5 pl-2.5 text-right font-num text-[13px] font-medium ${
                              lowersCost ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {formatPercent(row.diffPct, true)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
