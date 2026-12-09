import React from 'react';
import { PlusCircle, ScanLine } from 'lucide-react';
import { MainTab } from '../types/portfolio';

interface HeaderProps {
  activeTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  onOpenScanSlip: () => void;
  onOpenTradeModal: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  onOpenScanSlip,
  onOpenTradeModal,
}) => {
  const tabs: { id: MainTab; label: string }[] = [
    { id: 'overview', label: 'ภาพรวมพอร์ต' },
    { id: 'benchmark', label: 'เทียบผลตอบแทน S&P500 NASDAQ100' },
    { id: 'calculator', label: 'คำนวณผลตอบแทนและค่าเฉลี่ย' },
  ];

  return (
    <header className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 pt-4 pb-2">
      {/* Top Row: Brand left, Actions right */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <div className="flex items-center gap-3 shrink-0">
          {/* Custom SVG Piggy/Gemini Investor Emblem */}
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#231B2E] via-[#1C233B] to-[#0F172A] border border-slate-700/80 flex items-center justify-center shadow-sm">
            <svg
              viewBox="0 0 36 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-7 h-7"
              aria-hidden="true"
            >
              <circle cx="18" cy="18" r="14" fill="#F43F5E" fillOpacity="0.18" />
              <path
                d="M11 19.5C11 14.8056 14.5817 11 19 11C23.4183 11 27 14.8056 27 19.5C27 23.2 24.5 26 21.5 26.8V28.5H19V27H16.5V28.5H14V26.2C12.1 25 11 22.5 11 19.5Z"
                fill="#FB7185"
              />
              <path
                d="M27 17.5C28.3807 17.5 29.5 18.6193 29.5 20C29.5 21.3807 28.3807 22.5 27 22.5V17.5Z"
                fill="#FDA4AF"
              />
              <path
                d="M16 10.5L18.5 7.5L21 10.5"
                stroke="#FBBF24"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="22.5" cy="17" r="1.3" fill="#0F172A" />
              <path
                d="M15.5 14.5H21.5"
                stroke="#FDE047"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap">
            TheGeminiinvestor
          </h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onOpenScanSlip}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <ScanLine className="w-4 h-4 shrink-0" />
            <span>สแกนสลิป (AI)</span>
          </button>

          <button
            type="button"
            onClick={onOpenTradeModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] shadow-sm shadow-blue-950/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>บันทึกซื้อ/ขาย</span>
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <nav
        aria-label="เมนูหลัก"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#131926] border border-slate-800/90">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
};
