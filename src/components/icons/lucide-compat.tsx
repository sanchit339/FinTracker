// Lunicons-backed replacements for the Lucide icons FinTrack used before.
//
// Every glyph here comes from the free Lunicons collection (https://lunicons.app),
// added with `npx lunicons-cli add <name> --style outline`. The exports keep the
// old Lucide names so call sites only needed an import-path change.
//
// A few Lucide icons have no free Lunicons equivalent (the exact ones are part of
// the paid set). Those are derived from free Lunicons glyphs only:
//   ArrowDownLeft  - free arrow-down, rotated 45deg counter-clockwise
//   ArrowUpRight   - free arrow-up, rotated 45deg clockwise
//   TrendingDown   - free trending-up, mirrored vertically
//   ArrowUpDown    - free arrow-up + arrow-down, scaled and placed side by side
//   Loader2        - free refresh (circular arrow), used with animate-spin
// and these use the closest free Lunicons icon:
//   ArrowLeftRight -> list, BrainCircuit -> cpu, Landmark -> building,
//   LayoutDashboard -> home, PanelLeft -> menu, CalendarRange -> calendar,
//   Unplug -> power
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

// Exact free Lunicons matches, re-exported under the names the app already uses.
export { AlertTriangleIcon as AlertTriangle } from './AlertTriangleIcon';
export { ArrowLeftIcon as ArrowLeft } from './ArrowLeftIcon';
export { ArrowRightIcon as ArrowRight } from './ArrowRightIcon';
export { CheckIcon as Check } from './CheckIcon';
export { ChevronDownIcon as ChevronDown } from './ChevronDownIcon';
export { ChevronLeftIcon as ChevronLeft } from './ChevronLeftIcon';
export { ChevronRightIcon as ChevronRight } from './ChevronRightIcon';
export { ChevronUpIcon as ChevronUp } from './ChevronUpIcon';
export { FilterIcon as Filter } from './FilterIcon';
export { LightbulbIcon as Lightbulb } from './LightbulbIcon';
export { LogOutIcon as LogOut } from './LogOutIcon';
export { MailIcon as Mail } from './MailIcon';
export { MenuIcon as Menu } from './MenuIcon';
export { MoonIcon as Moon } from './MoonIcon';
export { PlayIcon as Play } from './PlayIcon';
export { SearchIcon as Search } from './SearchIcon';
export { SettingsIcon as Settings } from './SettingsIcon';
export { ShieldCheckIcon as ShieldCheck } from './ShieldCheckIcon';
export { SparklesIcon as Sparkles } from './SparklesIcon';
export { SunIcon as Sun } from './SunIcon';
export { WalletIcon as Wallet } from './WalletIcon';
export { XIcon as X } from './XIcon';

// Free Lunicons matches with a slightly different Lunicons name.
export { BarChartIcon as BarChart3 } from './BarChartIcon';
export { CheckCircleIcon as CheckCircle2 } from './CheckCircleIcon';
export { RefreshIcon as RefreshCw } from './RefreshIcon';
export { TrashIcon as Trash2 } from './TrashIcon';
export { TrendingUpIcon as TrendingUp } from './TrendingUpIcon';

// Closest free Lunicons icon.
export { ListIcon as ArrowLeftRight } from './ListIcon';
export { CpuIcon as BrainCircuit } from './CpuIcon';
export { BuildingIcon as Landmark } from './BuildingIcon';
export { HomeIcon as LayoutDashboard } from './HomeIcon';
export { MenuIcon as PanelLeft } from './MenuIcon';
export { CalendarIcon as CalendarRange } from './CalendarIcon';
export { PowerIcon as Unplug } from './PowerIcon';

// Spinner: the free refresh glyph reads as a circular loader while spinning.
export { RefreshIcon as Loader2 } from './RefreshIcon';

// Derived from free Lunicons glyphs (see header comment). Each one inlines the
// free glyph's own paths inside the same <svg> wrapper the CLI generates, with
// an SVG transform (or a second copy) applied.
const svgBase = {
  width: 24,
  height: 24,
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

export function ArrowDownLeft(props: IconProps) {
  return (
    <svg {...svgBase} {...props}>
      <g transform="rotate(-45 12 12)">
        <path d="M12 4V20" />
        <path d="M18 14L12 20L6 14" />
      </g>
    </svg>
  );
}

export function ArrowUpRight(props: IconProps) {
  return (
    <svg {...svgBase} {...props}>
      <g transform="rotate(45 12 12)">
        <path d="M12 20V4" />
        <path d="M6 10L12 4L18 10" />
      </g>
    </svg>
  );
}

export function TrendingDown(props: IconProps) {
  return (
    <svg {...svgBase} {...props}>
      <g transform="translate(0 24) scale(1 -1)">
        <path d="M3 17L7.59 12.41A2 2 0 0 1 10.41 12.41L11.59 13.59A2 2 0 0 0 14.41 13.59L21 7" />
        <path d="M16 7H20A1 1 0 0 1 21 8V12" />
      </g>
    </svg>
  );
}

export function ArrowUpDown(props: IconProps) {
  return (
    <svg {...svgBase} {...props}>
      <g transform="translate(7 12) scale(0.62) translate(-12 -12)" strokeWidth="3.2">
        <path d="M12 20V4" />
        <path d="M6 10L12 4L18 10" />
      </g>
      <g transform="translate(17 12) scale(0.62) translate(-12 -12)" strokeWidth="3.2">
        <path d="M12 4V20" />
        <path d="M18 14L12 20L6 14" />
      </g>
    </svg>
  );
}
