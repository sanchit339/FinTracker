import { useMemo, useState } from 'react';
import { BrainCircuit, Lightbulb, Play, RefreshCw, Sparkles } from '@/components/icons/lucide-compat';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useApiQuery } from '@/lib/use-api-query';
import { formatINR } from '@/lib/format';

const isInsightsEnabled =
  String(import.meta.env.VITE_ENABLE_HYBRID_INSIGHTS || 'false').toLowerCase() === 'true';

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
  generatedAt?: string;
}

interface Pattern {
  title: string;
  description: string;
  patternType: string;
  confidence: number;
  impactScore: number;
}

interface Cluster {
  key: string;
  label: string;
  description: string;
  transactionCount: number;
  avgAmount: number;
  totalAmount: number;
}

interface SnapshotData {
  available: boolean;
  summary: InsightsSummary;
  patterns: Pattern[];
  clusters: Cluster[];
  generatedAt?: string;
}

interface InsightsStatus {
  latestRun?: { trigger_source?: string };
}

function readSnapshot(value: SnapshotData) {
  if (typeof value.available !== 'boolean' || (value.available &&
    (!value.summary || !Array.isArray(value.patterns) || !Array.isArray(value.clusters)))) {
    throw new Error('Invalid insights snapshot');
  }
  return value;
}

function readStatus(value: InsightsStatus) {
  return value;
}

function Insights() {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const statusQuery = useApiQuery('/api/insights/status', readStatus);
  const snapshotQuery = useApiQuery(
    `/api/insights/snapshot?month=${encodeURIComponent(selectedMonth)}`,
    readSnapshot,
  );
  const snapshot = snapshotQuery.data?.available ? snapshotQuery.data : null;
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

      toast.success('Insights updated');
      snapshotQuery.reload();
      statusQuery.reload();
    } catch (runError: any) {
      const msg = runError.message || 'Failed to run insights computation';
      setError(msg);
      toast.error(msg);
    } finally {
      setRunning(false);
    }
  };

  const suggestions = useMemo<string[]>(() => {
    if (!snapshot?.summary) return [];
    const items: string[] = [];
    const { summary } = snapshot;

    if (summary.expenseTrendPct !== null && summary.expenseTrendPct > 15) {
      items.push(
        `Expenses are up ${summary.expenseTrendPct}% vs last month. Consider tightening your top spend categories this week.`
      );
    }
    if (summary.topCategory?.name) {
      items.push(
        `Your highest spend category is ${summary.topCategory.name}. Try setting a soft weekly cap for it.`
      );
    }
    if (summary.avgDailySpend > 0) {
      items.push(
        `Your average daily spend is ${formatINR(summary.avgDailySpend)}. A 10% cut can improve monthly savings noticeably.`
      );
    }
    if (items.length === 0) {
      items.push(
        'Insights are healthy. Keep your current spending rhythm and monitor recurring payments weekly.'
      );
    }
    return items;
  }, [snapshot]);

  if (!isInsightsEnabled) {
    return (
      <Card>
        <CardContent className="p-10 text-center space-y-2">
          <BrainCircuit className="h-8 w-8 mx-auto text-muted-foreground" />
          <h3 className="font-semibold">Insights is disabled</h3>
          <p className="text-sm text-muted-foreground">
            Set <code className="font-mono">VITE_ENABLE_HYBRID_INSIGHTS=true</code> to enable this page.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Spending Insights</h1>
          <p className="text-sm text-muted-foreground">
            Detected spending patterns and transaction clusters
            {status?.latestRun?.trigger_source ? ` · Trigger: ${status.latestRun.trigger_source}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="month"
            aria-label="Insights month"
            disabled={running}
            value={selectedMonth}
            onChange={(e) => {
              setError('');
              setSelectedMonth(e.target.value);
            }}
            className="w-[165px]"
          />
          <Button onClick={() => runInsights(false)} disabled={running}>
            {running ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? 'Analyzing...' : 'Run Analysis'}
          </Button>
          <Button variant="outline" onClick={() => runInsights(true)} disabled={running}>
            Rebuild Clusters
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {statusQuery.failed && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load analysis status.</AlertDescription>
          <Button variant="outline" size="sm" onClick={statusQuery.reload}>Retry</Button>
        </Alert>
      )}
      {snapshotQuery.failed ? (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load spending insights.</AlertDescription>
          <Button variant="outline" size="sm" onClick={snapshotQuery.reload}>Retry</Button>
        </Alert>
      ) : snapshotQuery.loading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-5 space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-7 w-28" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : !snapshot ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <Sparkles className="h-8 w-8 mx-auto text-muted-foreground" />
            <h3 className="font-semibold">No insights snapshot for {selectedMonth}</h3>
            <p className="text-sm text-muted-foreground">
              Run the analysis to generate spending patterns and transaction clusters.
            </p>
            <Button onClick={() => runInsights(false)} disabled={running}>
              Run Analysis
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4 sm:p-5">
                <div className="text-xs text-muted-foreground">Net Savings</div>
                <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums">
                  {formatINR(snapshot.summary.netSavings)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 sm:p-5">
                <div className="text-xs text-muted-foreground">Total Expenses</div>
                <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums">
                  {formatINR(snapshot.summary.totalExpenses)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 sm:p-5">
                <div className="text-xs text-muted-foreground">Avg Daily Spend</div>
                <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums">
                  {formatINR(snapshot.summary.avgDailySpend)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {snapshot.summary.daysWithSpend} active days
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 sm:p-5">
                <div className="text-xs text-muted-foreground">Top Category</div>
                <div className="mt-1.5 text-lg font-bold truncate">
                  {snapshot.summary.topCategory?.name || '—'}
                </div>
                {snapshot.summary.topCategory && (
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {formatINR(snapshot.summary.topCategory.amount)}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-amber-500" />
                Actionable Suggestions
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              {suggestions.map((s, idx) => (
                <div key={idx} className="rounded-lg border bg-muted/30 px-3.5 py-2.5 text-foreground">
                  {s}
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Detected Patterns</CardTitle>
                <CardDescription>{snapshot.patterns.length} patterns identified</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {snapshot.patterns.map((p, idx) => (
                  <div key={idx} className="rounded-lg border p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm">{p.title}</span>
                      <Badge variant="secondary" className="text-[11px] tabular-nums">
                        {Math.round(p.confidence * 100)}% conf
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{p.description}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Spend Clusters</CardTitle>
                <CardDescription>{snapshot.clusters.length} behavioral groups</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {snapshot.clusters.map((c) => (
                  <div key={c.key} className="rounded-lg border p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm">{c.label}</span>
                      <span className="text-xs font-semibold tabular-nums">
                        {formatINR(c.totalAmount)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{c.description}</p>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {c.transactionCount} txns · Avg {formatINR(c.avgAmount)}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

export default Insights;
