import { useState, useEffect } from 'react';
import {
  PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, BarChart, Bar, Legend
} from 'recharts';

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
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  useEffect(() => {
    if (viewMode === 'overview') {
      fetchOverview();
    } else {
      fetchMonthAnalytics();
    }
  }, [viewMode, selectedMonth]);

  const fetchOverview = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/analytics/overview', {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.ok) {
        const data = await response.json();
        setOverview(data);
      } else {
        setOverview(null);
      }
    } catch (error) {
      console.error('Error fetching analytics overview:', error);
      setOverview(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchMonthAnalytics = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');

      const [yearStr, monthStr] = selectedMonth.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const params = new URLSearchParams({
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString()
      });

      const response = await fetch(`/api/analytics/stats?${params}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.ok) {
        const data = await response.json();
        setAnalytics(data);
      } else {
        setAnalytics(null);
      }
    } catch (error) {
      console.error('Error fetching analytics:', error);
      setAnalytics(null);
    } finally {
      setLoading(false);
    }
  };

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

  const sharedStyles = `
        .analytics-page {
          padding: var(--spacing-xl);
          max-width: 1400px;
          margin: 0 auto;
        }

        .page-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: var(--spacing-xl);
          flex-wrap: wrap;
          gap: var(--spacing-md);
        }

        .header-content h1 {
          font-size: 2rem;
          font-weight: 700;
          color: var(--text-primary);
          margin: 0 0 0.25rem 0;
        }

        .subtitle {
          color: var(--text-secondary);
          font-size: var(--font-size-md);
          margin: 0;
        }

        .header-controls {
          display: flex;
          align-items: center;
          gap: var(--spacing-md);
          flex-wrap: wrap;
        }

        .view-toggle {
          display: flex;
          background: white;
          border: 1px solid var(--border-color);
          border-radius: var(--radius-lg);
          overflow: hidden;
        }

        .view-toggle button {
          border: none;
          background: transparent;
          padding: 0.6rem 1rem;
          font-size: var(--font-size-sm);
          font-weight: 600;
          color: var(--text-secondary);
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .view-toggle button.active {
          background: #111827;
          color: white;
        }

        .view-toggle button:hover:not(.active) {
          background: #F9FAFB;
          color: var(--text-primary);
        }

        .month-selector {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
          padding: var(--spacing-sm) var(--spacing-md);
          background: white;
          border: 1px solid var(--border-color);
          border-radius: var(--radius-lg);
        }

        .month-selector label {
          font-size: var(--font-size-sm);
          font-weight: 500;
          color: var(--text-secondary);
        }

        .month-input {
          border: none;
          background: none;
          font-size: var(--font-size-md);
          font-weight: 600;
          color: var(--text-primary);
          cursor: pointer;
        }

        .month-input:focus {
          outline: none;
        }

        .summary-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: var(--spacing-lg);
          margin-bottom: var(--spacing-xl);
        }

        .summary-card {
          background: white;
          padding: var(--spacing-lg);
          border-radius: var(--radius-lg);
          border: 1px solid var(--border-color);
          display: flex;
          align-items: center;
          gap: var(--spacing-md);
        }

        .summary-card.savings {
          background: linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%);
          border-color: #BBF7D0;
        }

        .summary-card.avg-spending {
          background: linear-gradient(135deg, #FEF2F2 0%, #FEE2E2 100%);
          border-color: #FECACA;
        }

        .summary-card.top-category {
          background: linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%);
          border-color: #BFDBFE;
        }

        .summary-card.transactions {
          background: linear-gradient(135deg, #F5F3FF 0%, #EDE9FE 100%);
          border-color: #DDD6FE;
        }

        .summary-card.income {
          background: linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%);
          border-color: #A7F3D0;
        }

        .summary-icon {
          width: 56px;
          height: 56px;
          border-radius: var(--radius-md);
          background: white;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.75rem;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
          flex-shrink: 0;
        }

        .summary-content {
          flex: 1;
          min-width: 0;
        }

        .summary-label {
          margin: 0 0 0.25rem 0;
          font-size: var(--font-size-sm);
          color: var(--text-secondary);
          font-weight: 500;
        }

        .summary-value {
          margin: 0 0 0.25rem 0;
          font-size: 1.5rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .summary-value.positive {
          color: #16A34A;
        }

        .summary-value.negative {
          color: #DC2626;
        }

        .summary-value-text {
          margin: 0 0 0.25rem 0;
          font-size: 1.125rem;
          font-weight: 700;
          color: var(--text-primary);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .summary-meta {
          margin: 0;
          font-size: var(--font-size-xs);
          color: var(--text-secondary);
        }

        .analytics-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
          gap: var(--spacing-lg);
        }

        .analytics-card {
          background: white;
          border: 1px solid var(--border-color);
          border-radius: var(--radius-lg);
          padding: var(--spacing-lg);
        }

        .card-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: var(--spacing-lg);
          padding-bottom: var(--spacing-md);
          border-bottom: 1px solid var(--border-color);
        }

        .card-header h3 {
          margin: 0;
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .badge {
          padding: 0.25rem 0.75rem;
          background: #F3F4F6;
          color: var(--text-secondary);
          border-radius: var(--radius-md);
          font-size: var(--font-size-xs);
          font-weight: 600;
        }

        .category-list {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-lg);
        }

        .category-item {
          position: relative;
          padding-bottom: var(--spacing-sm);
        }

        .category-info {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
          margin-bottom: 0.5rem;
        }

        .category-emoji {
          font-size: 1.5rem;
          width: 40px;
          height: 40px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #F9FAFB;
          border-radius: var(--radius-md);
        }

        .category-details {
          flex: 1;
          min-width: 0;
        }

        .category-name {
          display: block;
          font-weight: 600;
          color: var(--text-primary);
          font-size: var(--font-size-md);
        }

        .category-count {
          display: block;
          font-size: var(--font-size-xs);
          color: var(--text-secondary);
        }

        .category-stats {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 0.125rem;
        }

        .category-amount {
          font-weight: 700;
          color: var(--text-primary);
          font-size: var(--font-size-md);
        }

        .category-percentage {
          font-size: var(--font-size-xs);
          color: var(--text-secondary);
          font-weight: 600;
        }

        .category-bar {
          position: absolute;
          bottom: 0;
          left: 0;
          height: 4px;
          border-radius: 2px;
          transition: width 0.3s ease;
        }

        .insights-content {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-lg);
        }

        .insight-item {
          display: flex;
          gap: var(--spacing-md);
          padding: var(--spacing-md);
          background: #F9FAFB;
          border-radius: var(--radius-md);
        }

        .insight-icon {
          width: 40px;
          height: 40px;
          background: white;
          border-radius: var(--radius-md);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.25rem;
          flex-shrink: 0;
        }

        .insight-text {
          flex: 1;
        }

        .insight-text h4 {
          margin: 0 0 0.25rem 0;
          font-size: var(--font-size-md);
          font-weight: 600;
          color: var(--text-primary);
        }

        .insight-text p {
          margin: 0;
          font-size: var(--font-size-sm);
          color: var(--text-secondary);
          line-height: 1.5;
        }

        .empty-message {
          text-align: center;
          padding: var(--spacing-xl);
          color: var(--text-secondary);
        }

        .page-loading, .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 400px;
          gap: var(--spacing-md);
        }

        .empty-icon {
          font-size: 4rem;
          margin-bottom: var(--spacing-md);
        }

        .empty-state h3 {
          margin: 0;
          color: var(--text-primary);
          font-size: 1.25rem;
        }

        .empty-state p {
          margin: 0.5rem 0 0 0;
          color: var(--text-secondary);
        }

        .charts-section {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
          gap: var(--spacing-xl);
          margin-top: var(--spacing-xl);
        }

        .chart-card {
          min-height: 450px;
          background:
            radial-gradient(circle at 0% 0%, rgba(56, 189, 248, 0.09), transparent 35%),
            radial-gradient(circle at 100% 100%, rgba(16, 185, 129, 0.08), transparent 35%),
            #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: var(--radius-lg);
          overflow: hidden;
          box-shadow: 0 14px 34px rgba(15, 23, 42, 0.08);
        }

        .chart-card.full-width {
          grid-column: 1 / -1;
        }

        .chart-container {
          padding: var(--spacing-lg);
          display: flex;
          justify-content: center;
          align-items: center;
          background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
        }

        .empty-chart {
          text-align: center;
          padding: var(--spacing-xl);
          color: var(--text-secondary);
        }

        .empty-chart .empty-icon {
          font-size: 4rem;
          margin-bottom: var(--spacing-md);
          opacity: 0.5;
        }

        .empty-chart p {
          margin: 0;
          font-size: var(--font-size-md);
          font-weight: 500;
        }

        .months-table-wrap {
          overflow-x: auto;
        }

        .months-table {
          width: 100%;
          border-collapse: collapse;
          font-size: var(--font-size-sm);
        }

        .months-table th {
          text-align: left;
          padding: 0.75rem 1rem;
          color: var(--text-secondary);
          font-weight: 600;
          border-bottom: 1px solid var(--border-color);
          white-space: nowrap;
        }

        .months-table th.num,
        .months-table td.num {
          text-align: right;
        }

        .months-table td {
          padding: 0.85rem 1rem;
          border-bottom: 1px solid #F3F4F6;
          color: var(--text-primary);
          white-space: nowrap;
        }

        .months-table tbody tr {
          cursor: pointer;
          transition: background 0.12s ease;
        }

        .months-table tbody tr:hover {
          background: #F9FAFB;
        }

        .months-table .month-label {
          font-weight: 600;
        }

        .months-table .positive {
          color: #16A34A;
          font-weight: 600;
        }

        .months-table .negative {
          color: #DC2626;
          font-weight: 600;
        }

        .months-table .view-link {
          color: #2563EB;
          font-weight: 600;
          font-size: var(--font-size-xs);
        }

        @media (max-width: 1200px) {
          .charts-section {
            grid-template-columns: 1fr;
          }

          .chart-card {
            min-height: 360px;
          }

          .chart-card.full-width {
            grid-column: auto;
          }
        }

        @media (max-width: 768px) {
          .analytics-page {
            padding: var(--spacing-md);
          }

          .header-content h1 {
            font-size: 1.5rem;
          }

          .page-header {
            flex-direction: column;
            align-items: stretch;
          }

          .header-controls {
            width: 100%;
            flex-direction: column;
            align-items: stretch;
          }

          .view-toggle {
            width: 100%;
          }

          .view-toggle button {
            flex: 1;
          }

          .month-selector {
            width: 100%;
            justify-content: space-between;
          }

          .analytics-grid,
          .charts-section,
          .summary-grid {
            grid-template-columns: 1fr;
          }

          .summary-value {
            font-size: 1.25rem;
          }

          .chart-container {
            height: 260px !important;
          }

          .chart-card {
            min-height: auto;
          }

          .months-table {
            min-width: 540px;
          }

          .category-item {
            display: grid;
            grid-template-columns: auto 1fr auto;
            grid-template-rows: auto auto;
            gap: var(--spacing-sm);
          }

          .category-info {
            grid-column: 1 / 3;
          }

          .category-stats {
            grid-column: 3;
            grid-row: 1;
          }

          .category-bar {
            grid-column: 1 / -1;
            position: relative;
          }
        }

        @media (max-width: 480px) {
          .summary-card {
            flex-direction: column;
            text-align: center;
          }

          .summary-content {
            width: 100%;
          }

          .view-toggle button {
            padding: 0.55rem 0.5rem;
            font-size: 0.8rem;
          }
        }
  `;

  if (loading) {
    return (
      <div className="analytics-page">
        <div className="page-loading">
          <div className="spinner"></div>
          <p>Loading analytics...</p>
        </div>
        <style>{sharedStyles}</style>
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
              <div className="view-toggle">
                <button className="active" type="button">Overview</button>
                <button type="button" onClick={() => setViewMode('month')}>Month Detail</button>
              </div>
            </div>
          </div>
          <div className="empty-state">
            <div className="empty-icon">📊</div>
            <h3>No analytics data available</h3>
            <p>Sync your Gmail to start seeing insights across months</p>
          </div>
          <style>{sharedStyles}</style>
        </div>
      );
    }

    const { summary, monthlyTrends, mostSpentCategory, highlights } = overview;
    const fixedBreakdown = (overview.categoryBreakdown || []).filter(
      cat => cat.category === 'Rent' || cat.category === 'Food & Dining'
    );
    const variableBreakdown = (overview.categoryBreakdown || []).filter(
      cat => cat.category !== 'Rent' && cat.category !== 'Food & Dining'
    );
    const chartTrends = monthlyTrends.map((m) => ({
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
            <div className="view-toggle">
              <button className="active" type="button">Overview</button>
              <button type="button" onClick={() => setViewMode('month')}>Month Detail</button>
            </div>
          </div>
        </div>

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

          <div className="summary-card" style={{ background: 'linear-gradient(135deg, #F0FFF4 0%, #DCFCE7 100%)', borderColor: '#86EFAC' }}>
            <div className="summary-icon">📈</div>
            <div className="summary-content">
              <p className="summary-label">Total Invested</p>
              <h3 className="summary-value" style={{ color: '#15803D' }}>{formatCurrency(summary.totalInvested)}</h3>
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
        <div className="charts-section" style={{ marginTop: 0 }}>
          <div className="analytics-card chart-card full-width">
            <div className="card-header">
              <h3>Month-over-Month Trends</h3>
              <span className="badge">Income vs Expenses</span>
            </div>
            <div className="chart-container" style={{ height: '380px', position: 'relative' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartTrends} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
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
                    tickFormatter={(val) => `₹${val >= 1000 ? (val / 1000) + 'k' : val}`}
                  />
                  <RechartsTooltip content={<CustomMonthlyTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                  <Legend />
                  <Bar dataKey="Income" fill="#2fc98f" radius={[6, 6, 0, 0]} maxBarSize={40} />
                  <Bar dataKey="Expenses" fill="#ff7a87" radius={[6, 6, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="analytics-card chart-card full-width">
            <div className="card-header">
              <h3>Savings Trend</h3>
              <span className="badge">All Months</span>
            </div>
            <div className="chart-container" style={{ height: '320px', position: 'relative' }}>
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
                    tickFormatter={(val) => `₹${val >= 1000 || val <= -1000 ? (val / 1000) + 'k' : val}`}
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
                {variableBreakdown.slice(0, 8).map((cat, idx) => (
                  <div key={idx} className="category-item">
                    <div className="category-info">
                      <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                      <div className="category-details">
                        <span className="category-name">{cat.category}</span>
                        <span className="category-count">{cat.count} transactions</span>
                      </div>
                    </div>
                    <div className="category-stats">
                      <span className="category-amount">{formatCurrency(typeof cat.amount === 'string' ? parseFloat(cat.amount) : cat.amount)}</span>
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
              <div className="fixed-expenses-section" style={{ marginTop: '32px', paddingTop: '24px', borderTop: '1px solid var(--border-color)' }}>
                <div className="card-header" style={{ marginBottom: '16px', borderBottom: 'none', paddingBottom: '0' }}>
                  <h3>Fixed &amp; Essential</h3>
                  <span className="badge">Rent &amp; Food</span>
                </div>
                <div className="category-list">
                  {fixedBreakdown.map((cat, idx) => (
                    <div key={idx} className="category-item">
                      <div className="category-info">
                        <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                        <div className="category-details">
                          <span className="category-name">{cat.category}</span>
                          <span className="category-count">{cat.count} transactions</span>
                        </div>
                      </div>
                      <div className="category-stats">
                        <span className="category-amount">{formatCurrency(typeof cat.amount === 'string' ? parseFloat(cat.amount) : cat.amount)}</span>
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

              {highlights.highestSpendMonth && (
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

              {highlights.worstSavingsMonth && (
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
              <span className="badge">All Time</span>
            </div>
            <div className="chart-container" style={{ height: '380px', position: 'relative' }}>
              {variableBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={variableBreakdown.map(c => ({
                        name: c.category,
                        value: typeof c.amount === 'string' ? parseFloat(c.amount) : c.amount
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
                      {variableBreakdown.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={getCategoryColor(entry.category)} style={{ outline: 'none' }} />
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
                    <tr key={m.month} onClick={() => openMonthDetail(m.month)}>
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

        <style>{sharedStyles}</style>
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
            <div className="view-toggle">
              <button type="button" onClick={() => setViewMode('overview')}>Overview</button>
              <button className="active" type="button">Month Detail</button>
            </div>
            <div className="month-selector">
              <label htmlFor="month">Month:</label>
              <input
                type="month"
                id="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                max={`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`}
                className="month-input"
              />
            </div>
          </div>
        </div>
        <div className="empty-state">
          <div className="empty-icon">📊</div>
          <h3>No analytics data for this month</h3>
          <p>Sync your Gmail or pick another month</p>
        </div>
        <style>{sharedStyles}</style>
      </div>
    );
  }

  const { summary, mostSpentCategory } = analytics;

  const fixedBreakdown = (analytics.categoryBreakdown || []).filter(
    cat => cat.category === 'Rent' || cat.category === 'Food & Dining'
  );

  const variableBreakdown = (analytics.categoryBreakdown || []).filter(
    cat => cat.category !== 'Rent' && cat.category !== 'Food & Dining'
  );

  return (
    <div className="analytics-page">
      <div className="page-header">
        <div className="header-content">
          <h1>Monthly Analytics</h1>
          <p className="subtitle">Single-month spending insights and trends</p>
        </div>
        <div className="header-controls">
          <div className="view-toggle">
            <button type="button" onClick={() => setViewMode('overview')}>Overview</button>
            <button className="active" type="button">Month Detail</button>
          </div>
          <div className="month-selector">
            <label htmlFor="month">Month:</label>
            <input
              type="month"
              id="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              max={`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`}
              className="month-input"
            />
          </div>
        </div>
      </div>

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
            </p>
          </div>
        </div>

        <div className="summary-card" style={{ background: 'linear-gradient(135deg, #F0FFF4 0%, #DCFCE7 100%)', borderColor: '#86EFAC' }}>
          <div className="summary-icon">📈</div>
          <div className="summary-content">
            <p className="summary-label">Invested</p>
            <h3 className="summary-value" style={{ color: '#15803D' }}>{formatCurrency(summary.totalInvested)}</h3>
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
              {variableBreakdown.slice(0, 8).map((cat, idx) => (
                <div key={idx} className="category-item">
                  <div className="category-info">
                    <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                    <div className="category-details">
                      <span className="category-name">{cat.category}</span>
                      <span className="category-count">{cat.count} transactions</span>
                    </div>
                  </div>
                  <div className="category-stats">
                    <span className="category-amount">{formatCurrency(typeof cat.amount === 'string' ? parseFloat(cat.amount) : cat.amount)}</span>
                    <span className="category-percentage">{cat.percentage}%</span>
                  </div>
                  <div
                    className="category-bar"
                    style={{
                      width: `${cat.percentage}%`,
                      backgroundColor: getCategoryColor(cat.category)
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {fixedBreakdown.length > 0 && (
            <div className="fixed-expenses-section" style={{ marginTop: '32px', paddingTop: '24px', borderTop: '1px solid var(--border-color)' }}>
              <div className="card-header" style={{ marginBottom: '16px', borderBottom: 'none', paddingBottom: '0' }}>
                <h3>Fixed &amp; Essential</h3>
                <span className="badge">Rent &amp; Food</span>
              </div>
              <div className="category-list">
                {fixedBreakdown.map((cat, idx) => (
                  <div key={idx} className="category-item">
                    <div className="category-info">
                      <span className="category-emoji">{getCategoryEmoji(cat.category)}</span>
                      <div className="category-details">
                        <span className="category-name">{cat.category}</span>
                        <span className="category-count">{cat.count} transactions</span>
                      </div>
                    </div>
                    <div className="category-stats">
                      <span className="category-amount">{formatCurrency(typeof cat.amount === 'string' ? parseFloat(cat.amount) : cat.amount)}</span>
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
                  ({summary.expenseCount} expenses, {summary.incomeCount} income).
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
            <span className="badge">Excl. Investment</span>
          </div>
          <div className="chart-container" style={{ height: '380px', position: 'relative' }}>
            {variableBreakdown && variableBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={variableBreakdown.map(c => ({ name: c.category, value: typeof c.amount === 'string' ? parseFloat(c.amount) : c.amount }))}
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
                    {variableBreakdown.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={getCategoryColor(entry.category)} style={{ outline: 'none' }} />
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
          <div className="chart-container" style={{ height: '380px', position: 'relative' }}>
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
                    tickFormatter={(val) => `₹${val >= 1000 ? (val / 1000) + 'k' : val}`}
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

      <style>{sharedStyles}</style>
    </div>
  );
}

export default Analytics;
