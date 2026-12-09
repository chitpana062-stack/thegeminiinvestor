import { TransactionType } from '../types/portfolio';

export function formatCurrency(value: number, showPlus = false): string {
  if (!Number.isFinite(value)) return '$0.00';
  const absFormatted = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value < 0) return `-$${absFormatted}`;
  if (showPlus && value > 0) return `+$${absFormatted}`;
  if (showPlus && value === 0) return `+$0.00`;
  return `$${absFormatted}`;
}

export function formatPercent(value: number, showPlus = true): string {
  if (!Number.isFinite(value)) return '0.00%';
  const absFormatted = Math.abs(value).toFixed(2);
  if (value < 0) return `-${absFormatted}%`;
  if (showPlus && value > 0) return `+${absFormatted}%`;
  if (showPlus && value === 0) return `+0.00%`;
  return `${absFormatted}%`;
}

export function formatShares(value: number): string {
  if (!Number.isFinite(value)) return '0.0000';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

export function formatTimeHHMMSS(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function generateAutoNote(
  type: TransactionType,
  ticker: string,
  shares: number,
  price: number
): string {
  const action = type === 'BUY' ? 'ซื้อหุ้น' : 'ขายหุ้น';
  const sharesText = Number(shares.toFixed(6)).toString();
  const priceText = price.toFixed(2);
  return `${action} ${ticker.toUpperCase()} จำนวน ${sharesText} หุ้น ที่ราคา ${priceText} USD`;
}

export function formatCompactFinancial(value: number | null | undefined, unit?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  const lowerUnit = (unit || '').toLowerCase();
  if (lowerUnit.includes('shares') && lowerUnit.includes('usd')) {
    return `${sign}$${abs.toFixed(2)}`;
  }
  if (lowerUnit === 'shares') {
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(2)}K`;
    return `${sign}${abs.toLocaleString('en-US')}`;
  }

  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(2)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}
