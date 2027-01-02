import { useState } from 'react';
import { Lightbulb, Play, RefreshCw } from '@/components/icons/lucide-compat';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useApiQuery } from '@/lib/use-api-query';
import { formatINR, formatISTDateTime } from '@/lib/format';

interface TopCategory {
  name: string;
  amount: number;
}

interface InsightsSummary {
  netSavings: number;
  totalExpenses: number;
  expenseTrendPct: number | null;
  avgDailySpend: number;
  daysWithSpend: number;
  topCategory: TopCategory | null;
  reportVersion: number;
  transactionCount: number;
  debitTransactionCount: number;
  totalInvested: number;
  windowStart: string;
  windowThrough: string;
  windowDebitCount: number;
  minimumDebits: number;
  clustersReused: boolean;
  clusterBuiltAt: string | null;
}

interface Pattern {
  title: string;
  description: string;
  patternType: string;
  confidence: number;
  impactScore: number;
  metadata: {
    currentWindowSpend?: number;
    previousWindowSpend?: number;
    merchantSpend?: number;
    totalDebit?: number;
    averageAmount?: number;
  };
}

interface Cluster {
  key: string;
  label: string;
  transactionCount: number;
  avgAmount: number;
  totalAmount: number;
  metadata: { dominantMerchant: string; dominantTimeBucket: string };
}

interface SnapshotData {
  available: boolean;
  summary: InsightsSummary;
  patterns: Pattern[];
  clusters: Cluster[];
  generatedAt: string;
  month: string;
  run: { id: number; triggerSource: string };
  stale?: boolean;
  needsRefresh?: boolean;
}

interface InsightsStatus {
  latestRun?: { id: number; status: string; trigger_source: string };
}

function readSnapshot(value: SnapshotData) {
  if (typeof value.available !== 'boolean' || (value.available &&
    (!value.summary || !Array.isArray(value.patterns) || !Array.isArray(value.clusters)))) {
    throw new Error('Invalid insights snapshot');
  }
  if (value.available && value.summary.reportVersion !== 3) {
    return { ...value, available: false, needsRefresh: true };
  }
  if (value.available && (!value.run || !value.generatedAt ||
    !value.summary.windowThrough || !value.summary.windowStart ||
    ![value.summary.netSavings, value.summary.totalExpenses, value.summary.avgDailySpend,
      value.summary.windowDebitCount, value.summary.minimumDebits].every(Number.isFinite) ||
    value.patterns.some(p => !p.metadata) || value.clusters.some(c => !c.metadata))) {
    throw new Error('Incomplete spending report');
  }
  return value;
}

function readStatus(value: InsightsStatus) {
  return value;
}

function calendarLabel(date: string) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-IN', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
  });
}

function explain(pattern: Pattern) {
  const evidence = pattern.metadata;
  switch (pattern.patternType) {
    case 'SPEND_SPIKE':
      return `${formatINR(evidence.currentWindowSpend)} in the final 30 days of this period, compared with ${formatINR(evidence.previousWindowSpend)} in the preceding 30. Check for one-off purchases before changing your budget.`;
    case 'MERCHANT_CONCENTRATION':
      return `${formatINR(evidence.merchantSpend)} of ${formatINR(evidence.totalDebit)} spent here. Review these purchases for repeat charges.`;
    case 'RECURRING_SPEND':
      return `${pattern.description} Average payment ${formatINR(evidence.averageAmount)}. Check whether you still use this service.`;
    default:
      return pattern.description;
  }
}

function Insights() {
  const currentMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const valid = /^\d{4}-\d{2}$/.test(selectedMonth) && selectedMonth >= '1000-01' && selectedMonth <= currentMonth;
  const statusQuery = useApiQuery('/api/insights/status', readStatus);
  const snapshotQuery = useApiQuery(
    `/api/insights/snapshot?month=${encodeURIComponent(valid ? selectedMonth : currentMonth)}`,
    readSnapshot,
  );
  const snapshot = valid && snapshotQuery.data?.available && snapshotQuery.data.month === selectedMonth
    ? snapshotQuery.data : null;
  const status = statusQuery.data;
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const runInsights = async (forceClusterRebuild = false) => {
    try {
      setRunning(true);
      setError('');
      const token = localStorage.getItem('token');
      const response = await fetch('/api/insights/run', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ month: selectedMonth, forceClusterRebuild }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to run insights computation');
      }

      // Re-fetch the persisted results before presenting a successful update.
      snapshotQuery.reload();
      statusQuery.reload();
    } catch (runError: any) {
      const msg = runError.message || 'Failed to run insights computation';
      setError(msg);
      statusQuery.reload();
    } finally {
      setRunning(false);
    }
  };

  const summary = snapshot?.summary;
  const latest = status?.latestRun;
  const unavailable = statusQuery.httpStatus === 404 && snapshotQuery.httpStatus === 404;
  const hasGroups = Boolean(snapshot?.clusters.length);
  const ranked = [...(snapshot?.patterns ?? [])].sort((a, b) => {
    // Time habits use percentages. Only compare rupee impact for financial findings.
    const amount = (p: Pattern) => p.patternType === 'TIME_HABIT' ? -1 : p.impactScore;
    return amount(b) - amount(a) || b.confidence - a.confidence;
  });

  if (unavailable) {
    return <Alert><AlertDescription>Spending Insights is unavailable on this server.</AlertDescription></Alert>;
  }

  return (
    <div className="space-y-5 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold sm:text-3xl">Spending Insights</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="month" aria-label="Insights month" min="1000-01" max={currentMonth}
            disabled={running} value={selectedMonth} aria-invalid={!valid} className="w-[185px] dark:[color-scheme:dark]"
            onChange={(e) => { setError(''); setSelectedMonth(e.target.value); }} />
          <Button onClick={() => runInsights()} disabled={!valid || running || snapshotQuery.loading}>
            {running ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? 'Analyzing…' : snapshot ? 'Refresh analysis' : 'Run Analysis'}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}{snapshot && ' Showing the previous report.'}</AlertDescription>
        </Alert>
      )}
      {statusQuery.failed ? (
        <Alert className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription>Could not load analysis status.</AlertDescription>
          <Button variant="outline" size="sm" onClick={statusQuery.reload}>Retry status</Button>
        </Alert>
      ) : !error && latest?.status === 'FAILED' && (
        <Alert><AlertDescription>
          The last {latest.trigger_source === 'cron' ? 'scheduled' : 'manual'} analysis for your account failed.
          {snapshot && ' The saved report below may be out of date.'}
        </AlertDescription></Alert>
      )}
      {!valid ? (
        <p role="alert">Choose the current month or an earlier month.</p>
      ) : snapshotQuery.failed ? (
        <Alert className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription>Could not load spending insights.</AlertDescription>
          <Button variant="outline" size="sm" onClick={snapshotQuery.reload}>Retry</Button>
        </Alert>
      ) : snapshotQuery.loading ? (
        <div role="status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <span className="sr-only">Loading spending insights</span>
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : !snapshot || !summary ? (
        <Card>
          <CardContent className="p-6 text-center" role="status">
            <h2 className="font-semibold">{snapshotQuery.data?.needsRefresh
              ? 'This report uses older spending rules'
              : 'No saved report for this month'}</h2>
            <p className="mt-2 text-sm text-muted-foreground">Run analysis to calculate this month’s totals and spending patterns.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-2 text-sm text-muted-foreground" role="status">
            <p>{snapshot.run.triggerSource === 'cron' ? 'Scheduled' : 'Manual'} report · {formatISTDateTime(snapshot.generatedAt)} IST</p>
            {snapshot.stale && <p className="font-medium text-foreground">Outdated report. Refresh analysis to include the latest dates and transaction changes.</p>}
          </div>

          <section aria-label="Selected month" className="space-y-3">
            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-4">
              {[
                ['Net Savings', formatINR(summary.netSavings)],
                ['Total Expenses', formatINR(summary.totalExpenses)],
                ['Avg per spending day', summary.daysWithSpend ? formatINR(summary.avgDailySpend) : '—'],
                ['Top Category', summary.topCategory?.name ?? '—', summary.topCategory && formatINR(summary.topCategory.amount)],
              ].map(([label, value, detail]) => (
                <Card key={label} className="min-w-0">
                  <CardContent className="p-4 sm:p-5">
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className={`mt-1.5 font-display font-bold tabular-nums ${value.length > 10 ? 'text-base' : 'text-xl'}`}>
                      {value}
                    </div>
                    {detail && <div className="mt-1 text-xs text-muted-foreground">{detail}</div>}
                  </CardContent>
                </Card>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {summary.totalInvested > 0 && `${formatINR(summary.totalInvested)} invested separately. `}
              Expenses exclude investments and card repayments.
            </p>
            {!summary.debitTransactionCount && (
              <p className="text-sm">{summary.transactionCount
                ? 'No spending recorded this month.'
                : 'No income, spending or investments recorded this month. Check your sync or choose another month.'}</p>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Spending over 120 days</h2>
            <p className="text-sm text-muted-foreground">
              {calendarLabel(summary.windowStart)} – {calendarLabel(summary.windowThrough)} · {summary.windowDebitCount} eligible {summary.windowDebitCount === 1 ? 'purchase' : 'purchases'}.
              {' '}Patterns and groups include earlier months.
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base"><Lightbulb className="h-4 w-4" />Detected Patterns</CardTitle>
                  <CardDescription>{ranked.length
                    ? 'Rule strength reflects how closely spending matches a pattern, not the probability of a future charge.'
                    : 'No matching patterns yet. More purchase history can help identify recurring activity.'}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {ranked.map((p) => (
                    <div key={p.patternType + p.title} className="space-y-2 rounded-lg border p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{p.title}</span>
                        <Badge variant="secondary">Rule strength {Math.round(p.confidence * 100)}%</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{explain(p)}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="text-base">Spending groups</CardTitle>
                  <CardDescription>{hasGroups
                    ? 'Similar purchases grouped by amount, timing, merchant and category. Labels show the most common traits.'
                    : `Grouping needs at least ${summary.minimumDebits} eligible purchases in this period. You have ${summary.windowDebitCount}.`}</CardDescription>
                </CardHeader>
                {hasGroups && (
                  <CardContent className="space-y-3">
                    {summary.clustersReused && summary.clusterBuiltAt && (
                      <p className="text-sm text-muted-foreground">Unchanged groups from {formatISTDateTime(summary.clusterBuiltAt)} IST</p>
                    )}
                    {snapshot.clusters.map((c, index) => (
                      <div key={c.key} className="space-y-2 rounded-lg border p-3.5 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                          <span>
                            {index + 1}. {c.metadata.dominantMerchant !== 'unknown'
                              ? c.metadata.dominantMerchant : c.metadata.dominantTimeBucket} · Avg {formatINR(c.avgAmount)}
                          </span>
                          <span className="tabular-nums">{formatINR(c.totalAmount)}</span>
                        </div>
                        <p className="text-muted-foreground">
                          {c.label} · {c.metadata.dominantTimeBucket} · {c.transactionCount} {c.transactionCount === 1 ? 'purchase' : 'purchases'}
                        </p>
                      </div>
                    ))}
                    <Button variant="outline" onClick={() => runInsights(true)} disabled={running}>Recalculate groups</Button>
                  </CardContent>
                )}
              </Card>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default Insights;
