import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Landmark,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINR, formatShortDate, formatTimeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

interface DashboardStats {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyInvested: number;
  transactionCount: number;
  netCashFlow: number;
}

interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: 'DEBIT' | 'CREDIT';
  bank_name: string;
  transaction_date: string;
}

function Dashboard() {
  const [stats, setStats] = useState<DashboardStats>({
    totalBalance: 0,
    monthlyIncome: 0,
    monthlyExpenses: 0,
    monthlyInvested: 0,
    transactionCount: 0,
    netCashFlow: 0,
  });
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
    fetchLastSyncTime();
  }, []);

  const fetchLastSyncTime = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/sync/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        if (data.synced && data.lastSyncAt) {
          setLastSyncTime(new Date(data.lastSyncAt));
        }
      }
    } catch (error) {
      console.error('Error fetching last sync time:', error);
    }
  };

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');

      const [statsResponse, txnResponse] = await Promise.all([
        fetch('/api/dashboard/stats', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/banking/transactions/recent?limit=10', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (statsResponse.ok) {
        const statsData = await statsResponse.json();
        setStats(statsData);
      }

      if (txnResponse.ok) {
        const txnData = await txnResponse.json();
        setRecentTransactions(txnData.transactions || []);
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
      toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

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

      if (data.lastSyncTime) {
        setLastSyncTime(new Date(data.lastSyncTime));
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
        fetchDashboardData();
      }
    } catch {
      toast.error('Network error while syncing Gmail', { id: toastId });
    } finally {
      setSyncing(false);
    }
  };

  const currentMonthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-base font-semibold sm:text-lg">Overview</h1>
          <p className="text-xs text-zinc-500 dark:text-muted-foreground">{currentMonthLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium',
              lastSyncTime
                ? 'bg-brand-7/35 text-brand'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', lastSyncTime ? 'bg-brand-5' : 'bg-amber-500')} />
            {lastSyncTime ? `Synced ${formatTimeAgo(lastSyncTime)}` : 'Not synced yet'}
          </span>
          <Button
            size="sm"
            onClick={handleSyncGmail}
            disabled={syncing}
            className="h-8 rounded-full bg-brand px-3 text-xs text-white hover:bg-brand-2"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
            {syncing ? 'Syncing...' : 'Sync Gmail'}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-border dark:bg-card">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-6 w-28" />
              <Skeleton className="mt-1 h-3 w-16" />
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Kpi label="Total balance" value={formatINR(stats.totalBalance)} hint="Linked accounts" />
          <Kpi
            label="Monthly income"
            value={formatINR(stats.monthlyIncome)}
            hint="Salary and credits"
            tone="good"
          />
          <Kpi
            label="Monthly expenses"
            value={formatINR(stats.monthlyExpenses)}
            hint={`${stats.transactionCount} transactions`}
          />
          <Kpi
            label="Invested"
            value={formatINR(stats.monthlyInvested)}
            hint={`Net ${formatINR(stats.netCashFlow, { showSign: true, compact: true })}`}
            tone="info"
          />
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-border dark:bg-card">
        <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2 dark:border-border">
          <div className="text-xs font-medium text-zinc-500">Recent activity</div>
          <Link
            to="/transactions"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-foreground"
          >
            View all
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {loading ? (
          <div className="divide-y divide-zinc-100 dark:divide-border">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-7 w-7 rounded-md" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                </div>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : recentTransactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-muted">
              <Landmark className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium">No transactions yet</p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500">
              Connect your Gmail account in Settings and run a sync to import your bank alerts.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link to="/settings">Go to Settings</Link>
            </Button>
          </div>
        ) : (
          recentTransactions.map((tx) => {
            const isCredit = tx.type === 'CREDIT';
            return (
              <Row
                key={tx.id}
                name={tx.description}
                meta={`${tx.bank_name} · ${formatShortDate(tx.transaction_date)}`}
                amount={formatINR(tx.amount, { showSign: isCredit })}
                credit={isCredit}
              />
            );
          })
        )}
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
    tone === 'good'
      ? 'text-brand-3'
      : tone === 'info'
        ? 'text-brand-2'
        : 'text-zinc-900 dark:text-foreground';
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-border dark:bg-card">
      <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      <div className={cn('mt-1 text-sm font-bold tabular-nums sm:text-base', color)}>{value}</div>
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
    <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-3 py-2.5 last:border-0 dark:border-border">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-md',
            credit
              ? 'bg-brand-7/30 text-brand'
              : 'bg-zinc-100 text-zinc-500 dark:bg-muted dark:text-muted-foreground'
          )}
        >
          {credit ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{name}</div>
          <div className="truncate text-[11px] text-zinc-400">{meta}</div>
        </div>
      </div>
      <div className={cn('shrink-0 text-sm font-semibold tabular-nums', credit && 'text-brand-3')}>
        {amount}
      </div>
    </div>
  );
}

export default Dashboard;
