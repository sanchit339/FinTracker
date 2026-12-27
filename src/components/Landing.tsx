import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  LayoutDashboard,
  LogOut,
  Mail,
  Moon,
  PanelLeft,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  TrendingUp,
  Wallet,
} from '@/components/icons/lucide-compat';
import { CloudShader } from '@/components/ui/cloud-shader';

type BoardId = 'overview' | 'ledger' | 'analytics' | 'insights' | 'sync';

const BOARDS: { id: BoardId; label: string; caption: string }[] = [
  {
    id: 'overview',
    label: 'Overview',
    caption: 'Balance, this month’s income, spend, and investments on one screen.',
  },
  {
    id: 'ledger',
    label: 'Transactions',
    caption: 'Filter by type, date range, and category. Totals follow the filter.',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    caption: 'Fixed costs against everything else, plus where the month went.',
  },
  {
    id: 'insights',
    label: 'Insights',
    caption: 'Patterns from this month’s bank alerts, without opening a spreadsheet.',
  },
  {
    id: 'sync',
    label: 'Gmail sync',
    caption: 'HDFC and AU alerts land as debits, credits, and investments.',
  },
];

const ROTATE_MS = 7000;

const NAV = [
  { id: 'overview' as const, label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ledger' as const, label: 'Transactions', icon: ArrowLeftRight },
  { id: 'analytics' as const, label: 'Analytics', icon: BarChart3 },
  { id: 'insights' as const, label: 'Insights', icon: BrainCircuit },
  { id: 'sync' as const, label: 'Settings', icon: SettingsIcon },
];

const SAMPLE_ACTIVITY = [
  { name: 'Payment to swiggy@okhdfcbank', meta: 'HDFC Bank · 2 Dec 2026', amount: '−₹486' },
  { name: 'Payment from Northwind Labs', meta: 'HDFC Bank · 1 Dec 2026', amount: '+₹1,12,400', credit: true },
  { name: 'Metro ticket', meta: 'AU Bank · 2 Dec 2026', amount: '−₹13' },
  { name: 'Payment to bses@okaxis', meta: 'HDFC Bank · 30 Nov 2026', amount: '−₹2,140' },
  { name: 'Payment to irctc@sbi', meta: 'HDFC Bank · 29 Nov 2026', amount: '−₹19.40' },
  { name: 'Payment from Contoso India Pvt Ltd', meta: 'HDFC Bank · 28 Nov 2026', amount: '+₹48,200', credit: true },
  { name: 'Payment to bigbasket@icici', meta: 'HDFC Bank · 28 Nov 2026', amount: '−₹1,286' },
  { name: 'UPI to merchant@aubank', meta: 'AU Bank · 27 Nov 2026', amount: '−₹320' },
];

function Landing() {
  const [active, setActive] = useState<BoardId>('overview');
  const [visitors, setVisitors] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/visitors', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.visitors === 'number') setVisitors(d.visitors);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActive((current) => {
        const index = BOARDS.findIndex((board) => board.id === current);
        return BOARDS[(index + 1) % BOARDS.length].id;
      });
    }, ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  const caption = BOARDS.find((board) => board.id === active)?.caption;

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden">
      <CloudShader
        className="absolute inset-0 h-full w-full"
        skyTopColor="#3876ba"
        skyBottomColor="#8cbfe8"
        cloudColor="#fbf8f2"
      />

      <nav className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-brand shadow-sm">
            <Wallet className="h-4 w-4" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-white drop-shadow-sm">
            FinTrack
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="text-sm font-medium text-white/90 drop-shadow-sm transition hover:text-white"
          >
            Sign in
          </Link>
          <Link
            to="/login?mode=register"
            className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-brand shadow-md transition hover:bg-white/90"
          >
            Get started
          </Link>
        </div>
      </nav>

      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
            <span>Personal board for bank mail</span>
            {visitors !== null && (
              <span className="tabular-nums border-l border-white/40 pl-2">
                {visitors.toLocaleString()} visitors
              </span>
            )}
          </p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-white drop-shadow-md sm:text-6xl leading-[1.08]">
            See the month
            <br className="hidden sm:block" /> before you open the bank
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-white/95 drop-shadow-sm sm:text-lg">
            FinTrack reads HDFC and AU alerts from your Gmail, files each rupee,
            and puts balance, spend, and categories on one board.
          </p>

          <div className="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-semibold text-brand shadow-lg transition hover:-translate-y-0.5 hover:bg-white/95 sm:w-auto"
            >
              Open Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login?mode=register"
              className="inline-flex w-full items-center justify-center rounded-full border border-white/50 bg-white/15 px-7 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25 sm:w-auto"
            >
              Create account
            </Link>
          </div>
        </div>

        <div className="mx-auto mt-8 flex max-w-3xl gap-2 overflow-x-auto pb-1 md:mt-10 md:justify-center">
          {BOARDS.map((board) => {
            const selected = board.id === active;
            return (
              <button
                key={board.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setActive(board.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                  selected
                    ? 'bg-white text-brand shadow-md'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {board.label}
              </button>
            );
          })}
        </div>

        <div className="mx-auto mt-4 max-w-6xl">
          <div className="rounded-2xl border border-white/30 bg-white/20 p-2 shadow-2xl backdrop-blur-md md:rounded-[2rem] md:p-3">
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 shadow-lg md:rounded-3xl">
              <div className="flex min-h-[560px] items-stretch pb-3">
                <aside className="hidden w-[200px] shrink-0 flex-col border-r border-zinc-200 bg-white sm:flex lg:w-[220px]">
                  <div className="flex items-center gap-2 px-4 py-5">
                    <span className="flex min-w-0 items-center gap-2 font-semibold">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
                        <Wallet className="h-4 w-4" />
                      </span>
                      <span className="truncate text-sm">FinTrack</span>
                    </span>
                    <span className="ml-auto p-1 text-zinc-400" aria-hidden>
                      <PanelLeft className="h-4 w-4" />
                    </span>
                  </div>
                  <nav className="flex-1 space-y-1 px-3">
                    {NAV.map((item) => {
                      const on = item.id === active;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActive(item.id)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium ${
                            on
                              ? 'bg-brand text-white'
                              : 'text-zinc-500 hover:bg-brand-7/25 hover:text-brand'
                          }`}
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                  <div className="space-y-1 border-t border-zinc-200 p-3">
                    <div className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-500">
                      <Moon className="h-4 w-4 shrink-0" />
                      Dark Mode
                    </div>
                    <div className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-500">
                      <LogOut className="h-4 w-4 shrink-0" />
                      Sign Out
                    </div>
                  </div>
                </aside>

                <div
                  key={active}
                  className="min-w-0 flex-1 px-4 py-5 pb-6 sm:px-6 lg:px-8 lg:py-7"
                  style={{ animation: 'heroBoardIn 420ms ease' }}
                >
                  {active === 'overview' && <OverviewBoard />}
                  {active === 'ledger' && <LedgerBoard />}
                  {active === 'analytics' && <AnalyticsBoard />}
                  {active === 'insights' && <InsightsBoard />}
                  {active === 'sync' && <SyncBoard />}
                </div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-sm text-white/90 drop-shadow-sm">{caption}</p>
        </div>
      </main>

      <footer className="relative z-10 pb-6 text-center text-xs text-white/85 drop-shadow-sm">
        FinTrack · Personal Finance Tracker
      </footer>
    </div>
  );
}

function OverviewBoard() {
  const currentMonthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold sm:text-lg">Overview</h2>
          <p className="text-xs text-zinc-500">{currentMonthLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-7/35 px-2.5 py-1 text-[11px] font-medium text-brand">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-5" />
            Synced 2h ago
          </span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-medium text-white">
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Gmail
          </span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Kpi label="Total balance" value="₹1,84,220" hint="Linked accounts" />
        <Kpi label="Monthly income" value="₹1,12,400" hint="Salary and credits" tone="good" />
        <Kpi label="Monthly expenses" value="₹39,860" hint="42 transactions" />
        <Kpi label="Invested" value="₹15,000" hint="Net +₹57.5k" tone="info" />
      </div>
      <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2">
          <div className="text-xs font-medium text-zinc-500">Recent activity</div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500">
            View all
            <ArrowRight className="h-3 w-3" />
          </span>
        </div>
        {SAMPLE_ACTIVITY.map((row) => (
          <Row key={row.name + row.meta} name={row.name} meta={row.meta} amount={row.amount} credit={row.credit} />
        ))}
      </div>
    </div>
  );
}

function LedgerBoard() {
  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold sm:text-lg">Transactions</h2>
          <p className="text-xs text-zinc-500">Search, filter, and categorize synced bank and card entries</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-full bg-brand-7/25 px-2.5 py-1 text-[11px] font-medium text-brand">In: ₹1.6L</span>
          <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-600">Out: ₹39.9k</span>
          <span className="rounded-full bg-brand-7/25 px-2.5 py-1 text-[11px] font-medium text-brand">Net: +₹1.2L</span>
        </div>
      </div>
      <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-400">
            <Search className="h-3.5 w-3.5" />
            Search merchant, VPA, or description...
          </div>
          <div className="flex rounded-lg bg-zinc-100 p-0.5 text-[11px] font-medium">
            <span className="rounded-md bg-white px-3 py-1.5 text-zinc-900 shadow-sm">All</span>
            <span className="px-3 py-1.5 text-zinc-500">Debit</span>
            <span className="px-3 py-1.5 text-zinc-500">Credit</span>
          </div>
        </div>
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {SAMPLE_ACTIVITY.map((row) => (
          <Row key={row.name + row.meta} name={row.name} meta={row.meta} amount={row.amount} credit={row.credit} />
        ))}
      </div>
    </div>
  );
}

function AnalyticsBoard() {
  const cats = [
    { name: 'Food & Dining', pct: 32, fixed: true },
    { name: 'Bills & Utilities', pct: 24, fixed: false },
    { name: 'Transportation', pct: 18, fixed: false },
    { name: 'Shopping', pct: 14, fixed: false },
    { name: 'Rent', pct: 12, fixed: true },
  ];
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold sm:text-lg">Analytics</h2>
          <p className="text-xs text-zinc-500">Income, spending, investments, and category distribution</p>
        </div>
        <div className="flex rounded-lg bg-zinc-100 p-0.5 text-[11px] font-medium">
          <span className="rounded-md bg-white px-2.5 py-1 text-zinc-900 shadow-sm">All Months</span>
          <span className="px-2.5 py-1 text-zinc-500">Monthly</span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Kpi label="Total Income" value="₹1,60,600" hint="Avg ₹80.3k/mo" tone="good" />
        <Kpi label="Total Expenses" value="₹39,860" hint="Avg ₹19.9k/mo" />
        <Kpi label="Net Savings" value="₹1,20,740" hint="Across 2 months" tone="good" />
        <Kpi label="Total Invested" value="₹15,000" hint="Kept apart from spend" tone="info" />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-3">
          {cats.map((cat) => (
            <div key={cat.name}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">{cat.name}</span>
                <span className="tabular-nums text-zinc-500">{cat.pct}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full rounded-full ${cat.fixed ? 'bg-brand-3' : 'bg-brand'}`}
                  style={{ width: `${cat.pct * 2.4}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4">
          <div>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Fixed Essentials</span>
              <span className="tabular-nums font-semibold">44%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full w-[44%] rounded-full bg-brand-2" />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Variable / Discretionary</span>
              <span className="tabular-nums font-semibold">56%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full w-[56%] rounded-full bg-amber-500" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function InsightsBoard() {
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold sm:text-lg">Insights</h2>
          <p className="text-xs text-zinc-500">Patterns from this month’s bank alerts</p>
        </div>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-medium text-white">
          <BrainCircuit className="h-3.5 w-3.5" />
          Run insights
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        <Kpi label="Net savings" value="₹72,540" hint="This month" tone="good" />
        <Kpi label="Expenses" value="₹39,860" hint="42 transactions" />
        <Kpi label="Top category" value="Food & Dining" hint="32% of spend" />
      </div>
      <div className="mt-3 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="text-xs font-medium text-zinc-500">Pattern</div>
        <div className="mt-1 text-sm font-medium">Food & Dining is the largest category this month</div>
        <p className="mt-1 text-xs text-zinc-500">
          Most of that spend lands in the last week. Fixed bills stay a smaller share than groceries and eating out.
        </p>
      </div>
    </div>
  );
}

function SyncBoard() {
  return (
    <div>
      <h2 className="text-base font-semibold sm:text-lg">Settings</h2>
      <p className="text-xs text-zinc-500">Manage your Gmail integration, historical backfill, and workspace data</p>
      <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Gmail Connection</div>
            <div className="text-xs text-zinc-500">Read-only access to bank transaction alert senders</div>
          </div>
          <span className="rounded-full bg-brand-7/25 px-2.5 py-1 text-[11px] font-medium text-brand">Connected</span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 px-3 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-7/25 text-brand">
              <Mail className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-medium">you@gmail.com</div>
              <div className="text-xs text-zinc-500">HDFC Bank · AU Bank Credit Cards</div>
            </div>
          </div>
          <span className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600">
            Disconnect
          </span>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Source name="HDFC Bank" detail="Debits, credits, salary" />
          <Source name="AU Small Finance" detail="Card and account alerts" />
        </div>
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'good' | 'info';
}) {
  const color =
    tone === 'good' ? 'text-brand-3' : tone === 'info' ? 'text-brand-2' : 'text-zinc-900';
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      <div className={`mt-1 text-sm font-bold tabular-nums sm:text-base ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-zinc-400">{hint}</div>}
    </div>
  );
}

function Row({
  name,
  meta,
  amount,
  credit,
}: {
  name: string;
  meta: string;
  amount: string;
  credit?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-3 py-2.5 last:border-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
            credit ? 'bg-brand-7/30 text-brand' : 'bg-zinc-100 text-zinc-500'
          }`}
        >
          {credit ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{name}</div>
          <div className="truncate text-[11px] text-zinc-400">{meta}</div>
        </div>
      </div>
      <div className={`shrink-0 text-sm font-semibold tabular-nums ${credit ? 'text-brand-3' : ''}`}>
        {amount}
      </div>
    </div>
  );
}

function Source({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="rounded-lg bg-zinc-50 px-3 py-2">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        <TrendingUp className="h-3.5 w-3.5 text-zinc-400" />
        {name}
      </div>
      <div className="mt-0.5 text-[11px] text-zinc-500">{detail}</div>
    </div>
  );
}

export default Landing;
