export function formatINR(amount: number | string | null | undefined, options?: { showSign?: boolean; compact?: boolean }): string {
  const num = typeof amount === 'string' ? parseFloat(amount) || 0 : amount || 0;
  const abs = Math.abs(num);

  if (options?.compact) {
    const sign = num < 0 ? '-' : options?.showSign && num > 0 ? '+' : '';
    if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(1)}Cr`;
    if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
    if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(1)}k`;
    return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
  }

  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });

  if (num < 0) return `-₹${formatted}`;
  if (options?.showSign && num > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatShortDate(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimeAgo(date: Date | null): string {
  if (!date) return 'Never synced';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatISTDateTime(dateString: string): string {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}
