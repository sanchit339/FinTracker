import { cn } from '@/lib/utils';

interface AmountProps {
  value: number | string | null | undefined;
  /** Prefix a + for positive values (used for money coming in). */
  showSign?: boolean;
  /** Hide paise. Large hero figures read cleaner as whole rupees. */
  whole?: boolean;
  className?: string;
}

// A money figure in the display face: the rupee sign and paise sit smaller and
// muted so the eye lands on the whole-rupee number first.
export function Amount({ value, showSign, whole, className }: AmountProps) {
  const num = typeof value === 'string' ? parseFloat(value) || 0 : value || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '−' : showSign && num > 0 ? '+' : '';
  const rupees = Math.floor(abs).toLocaleString('en-IN');
  const paise = Math.round((abs % 1) * 100);

  return (
    <span className={cn('money inline-flex items-baseline whitespace-nowrap', className)}>
      {sign && <span>{sign}</span>}
      <span className="mr-[0.08em] text-[0.7em] font-semibold opacity-60">₹</span>
      <span>{rupees}</span>
      {!whole && paise > 0 && (
        <span className="text-[0.7em] font-semibold opacity-50">.{String(paise).padStart(2, '0')}</span>
      )}
    </span>
  );
}

export default Amount;
