import { useState, useEffect, useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Legend,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, TrendingDown, TrendingUp } from '@/components/icons/lucide-compat';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { formatINR } from '@/lib/format';

const FIXED_CATEGORIES = new Set(['Rent', 'Food & Dining']);

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function categoryAmount(amount: number | string): number {
  return typeof amount === 'string' ? parseFloat(amount) || 0 : amount || 0;
}

function formatAxisRupee(value: number): string {
  return formatINR(value, { compact: true });
}

function fillMonthGaps(trends: MonthlyTrend[]): MonthlyTrend[] {
  if (trends.length < 2) return trends;
  const byKey = new Map(trends.map((t) => [t.month, t]));
  const [startYear, startMonth] = trends[0].month.split('-').map(Number);
  const [endYear, endMonth] = trends[trends.length - 1].month.split('-').map(Number);
  const filled: MonthlyTrend[] = [];

  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    filled.push(
      byKey.get(key) || {
        month: key,
        label: new Date(year, month - 1, 1).toLocaleDateString('en-IN', {
          month: 'short',
          year: 'numeric',
        }),
        income: 0,
        expenses: 0,
        savings: 0,
        invested: 0,
        incomeCount: 0,
        expenseCount: 0,
        totalTransactions: 0,
      }
    );
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return filled;
}

type ViewMode = 'overview' | 'month';

interface AnalyticsSummary {
  savings: number;
  avgDailySpending: number;
  totalTransactions: number;
  expenseCount: number;
  incomeCount: number;
  totalInvested: number;
  investmentCount: number;
}

interface MostSpentCategory {
  category: string;
  amount: number;
  percentage: number;
}

interface CategoryBreakdownItem {
  category: string;
  amount: number | string;
  percentage: number;
  count: number;
  excludedFromSpending?: boolean;
}

interface CreditCardRepayments {
  total: number;
  count: number;
}

interface CardSummaryRow {
  card: string;
  bank: string | null;
  last4: string | null;
  spend: number;
  repayments: number;
  outstanding: number;
  spendCount: number;
  repaymentCount: number;
}

interface DailySpendingItem {
  day: number | string;
  expense: number;
  income: number;
}

interface AnalyticsData {
  creditCardRepayments?: CreditCardRepayments;
  cardSummary?: CardSummaryRow[];
  summary: AnalyticsSummary;
  mostSpentCategory: MostSpentCategory | null;
  categoryBreakdown: CategoryBreakdownItem[];
  dailySpending: DailySpendingItem[];
}

interface MonthlyTrend {
  month: string;
  label: string;
  income: number;
  expenses: number;
  savings: number;
  invested: number;
  incomeCount: number;
  expenseCount: number;
  totalTransactions: number;
}

interface OverviewSummary {
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  totalInvested: number;
  totalTransactions: number;
  monthsWithData: number;
  avgMonthlyIncome: number;
  avgMonthlyExpenses: number;
  avgMonthlySavings: number;
}

interface OverviewData {
  creditCardRepayments?: CreditCardRepayments;
  cardSummary?: CardSummaryRow[];
  summary: OverviewSummary;
  monthlyTrends: MonthlyTrend[];
  categoryBreakdown: CategoryBreakdownItem[];
  mostSpentCategory: MostSpentCategory | null;
  highlights: {
    bestSavingsMonth: MonthlyTrend | null;
    worstSavingsMonth: MonthlyTrend | null;
    highestSpendMonth: MonthlyTrend | null;
  };
}

// Theme-aware series colours (see --chart-* in index.css).
const INCOME = 'var(--chart-1)';
const EXPENSE = 'var(--chart-2)';
const INVESTED = 'var(--chart-3)';

const CHART_PALETTE = [
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-1)',
  '#5bb8c9',
  '#c97a9e',
  '#8a8f9c',
];

const cashFlowChartConfig: ChartConfig = {
  income: { label: 'Income', color: INCOME },
  expenses: { label: 'Expenses', color: EXPENSE },
  invested: { label: 'Invested', color: INVESTED },
};

const cardChartConfig: ChartConfig = {
  spend: { label: 'Spend', color: 'var(--chart-2)' },
  repayments: { label: 'Repayments', color: 'var(--chart-1)' },
  outstanding: { label: 'Period net', color: 'var(--chart-3)' },
};

const dailyChartConfig: ChartConfig = {
  income: { label: 'Income', color: INCOME },
  expense: { label: 'Expenses', color: EXPENSE },
};

function Analytics() {
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const token = localStorage.getItem('token');

    const load = async () => {
      try {
        setLoading(true);
        setError('');

        if (viewMode === 'overview') {
          const response = await fetch('/api/analytics/overview', {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          });
          if (!response.ok) throw new Error('Failed to load analytics overview');
          const data = await response.json();
          if (!controller.signal.aborted) setOverview(data);
          return;
        }

        const response = await fetch(
          `/api/analytics/stats?month=${encodeURIComponent(selectedMonth)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          }
        );
        if (!response.ok) throw new Error('Failed to load month analytics');
        const data = await response.json();
        if (!controller.signal.aborted) setAnalytics(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load analytics');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    load();
    return () => controller.abort();
  }, [viewMode, selectedMonth, reloadKey]);

  const trendSeries = useMemo(
    () => (overview ? fillMonthGaps(overview.monthlyTrends) : []),
    [overview]
  );

  const activeCategories =
    viewMode === 'overview'
      ? overview?.categoryBreakdown || []
      : analytics?.categoryBreakdown || [];

  // Repayments are listed separately, like investments, and stay out of spending charts.
  const spendingCategories = activeCategories.filter((c) => !c.excludedFromSpending);
  const repayments =
    viewMode === 'overview' ? overview?.creditCardRepayments : analytics?.creditCardRepayments;
  const cardSummary =
    (viewMode === 'overview' ? overview?.cardSummary : analytics?.cardSummary) || [];

  const fixedVariable = useMemo(() => {
    let fixed = 0;
    let variable = 0;
    for (const item of spendingCategories) {
      const amt = categoryAmount(item.amount);
      if (FIXED_CATEGORIES.has(item.category)) fixed += amt;
      else variable += amt;
    }
    const total = fixed + variable;
    return {
      fixed,
      variable,
      fixedPct: total > 0 ? Math.round((fixed / total) * 100) : 0,
      variablePct: total > 0 ? Math.round((variable / total) * 100) : 0,
    };
  }, [spendingCategories]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Income, spending, investments, and category distribution
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs value={viewMode} onValueChange={(v) => {
            setLoading(true);
            setViewMode(v as ViewMode);
          }}>
            <TabsList aria-label="Analytics period" className="text-foreground/75 dark:text-muted-foreground">
              <TabsTrigger value="month" id="report-month" aria-controls="report-panel">Monthly</TabsTrigger>
              <TabsTrigger value="overview" id="report-overview" aria-controls="report-panel">All Months</TabsTrigger>
            </TabsList>
          </Tabs>

          {viewMode === 'month' && (
            <Input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                setLoading(true);
                setSelectedMonth(e.target.value);
              }}
              className="w-[165px]"
              aria-label="Select month"
            />
          )}
        </div>
      </div>

      <div role="tabpanel" id="report-panel" aria-labelledby={`report-${viewMode}`} className="space-y-6">
        {error && (
          <Alert variant="destructive" className="flex items-center justify-between">
            <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">{error}</AlertDescription>
            <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </Alert>
        )}

        {error ? null : loading ? (
          <div className="space-y-4">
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
            <Card>
              <CardContent className="p-6">
                <Skeleton className="h-[300px] w-full" />
              </CardContent>
            </Card>
          </div>
        ) : viewMode === 'overview' && overview ? (
          <>
            {/* Overview KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Total Income</div>
                  <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#08723d] dark:text-income tabular-nums">
                    {formatINR(overview.summary.totalIncome)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Avg {formatINR(overview.summary.avgMonthlyIncome, { compact: true })}/mo
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Total Expenses</div>
                  <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums">
                    {formatINR(overview.summary.totalExpenses)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Avg {formatINR(overview.summary.avgMonthlyExpenses, { compact: true })}/mo
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Net Savings</div>
                  <div
                    className={`mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums ${
                      overview.summary.totalSavings >= 0
                        ? 'text-[#08723d] dark:text-income'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatINR(overview.summary.totalSavings)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Across {overview.summary.monthsWithData} months
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Total Invested</div>
                  <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-chart-3 tabular-nums">
                    {formatINR(overview.summary.totalInvested)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {overview.summary.totalTransactions} total txns
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Monthly Cash Flow Area Chart */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Monthly Cash Flow</CardTitle>
                <CardDescription>Income, expenses, and investments over time</CardDescription>
              </CardHeader>
              <CardContent>
                {trendSeries.length === 0 ? (
                  <div className="h-[260px] flex items-center justify-center text-sm text-muted-foreground">
                    No monthly trend data yet.
                  </div>
                ) : (
                  <ChartContainer config={cashFlowChartConfig} className="h-[300px]">
                    <AreaChart data={trendSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis
                        tickFormatter={formatAxisRupee}
                        tickLine={false}
                        axisLine={false}
                        width={60}
                        fontSize={12}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent valueFormatter={(v) => formatINR(v)} />
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="income"
                        stroke={INCOME}
                        fill={INCOME}
                        fillOpacity={0.14}
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="expenses"
                        stroke={EXPENSE}
                        fill={EXPENSE}
                        fillOpacity={0.12}
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="invested"
                        stroke={INVESTED}
                        fill={INVESTED}
                        fillOpacity={0.12}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>
          </>
        ) : viewMode === 'month' && analytics ? (
          <>
            {/* Monthly KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Net Savings</div>
                  <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums">
                    {formatINR(analytics.summary.savings)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {analytics.summary.totalTransactions} transactions
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Avg Daily Spend</div>
                  <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tabular-nums">
                    {formatINR(analytics.summary.avgDailySpending)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {analytics.summary.expenseCount} debits
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Invested</div>
                  <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-chart-3 tabular-nums">
                    {formatINR(analytics.summary.totalInvested)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {analytics.summary.investmentCount} entries
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 sm:p-5">
                  <div className="text-xs font-medium text-muted-foreground">Top Category</div>
                  <div className="mt-1.5 text-lg font-bold truncate">
                    {analytics.mostSpentCategory?.category || '—'}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {analytics.mostSpentCategory
                      ? `${formatINR(analytics.mostSpentCategory.amount)} (${analytics.mostSpentCategory.percentage}%)`
                      : 'No expenses'}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Daily Spending Bar Chart */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Daily Cash Flow</CardTitle>
                <CardDescription>Daily income vs. expenses for {selectedMonth}</CardDescription>
              </CardHeader>
              <CardContent>
                {analytics.dailySpending.length === 0 ? (
                  <div className="h-[260px] flex items-center justify-center text-sm text-muted-foreground">
                    No daily spending data for this month.
                  </div>
                ) : (
                  <ChartContainer config={dailyChartConfig} className="h-[280px]">
                    <BarChart data={analytics.dailySpending}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis
                        tickFormatter={formatAxisRupee}
                        tickLine={false}
                        axisLine={false}
                        width={56}
                        fontSize={12}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent valueFormatter={(v) => formatINR(v)} />
                        }
                      />
                      <Bar dataKey="income" fill={INCOME} radius={[6, 6, 0, 0]} />
                      <Bar dataKey="expense" fill={EXPENSE} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>
          </>
        ) : null}

        {!error && !loading && cardSummary.length > 0 && (
          <Card className="min-w-0 max-w-full">
            <CardHeader>
              <CardTitle className="text-base">Card spend and repayments</CardTitle>
              <CardDescription>
                Period net is tracked spend minus repayments for the selected period. A negative value
                means repayments exceeded tracked spend. Opening balances are excluded, so this does
                not show your statement balance.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid min-w-0 grid-cols-1 gap-4">
              <div role="region" aria-label="Card activity chart" tabIndex={0} className="min-w-0 overflow-x-auto">
                <ChartContainer config={cardChartConfig} className="h-[240px]" style={{ minWidth: Math.max(320, 64 + 140 * cardSummary.length) }}>
                  <BarChart data={cardSummary} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="card" tickLine={false} axisLine={false} fontSize={11} interval={0} />
                    <YAxis tickFormatter={formatAxisRupee} tickLine={false} axisLine={false} width={56} fontSize={12} />
                    <ChartTooltip content={<ChartTooltipContent valueFormatter={(v) => formatINR(v)} />} />
                    <Legend />
                    <Bar dataKey="spend" name="Spend" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="repayments" name="Repayments" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="outstanding" name="Period net" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              </div>
              <div role="region" aria-label="Card activity table" tabIndex={0} className="min-w-0 overflow-x-auto">
                <table className="w-full whitespace-nowrap text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 pr-2 font-medium">Card</th>
                      <th className="py-1 px-2 text-right font-medium">Spend</th>
                      <th className="py-1 px-2 text-right font-medium">Repayments</th>
                      <th className="py-1 pl-2 text-right font-medium">Period net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cardSummary.map((row) => (
                      <tr key={row.card} className="border-t">
                        <td className="py-1.5 pr-2 font-medium whitespace-nowrap">{row.card}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{formatINR(row.spend)}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{formatINR(row.repayments)}</td>
                        <td className="py-1.5 pl-2 text-right tabular-nums">
                          {formatINR(row.outstanding)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Category Breakdown + Fixed vs Variable Split */}
        {!error && !loading && activeCategories.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Category Breakdown</CardTitle>
                <CardDescription>Share of expenses by category</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 sm:grid-cols-2 items-center">
                <ChartContainer config={{}} className="h-[220px]">
                  <PieChart>
                    <Pie
                      data={spendingCategories.map((c) => ({
                        name: c.category,
                        value: categoryAmount(c.amount),
                      }))}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {spendingCategories.map((_, idx) => (
                        <Cell key={idx} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                      ))}
                    </Pie>
                    <ChartTooltip
                      content={<ChartTooltipContent valueFormatter={(v) => formatINR(v)} />}
                    />
                  </PieChart>
                </ChartContainer>

                <div className="space-y-2.5">
                  {spendingCategories.slice(0, 6).map((cat, idx) => (
                    <div key={cat.category} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                        />
                        <span className="truncate font-medium">{cat.category}</span>
                      </div>
                      <span className="tabular-nums text-muted-foreground shrink-0">
                        {formatINR(categoryAmount(cat.amount))} ({cat.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
                {repayments && (
                  <div className="sm:col-span-2 rounded-lg border bg-muted/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium">
                      Credit card repayments: {formatINR(repayments.total)} from bank debits (not counted in spending)
                    </span>
                    <span className="text-muted-foreground">
                      {repayments.count} {repayments.count === 1 ? 'payment' : 'payments'} · Credit Card Bill
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Fixed vs. Variable Spend</CardTitle>
                <CardDescription>
                  Essential (Rent, Food &amp; Dining) vs. discretionary categories
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium flex items-center gap-1.5">
                      <TrendingDown className="h-4 w-4 text-chart-3" />
                      Fixed Essentials
                    </span>
                    <span className="tabular-nums font-semibold">
                      {formatINR(fixedVariable.fixed)} ({fixedVariable.fixedPct}%)
                    </span>
                  </div>
                  <Progress value={fixedVariable.fixedPct} indicatorClassName="bg-chart-3" />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium flex items-center gap-1.5">
                      <TrendingUp className="h-4 w-4 text-amber-500" />
                      Variable / Discretionary
                    </span>
                    <span className="tabular-nums font-semibold">
                      {formatINR(fixedVariable.variable)} ({fixedVariable.variablePct}%)
                    </span>
                  </div>
                  <Progress value={fixedVariable.variablePct} indicatorClassName="bg-amber-500" />
                </div>

                {viewMode === 'overview' && overview?.highlights.bestSavingsMonth && (
                  <div className="rounded-lg border bg-muted/40 p-3 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Best Savings Month</span>
                    <Badge variant="success" className="tabular-nums">
                      {overview.highlights.bestSavingsMonth.label} ·{' '}
                      {formatINR(overview.highlights.bestSavingsMonth.savings)}
                    </Badge>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

export default Analytics;
