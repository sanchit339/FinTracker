import { Router, Request, Response } from 'express';
import pool from '../config/database.js';

const router = Router();

// Categories that represent asset allocation, not spending
const NON_EXPENSE_CATEGORIES = `('Investment')`;

interface TotalsRow {
    total_income: string | null;
    total_expenses: string | null;
    income_count: string;
    expense_count: string;
}

interface UniqueDaysRow {
    transaction_days: string;
}

interface CategoryRow {
    category: string | null;
    total_amount: string;
    transaction_count: string;
}

interface DailyRow {
    date: Date;
    daily_expenses: string | null;
    daily_income: string | null;
}

interface MonthlyTrendRow {
    month_key: string;
    total_income: string | null;
    total_expenses: string | null;
    total_invested: string | null;
    income_count: string;
    expense_count: string;
}

// Get all-time / multi-month analytics overview
router.get('/overview', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        // Month-by-month income, expenses, investments across all history
        const monthlyQuery = `
            SELECT
                TO_CHAR(DATE_TRUNC('month', t.transaction_date), 'YYYY-MM') as month_key,
                SUM(CASE WHEN t.type = 'CREDIT' THEN t.amount ELSE 0 END) as total_income,
                SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') NOT IN ${NON_EXPENSE_CATEGORIES} THEN t.amount ELSE 0 END) as total_expenses,
                SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') = 'Investment' THEN t.amount ELSE 0 END) as total_invested,
                COUNT(CASE WHEN t.type = 'CREDIT' THEN 1 END) as income_count,
                COUNT(CASE WHEN t.type = 'DEBIT' THEN 1 END) as expense_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1
            GROUP BY DATE_TRUNC('month', t.transaction_date)
            ORDER BY DATE_TRUNC('month', t.transaction_date) ASC
        `;

        const monthlyResult = await pool.query<MonthlyTrendRow>(monthlyQuery, [userId]);

        const monthlyTrends = monthlyResult.rows.map((row) => {
            const income = parseFloat(row.total_income || '0');
            const expenses = parseFloat(row.total_expenses || '0');
            const invested = parseFloat(row.total_invested || '0');
            const incomeCount = parseInt(row.income_count || '0', 10);
            const expenseCount = parseInt(row.expense_count || '0', 10);
            const [yearStr, monthStr] = row.month_key.split('-');
            const labelDate = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
            const label = labelDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

            return {
                month: row.month_key,
                label,
                income,
                expenses,
                savings: income - expenses,
                invested,
                incomeCount,
                expenseCount,
                totalTransactions: incomeCount + expenseCount
            };
        });

        // Lifetime category breakdown (expenses only, Investment excluded)
        const categoryQuery = `
            SELECT
                c.name as category,
                SUM(t.amount) as total_amount,
                COUNT(t.id) as transaction_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1
            AND t.type = 'DEBIT'
            AND COALESCE(c.name, '') NOT IN ${NON_EXPENSE_CATEGORIES}
            GROUP BY c.name
            ORDER BY total_amount DESC
        `;

        const categoryResult = await pool.query<CategoryRow>(categoryQuery, [userId]);

        const totalIncome = monthlyTrends.reduce((sum, m) => sum + m.income, 0);
        const totalExpenses = monthlyTrends.reduce((sum, m) => sum + m.expenses, 0);
        const totalInvested = monthlyTrends.reduce((sum, m) => sum + m.invested, 0);
        const totalTransactions = monthlyTrends.reduce((sum, m) => sum + m.totalTransactions, 0);
        const monthsWithData = monthlyTrends.length;
        const avgMonthlyIncome = monthsWithData > 0 ? totalIncome / monthsWithData : 0;
        const avgMonthlyExpenses = monthsWithData > 0 ? totalExpenses / monthsWithData : 0;
        const avgMonthlySavings = monthsWithData > 0 ? (totalIncome - totalExpenses) / monthsWithData : 0;

        const categoryBreakdown = categoryResult.rows.map((cat) => {
            const amount = parseFloat(cat.total_amount);
            return {
                category: cat.category || 'Uncategorized',
                amount,
                count: parseInt(cat.transaction_count, 10),
                percentage: totalExpenses > 0 ? parseFloat(((amount / totalExpenses) * 100).toFixed(1)) : 0
            };
        });

        const mostSpentCategory = categoryBreakdown.length > 0
            ? {
                category: categoryBreakdown[0].category,
                amount: categoryBreakdown[0].amount,
                percentage: categoryBreakdown[0].percentage
            }
            : null;

        // Best / worst months by savings
        let bestSavingsMonth: typeof monthlyTrends[0] | null = null;
        let worstSavingsMonth: typeof monthlyTrends[0] | null = null;
        let highestSpendMonth: typeof monthlyTrends[0] | null = null;

        for (const month of monthlyTrends) {
            if (!bestSavingsMonth || month.savings > bestSavingsMonth.savings) {
                bestSavingsMonth = month;
            }
            if (!worstSavingsMonth || month.savings < worstSavingsMonth.savings) {
                worstSavingsMonth = month;
            }
            if (!highestSpendMonth || month.expenses > highestSpendMonth.expenses) {
                highestSpendMonth = month;
            }
        }

        res.json({
            summary: {
                totalIncome,
                totalExpenses,
                totalSavings: totalIncome - totalExpenses,
                totalInvested,
                totalTransactions,
                monthsWithData,
                avgMonthlyIncome,
                avgMonthlyExpenses,
                avgMonthlySavings
            },
            monthlyTrends,
            categoryBreakdown,
            mostSpentCategory,
            highlights: {
                bestSavingsMonth,
                worstSavingsMonth,
                highestSpendMonth
            }
        });
    } catch (error) {
        console.error('Analytics overview error:', error);
        res.status(500).json({ error: 'Failed to fetch analytics overview' });
    }
});

// Get analytics stats
router.get('/stats', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const { startDate, endDate } = req.query;

        // Default to current month if no dates provided
        const now = new Date();
        const start = startDate ? new Date(startDate as string) : new Date(now.getFullYear(), now.getMonth(), 1);
        const end = endDate ? new Date(endDate as string) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

        // Total income and expenses — Investment is excluded from expenses
        // (it is asset allocation, not consumption spending).
        // Rent and Food & Dining ARE included as real expenses.
        const totalsQuery = `
            SELECT 
                SUM(CASE WHEN t.type = 'CREDIT' THEN t.amount ELSE 0 END) as total_income,
                SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') NOT IN ${NON_EXPENSE_CATEGORIES} THEN t.amount ELSE 0 END) as total_expenses,
                COUNT(CASE WHEN t.type = 'CREDIT' THEN 1 END) as income_count,
                COUNT(CASE WHEN t.type = 'DEBIT' THEN 1 END) as expense_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.transaction_date BETWEEN $2 AND $3
        `;

        const totalsResult = await pool.query<TotalsRow>(totalsQuery, [userId, start, end]);
        const totals = totalsResult.rows[0];

        const totalIncome = parseFloat(totals?.total_income || '0');
        const totalExpenses = parseFloat(totals?.total_expenses || '0');
        const savings = totalIncome - totalExpenses;

        // Average daily spending: based on actual days with expense transactions.
        // Excludes Investment (not spending).
        const uniqueDaysQuery = `
            SELECT COUNT(DISTINCT DATE(t.transaction_date)) as transaction_days
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.type = 'DEBIT'
            AND COALESCE(c.name, '') NOT IN ${NON_EXPENSE_CATEGORIES}
            AND t.transaction_date BETWEEN $2 AND $3
        `;

        const uniqueDaysResult = await pool.query<UniqueDaysRow>(uniqueDaysQuery, [userId, start, end]);
        const transactionDays = parseInt(uniqueDaysResult.rows[0]?.transaction_days || '1', 10) || 1;
        const avgDailySpending = totalExpenses / transactionDays;

        // Category breakdown — exclude Investment so the pie shows real spending only.
        const categoryQuery = `
            SELECT 
                c.name as category,
                SUM(t.amount) as total_amount,
                COUNT(t.id) as transaction_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.type = 'DEBIT'
            AND COALESCE(c.name, '') NOT IN ${NON_EXPENSE_CATEGORIES}
            AND t.transaction_date BETWEEN $2 AND $3
            GROUP BY c.name
            ORDER BY total_amount DESC
        `;

        const categoryResult = await pool.query<CategoryRow>(categoryQuery, [userId, start, end]);

        // Calculate percentages against total expenses (Investment excluded)
        const categoryBreakdown = categoryResult.rows.map(cat => ({
            category: cat.category || 'Uncategorized',
            amount: parseFloat(cat.total_amount),
            count: parseInt(cat.transaction_count, 10),
            percentage: totalExpenses > 0 ? ((parseFloat(cat.total_amount) / totalExpenses) * 100).toFixed(1) : '0.0'
        }));

        const topCategories = categoryBreakdown.slice(0, 5);
        const mostSpentCategory = categoryBreakdown.length > 0 ? categoryBreakdown[0] : null;

        // Investment totals — separate from expenses for the frontend to display
        const investmentQuery = `
            SELECT 
                COALESCE(SUM(t.amount), 0) as total_invested,
                COUNT(t.id) as investment_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.type = 'DEBIT'
            AND COALESCE(c.name, '') = 'Investment'
            AND t.transaction_date BETWEEN $2 AND $3
        `;

        const investmentResult = await pool.query(investmentQuery, [userId, start, end]);
        const totalInvested = parseFloat(investmentResult.rows[0]?.total_invested || '0');
        const investmentCount = parseInt(investmentResult.rows[0]?.investment_count || '0', 10);

        // Daily pattern — shows ALL expense categories (Rent, Food included) so
        // the chart reflects real cash outflow each day. Investment excluded.
        const dailyQuery = `
            SELECT 
                DATE(t.transaction_date) as date,
                SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') NOT IN ${NON_EXPENSE_CATEGORIES} THEN t.amount ELSE 0 END) as daily_expenses,
                SUM(CASE WHEN t.type = 'CREDIT' THEN t.amount ELSE 0 END) as daily_income
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.transaction_date BETWEEN $2 AND $3
            GROUP BY DATE(t.transaction_date)
            ORDER BY date ASC
        `;

        const dailyResult = await pool.query<DailyRow>(dailyQuery, [userId, start, end]);

        // Fill all days in the month (even days with no transactions)
        const dailySpending: { day: number; expense: number; income: number }[] = [];
        const endDay = new Date(end);

        const dataMap = new Map<number, { expense: number; income: number }>();
        dailyResult.rows.forEach(row => {
            if (row.date) {
                const dateKey = new Date(row.date).getDate();
                dataMap.set(dateKey, {
                    expense: parseFloat(row.daily_expenses || '0'),
                    income: parseFloat(row.daily_income || '0')
                });
            }
        });

        for (let day = 1; day <= endDay.getDate(); day++) {
            const data = dataMap.get(day) || { expense: 0, income: 0 };
            dailySpending.push({ day, expense: data.expense, income: data.income });
        }

        // Legacy: last 7 days with data (kept for backward compatibility)
        const dailyPattern = dailyResult.rows.slice(-7).map(day => ({
            date: day.date,
            expenses: parseFloat(day.daily_expenses || '0'),
            income: parseFloat(day.daily_income || '0')
        })).reverse();

        res.json({
            period: {
                start: start.toISOString(),
                end: end.toISOString(),
                days: transactionDays
            },
            summary: {
                totalIncome,
                totalExpenses,
                savings,
                avgDailySpending,
                totalInvested,
                investmentCount,
                incomeCount: parseInt(totals?.income_count || '0', 10),
                expenseCount: parseInt(totals?.expense_count || '0', 10),
                totalTransactions: parseInt(totals?.income_count || '0', 10) + parseInt(totals?.expense_count || '0', 10)
            },
            mostSpentCategory,
            categoryBreakdown,
            topCategories,
            dailyPattern,   // Legacy: last 7 days
            dailySpending   // Full month day-by-day
        });

    } catch (error) {
        console.error('Analytics stats error:', error);
        res.status(500).json({ error: 'Failed to fetch analytics data' });
    }
});

export default router;
