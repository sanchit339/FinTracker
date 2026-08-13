import { useState, useEffect } from 'react';
import {
  PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, BarChart, Bar, Legend
} from 'recharts';
import './Analytics.css';

const FIXED_CATEGORIES = new Set(['Rent', 'Food & Dining']);

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function categoryAmount(amount: number | string): number {
  return typeof amount === 'string' ? parseFloat(amount) || 0 : amount || 0;
}

function formatAxisRupee(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${Number((abs / 10_000_000).toFixed(1))}Cr`;
  if (abs >= 100_000) return `${sign}₹${Number((abs / 100_000).toFixed(1))}L`;
  if (abs >= 1000) return `${sign}₹${Number((abs / 1000).toFixed(1))}k`;
  return `${sign}₹${Math.round(abs)}`;
}

function fillMonthGaps(trends: MonthlyTrend[]): MonthlyTrend[] {
  if (trends.length < 2) return trends;

  const byKey = new Map(trends.map((trend) => [trend.month, trend]));
  const [startYear, startMonth] = trends[0].month.split('-').map(Number);
  const [endYear, endMonth] = trends[trends.length - 1].month.split('-').map(Number);
  const filled: MonthlyTrend[] = [];

  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const existing = byKey.get(key);
    if (existing) {
      filled.push(existing);
    } else {
      filled.push({
        month: key,
        label: new Date(year, month - 1, 1).toLocaleDateString('en-IN', {
          month: 'short',
          year: 'numeric'
        }),
        income: 0,
        expenses: 0,
        savings: 0,
        invested: 0,
        incomeCount: 0,
        expenseCount: 0,
        totalTransactions: 0
      });
    }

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
}

interface DailySpendingItem {
  day: number | string;
  expense: number;
  income: number;
}

interface AnalyticsData {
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

interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: any;
}

function Analytics() {
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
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
            signal: controller.signal
          });

          if (!response.ok) {
            throw new Error('Failed to load analytics overview');
          }

          setOverview(await response.json());
          return;
        }

        const response = await fetch(`/api/analytics/stats?month=${encodeURIComponent(selectedMonth)}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });

        if (!response.ok) {
          throw new Error('Failed to load month analytics');
        }

        setAnalytics(await response.json());
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Error fetching analytics:', loadError);
        setError(loadError instanceof Error ? loadError.message : 'Unable to load analytics');
        if (viewMode !== 'overview') {
          setAnalytics(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    load();
    return () => controller.abort();
  }, [viewMode, selectedMonth, reloadKey]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(amount || 0);
  };

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      'Food & Dining': '#f59e55',
      'Transportation': '#5aa9ff',
      'Shopping': '#d78bff',
      'Bills & Utilities': '#8d95ff',
      'Entertainment': '#45c9e5',
      'Healthcare': '#3ecf9e',
      'Salary': '#2fc98f',
      'Digital Payments': '#4f8eff',
      'Investment': '#33cf97',
      'Rent': '#ff7a87',
      'Credit Card Bill': '#f7b955',
      'Uncategorized': '#95a3b3'
    };
    return colors[category] || '#95a3b3';
  };

  const getCategoryEmoji = (category: string) => {
    const emojis: Record<string, string> = {
      'Food & Dining': '🍔',
      'Transportation': '🚗',
      'Shopping': '🛍️',
      'Bills & Utilities': '💡',
      'Entertainment': '🎬',
      'Healthcare': '🏥',
      'Salary': '💰',
      'Digital Payments': '💳',
      'Investment': '📈',
      'Rent': '🏠',
      'Credit Card Bill': '💳',
      'Uncategorized': '📦'
    };
    return emojis[category] || '📦';
  };

  const CustomPieTooltip = ({ active, payload }: CustomTooltipProps) => {
    if (active && payload && payload.length) {
      return (
        <div style={{
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(0,0,0,0.05)',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.08)',
          borderRadius: '12px',
          padding: '12px 16px',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
        }}>
          <p style={{ margin: 0, fontWeight: 600, color: '#1c1c1e', fontSize: '14px' }}>
            {getCategoryEmoji(payload[0].name)} {payload[0].name}
          </p>
          <p style={{ margin: '4px 0 0 0', color: payload[0].payload.fill, fontWeight: 700, fontSize: '16px' }}>
            {formatCurrency(payload[0].value)}
          </p>
        </div>
      );
    }
    return null;
  };

  const CustomAreaTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    if (active && payload && payload.length) {
      return (
        <div style={{
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(0,0,0,0.05)',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.08)',
          borderRadius: '12px',
          padding: '12px 16px',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
        }}>
          <p style={{ margin: 0, color: '#8e8e93', fontSize: '12px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Day {label}
          </p>
          {payload.map((entry, index) => (
            <p key={index} style={{ margin: '6px 0 0 0', color: entry.color, fontWeight: 600, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: entry.color, display: 'inline-block' }}></span>
              {entry.name}: {formatCurrency(entry.value)}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  const CustomMonthlyTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    if (active && payload && payload.length) {
      return (
        <div style={{
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(0,0,0,0.05)',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.08)',
          borderRadius: '12px',
          padding: '12px 16px',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
        }}>
          <p style={{ margin: 0, color: '#8e8e93', fontSize: '12px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            {label}
          </p>
          {payload.map((entry, index) => (
            <p key={index} style={{ margin: '6px 0 0 0', color: entry.color, fontWeight: 600, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: entry.color, display: 'inline-block' }}></span>
              {entry.name}: {formatCurrency(entry.value)}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  const openMonthDetail = (monthKey: string) => {
    setSelectedMonth(monthKey);
    setViewMode('month');
  };

  const retryLoad = () => setReloadKey((key) => key + 1);

  const viewToggle = (
    <div className="view-toggle" role="group" aria-label="Analytics view">
      <button
        type="button"
        className={viewMode === 'overview' ? 'active' : undefined}
        aria-pressed={viewMode === 'overview'}
        onClick={() => setViewMode('overview')}
      >
        Overview
      </button>
      <button
        type="button"
        className={viewMode === 'month' ? 'active' : undefined}
        aria-pressed={viewMode === 'month'}
        onClick={() => setViewMode('month')}
      >
        Month Detail
      </button>
    </div>
  );

  const errorBanner = error ? (
    <div className="analytics-error" role="alert">
      <span>{error}</span>
      <button type="button" className="retry-btn" onClick={retryLoad}>Retry</button>
    </div>
  ) : null;

  const monthPicker = viewMode === 'month' ? (
    <div className="month-selector">
      <label htmlFor="month">Month:</label>
      <input
        type="month"
        id="month"
        value={selectedMonth}
        onChange={(e) => setSelectedMonth(e.target.value)}
        max={currentMonthKey()}
        className="month-input"
      />
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="analytics-page">
        <div className="page-header">
          <div className="header-content">
            <h1>Monthly Analytics</h1>
            <p className="subtitle">
              {viewMode === 'overview' ? 'Overview across all months' : 'Single-month spending insights'}
            </p>
          </div>
          <div className="header-controls">
            {viewToggle}
            {monthPicker}
          </div>
        </div>
        <div className="page-loading">
          <div className="spinner"></div>
          <p>Loading analytics...</p>
        </div>
      </div>
    );
  }

  // ─── Overview (all months) ───────────────────────────────────────────────
  if (viewMode === 'overview') {
    if (!overview || overview.monthlyTrends.length === 0) {
      return (
        <div className="analytics-page">
          <div className="page-header">
            <div className="header-content">
              <h1>Monthly Analytics</h1>
              <p className="subtitle">Overview across all months</p>
            </div>
            <div className="header-controls">
              {viewToggle}
            </div>
          </div>
          {errorBanner}
          <div className="empty-state">
            <div className="empty-icon">📊</div>
            <h3>{error ? 'Could not load analytics' : 'No analytics data available'}</h3>
            <p>
              {error
                ? 'Check your connection and try again'
                : 'Sync your Gmail to start seeing insights across months'}
            </p>
            {error && (
              <button type="button" className="retry-btn" onClick={retryLoad}>Retry</button>
            )}
          </div>

        </div>
      );
    }

    const { summary, monthlyTrends, mostSpentCategory, highlights } = overview;
    const fixedBreakdown = (overview.categoryBreakdown || []).filter(
      cat => FIXED_CATEGORIES.has(cat.category)
    );
    const variableBreakdown = (overview.categoryBreakdown || []).filter(
      cat => !FIXED_CATEGORIES.has(cat.category)
    );
    const pieBreakdown = overview.categoryBreakdown || [];
    const showComparativeHighlights = summary.monthsWithData > 1;
    const showWorstSavings = Boolean(
      showComparativeHighlights
      && highlights.worstSavingsMonth
      && highlights.bestSavingsMonth
      && highlights.worstSavingsMonth.month !== highlights.bestSavingsMonth.month
    );
    const chartTrends = fillMonthGaps(monthlyTrends).map((m) => ({
      ...m,
      Income: m.income,
      Expenses: m.expenses,
      Savings: m.savings,
      Invested: m.invested
    }));

    return (
      <div className="analytics-page">
        <div className="page-header">
          <div className="header-content">
            <h1>Monthly Analytics</h1>
            <p className="subtitle">
              Overview across all {summary.monthsWithData} month{summary.monthsWithData !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="header-controls">
            {viewToggle}
          </div>
        </div>
        {errorBanner}

        <div className="summary-grid">
          <div className="summary-card income">
            <div className="summary-icon">💰</div>
            <div className="summary-content">
              <p className="summary-label">Total Income</p>
              <h3 className="summary-value positive">{formatCurrency(summary.totalIncome)}</h3>
              <p className="summary-meta">Avg {formatCurrency(summary.avgMonthlyIncome)} / month</p>
            </div>
          </div>

          <div className="summary-card avg-spending">
            <div className="summary-icon">📉</div>
            <div className="summary-content">
              <p className="summary-label">Total Expenses</p>
              <h3 className="summary-value negative">{formatCurrency(summary.totalExpenses)}</h3>
              <p className="summary-meta">Avg {formatCurrency(summary.avgMonthlyExpenses)} / month</p>
            </div>
          </div>

          <div className="summary-card savings">
            <div className="summary-icon">💎</div>
            <div className="summary-content">
              <p className="summary-label">Total Savings</p>
              <h3 className={`summary-value ${summary.totalSavings >= 0 ? 'positive' : 'negative'}`}>
                {formatCurrency(summary.totalSavings)}
              </h3>
              <p className="summary-meta">Avg {formatCurrency(summary.avgMonthlySavings)} / month</p>
            </div>
          </div>

          <div className="summary-card invested">
            <div className="summary-icon">📈</div>
            <div className="summary-content">
              <p className="summary-label">Total Invested</p>
              <h3 className="summary-value">{formatCurrency(summary.totalInvested)}</h3>
              <p className="summary-meta">Not counted as expense</p>
            </div>
          </div>

          <div className="summary-card top-category">
            <div className="summary-icon">
              {mostSpentCategory ? getCategoryEmoji(mostSpentCategory.category) : '🏆'}
            </div>
            <div className="summary-content">
              <p className="summary-label">Top Category (All Time)</p>
              <h3 className="summary-value-text">
                {mostSpentCategory ? mostSpentCategory.category : 'N/A'}
              </h3>
              <p className="summary-meta">
                {mostSpentCategory
                  ? `${formatCurrency(mostSpentCategory.amount)} · ${mostSpentCategory.percentage}%`
                  : '-'}
              </p>
            </div>
          </div>

          <div className="summary-card transactions">
            <div className="summary-icon">🔢</div>
            <div className="summary-content">
              <p className="summary-label">Transactions</p>
              <h3 className="summary-value">{summary.totalTransactions}</h3>
              <p className="summary-meta">Across {summary.monthsWithData} months</p>
            </div>
          </div>
        </div>

        {/* Monthly trend chart */}
        <div className="charts-section flush-top">
          <div className="analytics-card chart-card full-width">
            <div className="card-header">
              <h3>Month-over-Month Trends</h3>
              <span className="badge">Income vs Expenses</span>
            </div>
            <div className="chart-container tall">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartTrends}
                  margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                  onClick={(state) => {
                    const payload = (state as { activePayload?: Array<{ payload?: MonthlyTrend }> } | undefined)
                      ?.activePayload?.[0]?.payload;
                    if (payload?.month) openMonthDetail(payload.month);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E5EA" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#8E8E93', fontSize: 12, fontWeight: 500 }}
                    tickMargin={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#8E8E93', fontSize: 12, fontWeight: 500 }}
                    tickMargin={10}
                    tickFormatter={formatAxisRupee}
                  />
                  <RechartsTooltip content={<CustomMonthlyTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                  <Legend />
                  <Bar dataKey="Income" fill="#2fc98f" radius={[6, 6, 0, 0]} maxBarSize={40} cursor="pointer" />
                  <Bar dataKey="Expenses" fill="#ff7a87" radius={[6, 6, 0, 0]} maxBarSize={40} cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="analytics-card chart-card full-width">
            <div className="card-header">
              <h3>Savings Trend</h3>
              <span className="badge">All Months</span>
            </div>
            <div className="chart-container medium">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartTrends} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorSavingsOverview" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2fc98f" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#2fc98f" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E5EA" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#8E8E93', fontSize: 12, fontWeight: 500 }}
                    tickMargin={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#8E8E93', fontSize: 12, fontWeight: 500 }}
                    tickMargin={10}
                    tickFormatter={formatAxisRupee}
                  />
                  <RechartsTooltip content={<CustomMonthlyTooltip />} cursor={{ stroke: '#C7C7CC', strokeWidth: 1, strokeDasharray: '4 4' }} />
                  <Area
                    type="monotone"
                    dataKey="Savings"
                    stroke="#2fc98f"
                    strokeWidth={3}
                    fill="url(#colorSavingsOverview)"
                    activeDot={{ r: 6, fill: '#2fc98f', stroke: '#fff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="analytics-grid" style={{ marginTop: 'var(--spacing-xl)' }}>
          {/* Category Breakdown */}
          <div className="analytics-card category-breakdown">
            <div className="card-header">
              <h3>All-Time Spending Breakdown</h3>
              <span className="badge">Top {Math.min(variableBreakdown.length, 8)}</span>
            </div>

            {variableBreakdown.length === 0 ? (
              <div className="empty-message">
                <p>No variable expense data yet</p>
              </div>
            ) : (
              <div className="category-list">
                {variableBreakdown.slice(0, 8).map((cat) => (
                  <div key={cat.category} className="category-item">
                    <div className="category-info">
                      <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                      <div className="category-details">
                        <span className="category-name">{cat.category}</span>
                        <span className="category-count">{cat.count} transactions</span>
                      </div>
                    </div>
                    <div className="category-stats">
                      <span className="category-amount">{formatCurrency(categoryAmount(cat.amount))}</span>
                      <span className="category-percentage">{cat.percentage}%</span>
                    </div>
                    <div
                      className="category-bar"
                      style={{
                        width: `${Math.min(Number(cat.percentage), 100)}%`,
                        backgroundColor: getCategoryColor(cat.category)
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            {fixedBreakdown.length > 0 && (
              <div className="fixed-expenses-section">
                <div className="card-header">
                  <h3>Fixed &amp; Essential</h3>
                  <span className="badge">Rent &amp; Food</span>
                </div>
                <div className="category-list">
                  {fixedBreakdown.map((cat) => (
                    <div key={cat.category} className="category-item">
                      <div className="category-info">
                        <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                        <div className="category-details">
                          <span className="category-name">{cat.category}</span>
                          <span className="category-count">{cat.count} transactions</span>
                        </div>
                      </div>
                      <div className="category-stats">
                        <span className="category-amount">{formatCurrency(categoryAmount(cat.amount))}</span>
                        <span className="category-percentage">Fixed</span>
                      </div>
                      <div
                        className="category-bar"
                        style={{
                          width: '100%',
                          backgroundColor: getCategoryColor(cat.category),
                          opacity: 0.6
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Highlights */}
          <div className="analytics-card insights">
            <div className="card-header">
              <h3>Highlights</h3>
            </div>
            <div className="insights-content">
              {highlights.bestSavingsMonth && (
                <div className="insight-item">
                  <div className="insight-icon">🏆</div>
                  <div className="insight-text">
                    <h4>Best Savings Month</h4>
                    <p>
                      {highlights.bestSavingsMonth.label}: saved{' '}
                      {formatCurrency(highlights.bestSavingsMonth.savings)}
                    </p>
                  </div>
                </div>
              )}

              {showComparativeHighlights && highlights.highestSpendMonth && (
                <div className="insight-item">
                  <div className="insight-icon">📊</div>
                  <div className="insight-text">
                    <h4>Highest Spend Month</h4>
                    <p>
                      {highlights.highestSpendMonth.label}: spent{' '}
                      {formatCurrency(highlights.highestSpendMonth.expenses)}
                    </p>
                  </div>
                </div>
              )}

              {showWorstSavings && highlights.worstSavingsMonth && (
                <div className="insight-item">
                  <div className="insight-icon">
                    {highlights.worstSavingsMonth.savings >= 0 ? '📌' : '⚠️'}
                  </div>
                  <div className="insight-text">
                    <h4>
                      {highlights.worstSavingsMonth.savings >= 0 ? 'Lowest Savings Month' : 'Biggest Deficit Month'}
                    </h4>
                    <p>
                      {highlights.worstSavingsMonth.label}:{' '}
                      {highlights.worstSavingsMonth.savings >= 0
                        ? `saved ${formatCurrency(highlights.worstSavingsMonth.savings)}`
                        : `deficit of ${formatCurrency(Math.abs(highlights.worstSavingsMonth.savings))}`}
                    </p>
                  </div>
                </div>
              )}

              {mostSpentCategory && (
                <div className="insight-item">
                  <div className="insight-icon">🎯</div>
                  <div className="insight-text">
                    <h4>Top Spending Category</h4>
                    <p>
                      {mostSpentCategory.category} accounts for {mostSpentCategory.percentage}% of all expenses
                      ({formatCurrency(mostSpentCategory.amount)}).
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Category pie + monthly table */}
        <div className="charts-section">
          <div className="analytics-card chart-card pie-chart-card">
            <div className="card-header">
              <h3>Category Distribution</h3>
              <span className="badge">All expenses</span>
            </div>
            <div className="chart-container tall">
              {pieBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieBreakdown.map(c => ({
                        name: c.category,
                        value: categoryAmount(c.amount)
                      }))}
                      cx="50%"
                      cy="50%"
                      innerRadius={85}
                      outerRadius={115}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                      cornerRadius={6}
                    >
                      {pieBreakdown.map((entry) => (
                        <Cell key={entry.category} fill={getCategoryColor(entry.category)} style={{ outline: 'none' }} />
                      ))}
                    </Pie>
                    <RechartsTooltip content={<CustomPieTooltip />} cursor={{ fill: 'transparent' }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty-chart">
                  <div className="empty-icon">📊</div>
                  <p>No category data available</p>
                </div>
              )}
            </div>
          </div>

          <div className="analytics-card chart-card">
            <div className="card-header">
              <h3>Month-by-Month Summary</h3>
              <span className="badge">{monthlyTrends.length} months</span>
            </div>
            <div className="months-table-wrap">
              <table className="months-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="num">Income</th>
                    <th className="num">Expenses</th>
                    <th className="num">Savings</th>
                    <th className="num">Invested</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {[...monthlyTrends].reverse().map((m) => (
                    <tr
                      key={m.month}
                      tabIndex={0}
                      role="button"
                      aria-label={`View ${m.label} details`}
                      onClick={() => openMonthDetail(m.month)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openMonthDetail(m.month);
                        }
                      }}
                    >
                      <td className="month-label">{m.label}</td>
                      <td className="num">{formatCurrency(m.income)}</td>
                      <td className="num">{formatCurrency(m.expenses)}</td>
                      <td className={`num ${m.savings >= 0 ? 'positive' : 'negative'}`}>
                        {formatCurrency(m.savings)}
                      </td>
                      <td className="num">{formatCurrency(m.invested)}</td>
                      <td className="num">
                        <span className="view-link">View →</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      </div>
    );
  }

  // ─── Month Detail (single month) ─────────────────────────────────────────
  if (!analytics) {
    return (
      <div className="analytics-page">
        <div className="page-header">
          <div className="header-content">
            <h1>Monthly Analytics</h1>
            <p className="subtitle">Single-month spending insights</p>
          </div>
          <div className="header-controls">
            {viewToggle}
            {monthPicker}
          </div>
        </div>
        {errorBanner}
        <div className="empty-state">
          <div className="empty-icon">📊</div>
          <h3>{error ? 'Could not load this month' : 'No analytics data for this month'}</h3>
          <p>{error ? 'Check your connection and try again' : 'Sync your Gmail or pick another month'}</p>
          {error && (
            <button type="button" className="retry-btn" onClick={retryLoad}>Retry</button>
          )}
        </div>
      </div>
    );
  }

  const { summary, mostSpentCategory } = analytics;

  const fixedBreakdown = (analytics.categoryBreakdown || []).filter(
    cat => FIXED_CATEGORIES.has(cat.category)
  );

  const variableBreakdown = (analytics.categoryBreakdown || []).filter(
    cat => !FIXED_CATEGORIES.has(cat.category)
  );

  return (
    <div className="analytics-page">
      <div className="page-header">
        <div className="header-content">
          <h1>Monthly Analytics</h1>
          <p className="subtitle">Single-month spending insights and trends</p>
        </div>
        <div className="header-controls">
          {viewToggle}
          {monthPicker}
        </div>
      </div>
      {errorBanner}

      <div className="summary-grid">
        <div className="summary-card savings">
          <div className="summary-icon">💎</div>
          <div className="summary-content">
            <p className="summary-label">Savings</p>
            <h3 className={`summary-value ${summary.savings >= 0 ? 'positive' : 'negative'}`}>
              {formatCurrency(summary.savings)}
            </h3>
            <p className="summary-meta">
              {summary.savings >= 0 ? '📈 Surplus' : '📉 Deficit'}
            </p>
          </div>
        </div>

        <div className="summary-card avg-spending">
          <div className="summary-icon">📊</div>
          <div className="summary-content">
            <p className="summary-label">Avg Daily Spending</p>
            <h3 className="summary-value">{formatCurrency(summary.avgDailySpending)}</h3>
            <p className="summary-meta">Per day</p>
          </div>
        </div>

        <div className="summary-card top-category">
          <div className="summary-icon">
            {mostSpentCategory ? getCategoryEmoji(mostSpentCategory.category) : '🏆'}
          </div>
          <div className="summary-content">
            <p className="summary-label">Top Category</p>
            <h3 className="summary-value-text">
              {mostSpentCategory ? mostSpentCategory.category : 'N/A'}
            </h3>
            <p className="summary-meta">
              {mostSpentCategory ? formatCurrency(mostSpentCategory.amount) : '-'}
            </p>
          </div>
        </div>

        <div className="summary-card transactions">
          <div className="summary-icon">🔢</div>
          <div className="summary-content">
            <p className="summary-label">Transactions</p>
            <h3 className="summary-value">{summary.totalTransactions}</h3>
            <p className="summary-meta">
              {summary.expenseCount} expenses • {summary.incomeCount} income
              {summary.investmentCount > 0 ? ` • ${summary.investmentCount} invested` : ''}
            </p>
          </div>
        </div>

        <div className="summary-card invested">
          <div className="summary-icon">📈</div>
          <div className="summary-content">
            <p className="summary-label">Invested</p>
            <h3 className="summary-value">{formatCurrency(summary.totalInvested)}</h3>
            <p className="summary-meta">
              {summary.investmentCount > 0
                ? `${summary.investmentCount} transaction${summary.investmentCount !== 1 ? 's' : ''} · not counted as expense`
                : 'No investments this month'}
            </p>
          </div>
        </div>
      </div>

      <div className="analytics-grid">
        <div className="analytics-card category-breakdown">
          <div className="card-header">
            <h3>Spending Breakdown</h3>
            <span className="badge">Top {Math.min(variableBreakdown.length, 8)}</span>
          </div>

          {variableBreakdown.length === 0 ? (
            <div className="empty-message">
              <p>No variable expense data for this month</p>
            </div>
          ) : (
            <div className="category-list">
              {variableBreakdown.slice(0, 8).map((cat) => (
                <div key={cat.category} className="category-item">
                  <div className="category-info">
                    <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                    <div className="category-details">
                      <span className="category-name">{cat.category}</span>
                      <span className="category-count">{cat.count} transactions</span>
                    </div>
                  </div>
                  <div className="category-stats">
                    <span className="category-amount">{formatCurrency(categoryAmount(cat.amount))}</span>
                    <span className="category-percentage">{cat.percentage}%</span>
                  </div>
                  <div
                    className="category-bar"
                    style={{
                      width: `${Math.min(Number(cat.percentage), 100)}%`,
                      backgroundColor: getCategoryColor(cat.category)
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {fixedBreakdown.length > 0 && (
            <div className="fixed-expenses-section">
              <div className="card-header">
                <h3>Fixed &amp; Essential</h3>
                <span className="badge">Rent &amp; Food</span>
              </div>
              <div className="category-list">
                {fixedBreakdown.map((cat) => (
                  <div key={cat.category} className="category-item">
                    <div className="category-info">
                      <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                      <div className="category-details">
                        <span className="category-name">{cat.category}</span>
                        <span className="category-count">{cat.count} transactions</span>
                      </div>
                    </div>
                    <div className="category-stats">
                      <span className="category-amount">{formatCurrency(categoryAmount(cat.amount))}</span>
                      <span className="category-percentage">Fixed</span>
                    </div>
                    <div
                      className="category-bar"
                      style={{
                        width: '100%',
                        backgroundColor: getCategoryColor(cat.category),
                        opacity: 0.6
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="analytics-card insights">
          <div className="card-header">
            <h3>Spending Insights</h3>
          </div>

          <div className="insights-content">
            <div className="insight-item">
              <div className="insight-icon">
                {summary.savings >= 0 ? '✅' : '⚠️'}
              </div>
              <div className="insight-text">
                <h4>Budget Health</h4>
                <p>
                  {summary.savings >= 0
                    ? `Great! You saved ${formatCurrency(summary.savings)} this month.`
                    : `You're ${formatCurrency(Math.abs(summary.savings))} over budget.`
                  }
                </p>
              </div>
            </div>

            {mostSpentCategory && (
              <div className="insight-item">
                <div className="insight-icon">🎯</div>
                <div className="insight-text">
                  <h4>Top Spending</h4>
                  <p>
                    You spent {mostSpentCategory.percentage}% ({formatCurrency(mostSpentCategory.amount)})
                    on {mostSpentCategory.category.toLowerCase()}.
                  </p>
                </div>
              </div>
            )}

            <div className="insight-item">
              <div className="insight-icon">📅</div>
              <div className="insight-text">
                <h4>Daily Average</h4>
                <p>
                  You spend an average of {formatCurrency(summary.avgDailySpending)} per day.
                </p>
              </div>
            </div>

            <div className="insight-item">
              <div className="insight-icon">💳</div>
              <div className="insight-text">
                <h4>Transaction Volume</h4>
                <p>
                  You made {summary.totalTransactions} transactions this month
                  ({summary.expenseCount} expenses, {summary.incomeCount} income
                  {summary.investmentCount > 0 ? `, ${summary.investmentCount} investments` : ''}).
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="charts-section">
        <div className="analytics-card chart-card pie-chart-card">
          <div className="card-header">
            <h3>Category Distribution</h3>
            <span className="badge">All expenses</span>
          </div>
          <div className="chart-container tall">
            {analytics.categoryBreakdown && analytics.categoryBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.categoryBreakdown.map(c => ({ name: c.category, value: categoryAmount(c.amount) }))}
                    cx="50%"
                    cy="50%"
                    innerRadius={85}
                    outerRadius={115}
                    paddingAngle={3}
                    dataKey="value"
                    stroke="none"
                    cornerRadius={6}
                    animationBegin={0}
                    animationDuration={800}
                    animationEasing="ease-out"
                  >
                    {analytics.categoryBreakdown.map((entry) => (
                      <Cell key={entry.category} fill={getCategoryColor(entry.category)} style={{ outline: 'none' }} />
                    ))}
                  </Pie>
                  <RechartsTooltip content={<CustomPieTooltip />} cursor={{ fill: 'transparent' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-chart">
                <div className="empty-icon">📊</div>
                <p>No category data available</p>
              </div>
            )}
          </div>
        </div>

        <div className="analytics-card chart-card">
          <div className="card-header">
            <h3>Daily Spending Pattern</h3>
            <span className="badge">Day-by-Day</span>
          </div>
          <div className="chart-container tall">
            {analytics.dailySpending && analytics.dailySpending.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics.dailySpending}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ff7a87" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#ff7a87" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2fc98f" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#2fc98f" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E5EA" />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#8E8E93', fontSize: 12, fontWeight: 500 }}
                    tickMargin={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#8E8E93', fontSize: 12, fontWeight: 500 }}
                    tickMargin={10}
                    tickFormatter={formatAxisRupee}
                  />
                  <RechartsTooltip content={<CustomAreaTooltip />} cursor={{ stroke: '#C7C7CC', strokeWidth: 1, strokeDasharray: '4 4' }} />
                  <Area
                    type="monotone"
                    dataKey="expense"
                    stroke="#ff7a87"
                    strokeWidth={3}
                    fill="url(#colorExpense)"
                    activeDot={{ r: 6, fill: '#ff7a87', stroke: '#fff', strokeWidth: 2 }}
                    animationDuration={1200}
                    animationEasing="ease-in-out"
                  />
                  <Area
                    type="monotone"
                    dataKey="income"
                    stroke="#2fc98f"
                    strokeWidth={3}
                    fill="url(#colorIncome)"
                    activeDot={{ r: 6, fill: '#2fc98f', stroke: '#fff', strokeWidth: 2 }}
                    animationDuration={1200}
                    animationEasing="ease-in-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-chart">
                <div className="empty-icon">📈</div>
                <p>No daily spending data available</p>
              </div>
            )}
          </div>
        </div>
      </div>


    </div>
  );
}

export default Analytics;
