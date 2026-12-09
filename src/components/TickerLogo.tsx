import React, { useEffect, useState } from 'react';
import { extractDomainFromUrl } from '../services/finnhub';

interface TickerLogoProps {
  ticker: string;
  logoUrl?: string;
  domain?: string;
  website?: string;
  size?: 'sm' | 'md' | 'lg';
  accentColor?: string;
}

export const TickerLogo: React.FC<TickerLogoProps> = ({
  ticker,
  domain,
  website,
  size = 'md',
  accentColor,
}) => {
  const cleanTicker = ticker.toUpperCase().trim();
  const resolvedDomain = (domain || extractDomainFromUrl(website) || '').trim();

  // stage 0: Financial Modeling Prep
  // stage 1: Google S2 Favicon
  // stage 2: 1-2 initials inside colored circle
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setStage(0);
  }, [cleanTicker, resolvedDomain]);

  const sizeClasses =
    size === 'sm'
      ? 'w-7 h-7 rounded-md'
      : size === 'lg'
        ? 'w-11 h-11 rounded-xl'
        : 'w-9 h-9 rounded-lg';

  const circleClasses =
    size === 'sm'
      ? 'w-5 h-5 text-[9px]'
      : size === 'lg'
        ? 'w-8 h-8 text-xs'
        : 'w-6.5 h-6.5 text-[10px]';

  const initials = cleanTicker.slice(0, 2);
  const circleColor = accentColor || '#3B82F6';

  const handleImageError = () => {
    if (stage === 0 && resolvedDomain) {
      setStage(1);
    } else {
      setStage(2);
    }
  };

  if (stage === 0) {
    return (
      <div
        className={`${sizeClasses} shrink-0 bg-white p-1 flex items-center justify-center overflow-hidden border border-slate-200/80 shadow-xs`}
      >
        <img
          src={`https://financialmodelingprep.com/image-stock/${encodeURIComponent(cleanTicker)}.png`}
          alt={`${cleanTicker} logo`}
          referrerPolicy="no-referrer"
          onError={handleImageError}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  if (stage === 1 && resolvedDomain) {
    return (
      <div
        className={`${sizeClasses} shrink-0 bg-white p-1 flex items-center justify-center overflow-hidden border border-slate-200/80 shadow-xs`}
      >
        <img
          src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(resolvedDomain)}&sz=128`}
          alt={`${cleanTicker} logo`}
          referrerPolicy="no-referrer"
          onError={() => setStage(2)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClasses} shrink-0 bg-white flex items-center justify-center overflow-hidden border border-slate-200/80 shadow-xs select-none`}
      aria-label={`${cleanTicker} icon`}
    >
      <div
        className={`${circleClasses} rounded-full flex items-center justify-center font-num font-bold text-white leading-none`}
        style={{ backgroundColor: circleColor }}
      >
        {initials}
      </div>
    </div>
  );
};
