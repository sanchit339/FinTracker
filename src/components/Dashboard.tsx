import { Alert, AlertDescription } from '@/components/ui/alert';
import { useState } from 'react';
import { useApiQuery } from '@/lib/use-api-query';
import { Link } from 'react-router-dom';
import type React from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Landmark,
  RefreshCw,
  TrendingUp,
} from '@/components/icons/lucide-compat';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Amount } from '@/components/ui/amount';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { formatINR, formatTimeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

interface DashboardStats {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyInvested: number;
  transactionCount: number;
  netCashFlow: number;
}

interface CategorySpend {
  category: string;
  amount: number;
  count: number;
  percentage: number;
  excludedFromSpending?: boolean;
}

interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: 'DEBIT' | 'CREDIT';
  bank_name: string;
  transaction_date: string;
  ledger_timestamp?: string;
}

function readStats(value: DashboardStats) {
  if (![value.totalBalance, value.monthlyIncome, value.monthlyExpenses, value.monthlyInvested,
    value.transactionCount, value.netCashFlow].every(Number.isFinite)) {
    throw new Error('Incomplete dashboard statistics');
  }
  return value;
}

function readRecent(value: { transactions: Transaction[] }) {
  if (!Array.isArray(value.transactions)) throw new Error('Missing activity');
  return value;
}

interface SyncStatus {
  synced: boolean;
  lastSyncAt?: string;
  status?: 'SUCCESS' | 'FAILED' | 'IN_PROGRESS';
}

function readSync(value: SyncStatus) {
  const needsTimestamp = value.synced && (!value.status || value.status === 'SUCCESS');
  if (typeof value.synced !== 'boolean' || (needsTimestamp && !Number.isFinite(Date.parse(value.lastSyncAt)))) {
    throw new Error('Unknown sync status');
  }
  return value;
}

function readCategories(value: { categoryBreakdown: CategorySpend[] }) {
  if (!Array.isArray(value.categoryBreakdown)) throw new Error('Missing category breakdown');
  return value;
}

function Dashboard() {
  const balance = useApiQuery('/api/dashboard/stats', readStats);
  const activity = useApiQuery('/api/banking/transactions/recent?limit=10', readRecent);
  const breakdown = useApiQuery('/api/analytics/stats', readCategories);
  const sync = useApiQuery('/api/gmail/sync/status', readSync);
  const [syncing, setSyncing] = useState(false);
  const loading = balance.loading;
  const stats = balance.data;
  const recentTransactions = activity.data?.transactions ?? [];
  const categories = breakdown.data?.categoryBreakdown.filter((c) => !c.excludedFromSpending).slice(0, 5) ?? [];
  const lastAttempt = sync.data?.synced ? new Date(sync.data.lastSyncAt) : null;
  const successful = lastAttempt && (!sync.data.status || sync.data.status === 'SUCCESS');

  const handleSyncGmail = async () => {
    if (syncing) return;
    setSyncing(true);
    const toastId = toast.loading('Syncing bank emails from Gmail...');

    try {
      const token = localStorage.getItem('token');
      if (!token) {
        toast.error('Not authenticated. Please sign in again.', { id: toastId });
        return;
      }

      const response = await fetch('/api/gmail/sync', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (response.status === 401) {
        toast.error('Session expired. Redirecting to login...', { id: toastId });
        setTimeout(() => {
          localStorage.removeItem('token');
          window.location.href = '/login';
        }, 1500);
        return;
      }

      if (response.status === 403) {
        toast.error('Gmail not connected. Connect your account in Settings.', { id: toastId });
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        const errorMsg = data.details || data.error || 'Sync failed';
        toast.error(errorMsg, { id: toastId });
        return;
      }

      if (data.isFirstSync) {
        toast.success(
          `Initial sync complete: added ${data.transactionsAdded || 0} transactions from ${data.emailsProcessed || 0} emails`,
          { id: toastId }
        );
      } else if (data.emailsProcessed === 0) {
        toast.success('Already up to date — no new emails found.', { id: toastId });
      } else {
        toast.success(
          `Synced ${data.emailsProcessed} emails, added ${data.transactionsAdded || 0} transactions`,
          { id: toastId }
        );
      }

      if (data.transactionsAdded > 0) {
        balance.reload();
        activity.reload();
        breakdown.reload();
      }
    } catch {
      toast.error('Network error while syncing Gmail', { id: toastId });
    } finally {
      sync.reload();
      setSyncing(false);
    }
  };

  const currentMonthLabel = new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'long',
    year: 'numeric',
  });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const flowTotal = stats ? stats.monthlyIncome + stats.monthlyExpenses + stats.monthlyInvested : 0;
  const flow = stats ? [
    { key: 'in', label: 'Money in', value: stats.monthlyIncome, bar: 'bg-income' },
    { key: 'out', label: 'Spent', value: stats.monthlyExpenses, bar: 'bg-chart-2' },
    { key: 'inv', label: 'Invested', value: stats.monthlyInvested, bar: 'bg-chart-3' },
  ] : [];
  const spendShare =
    stats?.monthlyIncome > 0 ? Math.round((stats.monthlyExpenses / stats.monthlyIncome) * 100) : null;

  const grouped = groupByDay(recentTransactions);

  return (
    <div className="space-y-5 lg:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{greeting}</p>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Your money, {currentMonthLabel.split(' ')[0]}</h1>
        </div>
        <div className="flex items-center gap-2">
          {sync.failed ? (
            <Button variant="outline" size="sm" onClick={sync.reload}>Retry sync status</Button>
          ) : sync.loading ? (
            <Skeleton className="h-8 w-28" />
          ) : (
            <span
              role="status"
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium',
                successful
                  ? 'border-border bg-card text-muted-foreground'
                  : 'border-amber-500/30 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', successful ? 'bg-income' : 'bg-amber-500')} />
              {sync.data.status === 'FAILED' ? 'Last sync failed'
                : sync.data.status === 'IN_PROGRESS' ? 'Sync in progress'
                : successful ? `Synced ${formatTimeAgo(lastAttempt)}` : 'Not synced yet'}
            </span>
          )}
          <Button size="sm" onClick={handleSyncGmail} disabled={syncing}>
            <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
            {syncing ? 'Syncing' : 'Sync'}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5 lg:gap-5">
        <div className="space-y-4 lg:col-span-3 lg:space-y-5">
          {balance.failed ? (
            <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
              <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load balances and cash flow.</AlertDescription>
              <Button variant="outline" size="sm" onClick={balance.reload}>Retry</Button>
            </Alert>
          ) : (
            <>
              {/* Balance hero */}
              <section className="widget relative overflow-hidden p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">Total balance</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-foreground/75 dark:text-muted-foreground">
                    <Landmark className="h-3 w-3" />
                    Linked accounts
                  </span>
                </div>
                {loading ? (
                  <Skeleton className="mt-3 h-11 w-52" />
                ) : (
                  <div className="mt-2 text-[40px] leading-none sm:text-5xl">
                    <Amount value={stats.totalBalance} whole />
                  </div>
                )}
                <div className="mt-5 grid grid-cols-3 gap-2">
                  <MiniStat
                    icon={<ArrowDownLeft className="h-3.5 w-3.5" />}
                    label="In"
                    value={stats?.monthlyIncome}
                    tone="in"
                    loading={loading}
                  />
                  <MiniStat
                    icon={<ArrowUpRight className="h-3.5 w-3.5" />}
                    label="Out"
                    value={stats?.monthlyExpenses}
                    tone="out"
                    loading={loading}
                  />
                  <MiniStat
                    icon={<TrendingUp className="h-3.5 w-3.5" />}
                    label="Invested"
                    value={stats?.monthlyInvested}
                    tone="inv"
                    loading={loading}
                  />
                </div>
              </section>

              {/* Cash flow */}
              <section className="widget p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="eyebrow">Cash flow this month</span>
                    <div className="mt-1.5 text-2xl">
                      {loading ? (
                        <Skeleton className="h-7 w-32" />
                      ) : (
                        <Amount
                          value={stats.netCashFlow}
                          showSign
                          whole
                          className={stats.netCashFlow >= 0 ? 'text-[#08723d] dark:text-income' : 'text-[#b3321a] dark:text-chart-2'}
                        />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {loading ? null : spendShare === null
                        ? `${stats.transactionCount} transactions so far`
                        : `You spent ${spendShare}% of what came in · ${stats.transactionCount} transactions`}
                    </p>
                  </div>
                  <Link
                    to="/analytics"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-secondary px-3 text-xs font-medium hover:bg-accent"
                  >
                    Analyse
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="mt-5 flex h-3 w-full gap-1 overflow-hidden rounded-full">
                  {loading ? (
                    <Skeleton className="h-3 w-full rounded-full" />
                  ) : (
                    flow.map((f) =>
                      f.value > 0 ? (
                        <div
                          key={f.key}
                          className={cn('h-full min-w-1.5 basis-0 rounded-full', f.bar)}
                          style={{ flexGrow: f.value }}
                        />
                      ) : null
                    )
                  )}
                  {!loading && flowTotal <= 0 && <div className="h-full w-full rounded-full bg-secondary" />}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
                  {flow.map((f) => (
                    <div key={f.key} className="flex items-center gap-1.5 text-xs">
                      <span className={cn('h-2 w-2 rounded-full', f.bar)} />
                      <span className="text-muted-foreground">{f.label}</span>
                      <span className="font-semibold tabular-nums">
                        {formatINR(f.value, { compact: true })}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
          {breakdown.failed && (
            <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
              <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load spending categories.</AlertDescription>
              <Button variant="outline" size="sm" onClick={breakdown.reload}>Retry</Button>
            </Alert>
          )}
          {/* Where it went */}
          {categories.length > 0 && (
            <section className="widget p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="font-display text-base font-bold">Where it went</span>
                <span className="text-xs text-muted-foreground">Top categories</span>
              </div>
              <div className="mt-4 space-y-3.5">
                {categories.map((c, i) => (
                  <div key={c.category} className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                        CATEGORY_TINTS[i % CATEGORY_TINTS.length]
                      )}
                    >
                      {Math.round(c.percentage)}%
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{c.category}</span>
                        <span className="shrink-0 font-display text-sm font-bold tabular-nums">
                          {formatINR(c.amount, { compact: true })}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className={cn('h-full rounded-full', CATEGORY_BARS[i % CATEGORY_BARS.length])}
                          style={{ width: `${Math.max(3, Math.min(100, c.percentage))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Recent activity */}
        <section className="widget overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between px-5 pb-1 pt-5">
            <span className="font-display text-base font-bold">Recent activity</span>
            <Link
              to="/transactions"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              See all
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {activity.failed ? (
            <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
              <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load recent activity.</AlertDescription>
              <Button variant="outline" size="sm" onClick={activity.reload}>Retry</Button>
            </Alert>
          ) : activity.loading ? (
            <div className="space-y-1 px-2 pb-3 pt-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                  <Skeleton className="h-4 w-14" />
                </div>
              ))}
            </div>
          ) : recentTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <Landmark className="h-5 w-5" />
              </div>
              <p className="font-display text-sm font-bold">No transactions yet</p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                Connect Gmail in Settings and run a sync to bring in your bank alerts.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-4">
                <Link to="/settings">Go to Settings</Link>
              </Button>
            </div>
          ) : (
            <div className="pb-2">
              {grouped.map((g) => (
                <div key={g.label}>
                  <div className="px-5 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {g.label}
                  </div>
                  {g.items.map((tx) => (
                    <Row
                      key={tx.id}
                      name={tx.description}
                      meta={tx.bank_name}
                      amount={tx.amount}
                      credit={tx.type === 'CREDIT'}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const CATEGORY_BARS = ['bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5', 'bg-chart-1'];
const CATEGORY_TINTS = [
  'bg-chart-2/15 text-foreground dark:text-chart-2',
  'bg-chart-3/15 text-foreground dark:text-chart-3',
  'bg-chart-4/15 text-foreground dark:text-chart-4',
  'bg-chart-5/15 text-foreground dark:text-chart-5',
  'bg-chart-1/15 text-foreground dark:text-chart-1',
];

function groupByDay(txns: Transaction[]) {
  const day = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  });
  const now = Date.now();
  const today = day.format(now);
  const yesterday = day.format(now - 86400000);

  const groups: { label: string; items: Transaction[] }[] = [];
  for (const tx of txns) {
    const date = new Date(tx.ledger_timestamp ?? tx.transaction_date);
    const key = Number.isNaN(+date) ? '—' : day.format(date);
    const label = key === today ? 'Today' : key === yesterday ? 'Yesterday' : key;
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(tx);
    else groups.push({ label, items: [tx] });
  }
  return groups;
}

function MiniStat({
  icon,
  label,
  value,
  tone,
  loading,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: 'in' | 'out' | 'inv';
  loading?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-secondary/70 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <span
          className={cn(
            'flex h-5 w-5 items-center justify-center rounded-full',
            tone === 'in' && 'bg-income/15 text-income',
            tone === 'out' && 'bg-chart-2/15 text-chart-2',
            tone === 'inv' && 'bg-chart-3/15 text-chart-3'
          )}
        >
          {icon}
        </span>
        {label}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-5 w-16" />
      ) : (
        <div className="mt-1.5 truncate font-display text-[15px] font-bold tabular-nums sm:text-lg">
          {formatINR(value, { compact: true })}
        </div>
      )}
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
  amount: number;
  credit?: boolean;
}) {
  return (
    <div className="mx-2 flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-secondary/60">
      <div className="flex min-w-0 items-center gap-3">
        <MerchantAvatar name={name} />
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{name}</div>
          <div className="truncate text-xs text-muted-foreground">{meta}</div>
        </div>
      </div>
      <Amount
        value={amount}
        showSign={credit}
        className={cn('shrink-0 text-[15px]', credit ? 'text-[#08723d] dark:text-income' : 'text-foreground')}
      />
    </div>
  );
}

export default Dashboard;
