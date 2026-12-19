import { cn } from '@/lib/utils';

// Soft tinted monograms stand in for merchant logos. The tint is picked from the
// name, so the same merchant always gets the same colour across pages.
const TINTS = [
  'bg-[#e8efff] text-[#3150c9] dark:bg-[#1c2440] dark:text-[#9fb2ff]',
  'bg-[#fff0e6] text-[#b4531c] dark:bg-[#3a2517] dark:text-[#ffb489]',
  'bg-[#e9f8ef] text-[#0b7a3e] dark:bg-[#15301f] dark:text-[#7fdea8]',
  'bg-[#f6ecff] text-[#7a3cc4] dark:bg-[#2c1f3d] dark:text-[#cfa8ff]',
  'bg-[#fff6dc] text-[#94650a] dark:bg-[#352a12] dark:text-[#f4cf72]',
  'bg-[#ffeaee] text-[#b4233f] dark:bg-[#3a1820] dark:text-[#ff9fb2]',
  'bg-[#e5f6f8] text-[#0f6d7c] dark:bg-[#132f35] dark:text-[#7fd6e3]',
];

const NOISE = /^(upi|neft|imps|rtgs|pos|ach|nach|ecs|to|by|trf|transfer|payment|paid|from|vpa|ref|txn)$/i;

function hash(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function merchantInitials(name: string): string {
  const words = (name || '')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !NOISE.test(w));
  if (words.length === 0) return '₹';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

interface MerchantAvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function MerchantAvatar({ name, size = 'md', className }: MerchantAvatarProps) {
  const initials = merchantInitials(name);
  const tint = TINTS[hash(initials) % TINTS.length];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-display font-bold',
        size === 'sm' && 'h-8 w-8 text-[11px]',
        size === 'md' && 'h-10 w-10 text-xs',
        size === 'lg' && 'h-14 w-14 text-base',
        tint,
        className
      )}
    >
      {initials}
    </span>
  );
}

export default MerchantAvatar;
