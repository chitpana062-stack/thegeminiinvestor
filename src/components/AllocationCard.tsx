import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Holding } from '../types/portfolio';
import { formatCurrency } from '../utils/format';

interface AllocationCardProps {
  holdings: Holding[];
  isLoading: boolean;
}

interface ChartDatum {
  name: string;
  value: number;
  allocationPercent: number;
  color: string;
}

export const AllocationCard: React.FC<AllocationCardProps> = ({ holdings, isLoading }) => {
  const chartData: ChartDatum[] = holdings.map((h) => ({
    name: h.ticker,
    value: h.marketValue,
    allocationPercent: h.allocationPercent,
    color: h.color,
  }));

  return (
    <div className="bg-[#131926] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col h-full">
      <div>
        <h2 className="text-base sm:text-lg font-semibold text-white">สัดส่วนหุ้นในพอร์ต</h2>
        <p className="mt-0.5 text-xs text-slate-400">
          แสดงสัดส่วนการถือครองปัจจุบันของหุ้นแต่ละตัว
        </p>
      </div>

      {isLoading ? (
        <div className="flex-1 flex flex-col items-center justify-center py-8 gap-6">
          <div className="w-40 h-40 rounded-full border-[18px] border-slate-800 animate-pulse" />
          <div className="w-full space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-4 w-full bg-slate-800 rounded animate-pulse" />
                <div className="h-1.5 w-full bg-slate-800/70 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      ) : holdings.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-12 text-xs text-slate-500">
          ยังไม่มีข้อมูลสัดส่วนพอร์ต
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between mt-3">
          {/* Donut Chart */}
          <div className="w-full h-[195px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const d = payload[0].payload as ChartDatum;
                    return (
                      <div className="bg-[#0B0F19] border border-slate-700 rounded-xl px-3 py-2 shadow-xl text-xs">
                        <div className="flex items-center gap-2 font-semibold text-white">
                          <span
                            className="w-2.5 h-2.5 rounded-sm inline-block"
                            style={{ backgroundColor: d.color }}
                          />
                          <span>{d.name}</span>
                        </div>
                        <div className="mt-1 font-num text-slate-300">
                          {d.allocationPercent.toFixed(2)}% · {formatCurrency(d.value)}
                        </div>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Horizontal Legend */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pb-4 border-b border-slate-800/70">
            {holdings.map((h) => (
              <div key={h.ticker} className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: h.color }}
                />
                <span className="font-medium">{h.ticker}</span>
              </div>
            ))}
          </div>

          {/* Breakdown Rows with Progress Bars */}
          <div className="mt-4 space-y-3.5">
            {holdings.map((h) => (
              <div key={h.ticker} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-100">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: h.color }}
                    />
                    <span>{h.ticker}</span>
                  </div>
                  <div className="font-num text-slate-200">
                    <span>{h.allocationPercent.toFixed(2)}%</span>
                    <span className="text-slate-500 mx-1.5">·</span>
                    <span className="text-slate-300">{formatCurrency(h.marketValue)}</span>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(2, h.allocationPercent))}%`,
                      backgroundColor: h.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
