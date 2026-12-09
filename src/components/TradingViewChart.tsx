import React, { useEffect, useRef } from 'react';

interface TradingViewChartProps {
  ticker: string;
}

export const TradingViewChart: React.FC<TradingViewChartProps> = ({ ticker }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.height = '100%';
    widgetDiv.style.width = '100%';

    const script = document.createElement('script');
    script.src =
      'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: ticker.toUpperCase().trim(),
      interval: 'D',
      timezone: 'America/New_York',
      theme: 'dark',
      style: '1',
      locale: 'th_TH',
      hide_side_toolbar: false,
      allow_symbol_change: true,
      calendar: false,
      studies: ['STD;RSI', 'STD;MACD'],
      backgroundColor: '#0E131F',
      gridColor: 'rgba(30, 41, 59, 0.5)',
      support_host: 'https://www.tradingview.com',
    });

    container.appendChild(widgetDiv);
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [ticker]);

  return (
    <section
      aria-label={`กราฟราคาหุ้น ${ticker} จาก TradingView`}
      className="bg-[#131926] border border-slate-800/90 rounded-2xl overflow-hidden"
    >
      <div
        ref={containerRef}
        className="tradingview-widget-container w-full h-[460px] sm:h-[560px]"
      />
    </section>
  );
};
