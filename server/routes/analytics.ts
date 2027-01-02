import { Router, Request, Response } from 'express';
import pool from '../config/database.js';
import { NON_REPAYMENT_SQL } from '../services/creditCardRepayment.js';
import { STORED_IST_SQL, STORED_UTC_INSTANT_SQL, istMonthKey } from '../services/istTime.js';
import { buildCardSummary } from '../services/cardSummary.js';

const router = Router();

// Investments are asset allocation; card repayments are transfers between own accounts.
const NON_EXPENSE_FILTER = `(COALESCE(c.name, '') != 'Investment' AND ${NON_REPAYMENT_SQL})`;
const MONTH_KEY_RE = /^(\d{4})-(\d{2})$/;

interface TotalsRow {
    total_repayments: string | null;
    repayment_count: string;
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
    day: string | number;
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
    investment_count: string;
}

interface CalendarMonthRange {
    start: string;
    endExclusive: string;
    daysInMonth: number;
    year: number;
    month: number;
}

function pad2(value: number): string {
    return String(value).padStart(2, '0');
}

/** Inclusive calendar month as [start, next-month) date strings — no timezone shift. */
function calendarMonthRange(year: number, month: number): CalendarMonthRange {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return {
        start: `${year}-${pad2(month)}-01`,
        endExclusive: `${nextYear}-${pad2(nextMonth)}-01`,
        daysInMonth: new Date(Date.UTC(year, month, 0)).getUTCDate(),
        year,
        month
    };
}

function parseMonthQuery(monthParam: unknown): CalendarMonthRange | null {
    if (typeof monthParam !== 'string') return null;
    const match = MONTH_KEY_RE.exec(monthParam);
    if (!match) return null;
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    if (month < 1 || month > 12) return null;
    return calendarMonthRange(year, month);
}

const REPAYMENT_SQL = '(NOT ' + NON_REPAYMENT_SQL + ')';

// Card spend and repayments for the per-card chart. Period bounds are optional.
async function loadCardSummary(userId: number, start?: string, endExclusive?: string) {
    const result = await pool.query(
        `
            SELECT
                t.id,
                t.type,
                t.amount,
                ${STORED_UTC_INSTANT_SQL} AS transaction_date,
                t.description,
                t.merchant,
                a.bank_name,
                a.account_number_masked,
                c.name AS category_name,
                c.user_id AS category_user_id,
                c.is_system AS category_is_system
            FROM transactions t
            LEFT JOIN accounts a ON t.account_id = a.id
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1
        `,
        [userId]
    );
    let confirmations: any[] = [];
    try {
        const conf = await pool.query(
            `SELECT id, provider, kind, amount, card_bank, last4, paid_at AT TIME ZONE 'UTC' AS paid_at, reference
             FROM card_payment_confirmations
             WHERE user_id = $1`,
            [userId]
        );
        confirmations = conf.rows;
    } catch (error: any) {
        if (error?.code !== '42P01') throw error;
    }
    return buildCardSummary(result.rows, start && endExclusive ? { start, endExclusive } : undefined, confirmations);
}

// Show repayments separately, like investments, without including them in spending.
// Only debits are counted: AU card credits record the other side of the same payment.
function appendRepaymentCategory<T>(categories: T[], repayments: { total: number; count: number }) {
    if (repayments.count === 0) return categories;
    return [
        ...categories,
        {
            category: 'Credit Card Bill',
            amount: repayments.total,
            count: repayments.count,
            percentage: 0,
            excludedFromSpending: true
        }
    ];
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
                TO_CHAR(DATE_TRUNC('month', ${STORED_IST_SQL}), 'YYYY-MM') as month_key,
                SUM(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END) as total_income,
                SUM(CASE WHEN t.type = 'DEBIT' AND ${NON_EXPENSE_FILTER} THEN t.amount ELSE 0 END) as total_expenses,
                SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') = 'Investment' THEN t.amount ELSE 0 END) as total_invested,
                COUNT(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN 1 END) as income_count,
                COUNT(CASE WHEN t.type = 'DEBIT' AND ${NON_EXPENSE_FILTER} THEN 1 END) as expense_count,
                COUNT(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') = 'Investment' THEN 1 END) as investment_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1
            GROUP BY DATE_TRUNC('month', ${STORED_IST_SQL})
            ORDER BY DATE_TRUNC('month', ${STORED_IST_SQL}) ASC
        `;

        const categoryQuery = `
            SELECT
                c.name as category,
                SUM(t.amount) as total_amount,
                COUNT(t.id) as transaction_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1
            AND t.type = 'DEBIT'
            AND ${NON_EXPENSE_FILTER}
            GROUP BY c.name
            ORDER BY total_amount DESC
        `;

        const overviewRepaymentQuery = `
            SELECT
                COALESCE(SUM(t.amount), 0) as total_repayments,
                COUNT(t.id) as repayment_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1
            AND t.type = 'DEBIT'
            AND ${REPAYMENT_SQL}
        `;

        const [monthlyResult, categoryResult, repaymentResult] = await Promise.all([
            pool.query<MonthlyTrendRow>(monthlyQuery, [userId]),
            pool.query<CategoryRow>(categoryQuery, [userId]),
            pool.query(overviewRepaymentQuery, [userId])
        ]);
        const creditCardRepayments = {
            total: parseFloat(repaymentResult.rows[0]?.total_repayments || '0'),
            count: parseInt(repaymentResult.rows[0]?.repayment_count || '0', 10)
        };

        const monthlyTrends = monthlyResult.rows.map((row) => {
            const income = parseFloat(row.total_income || '0');
            const expenses = parseFloat(row.total_expenses || '0');
            const invested = parseFloat(row.total_invested || '0');
            const incomeCount = parseInt(row.income_count || '0', 10);
            const expenseCount = parseInt(row.expense_count || '0', 10);
            const investmentCount = parseInt(row.investment_count || '0', 10);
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
                totalTransactions: incomeCount + expenseCount + investmentCount
            };
        });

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
            categoryBreakdown: appendRepaymentCategory(categoryBreakdown, creditCardRepayments),
            creditCardRepayments,
            cardSummary: await loadCardSummary(userId),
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

        const { startDate, month } = req.query;

        if (month !== undefined && !parseMonthQuery(month)) {
            return res.status(400).json({ error: 'Invalid month. Use YYYY-MM.' });
        }

        const now = new Date();
        const range =
            parseMonthQuery(month) ||
            parseMonthQuery(typeof startDate === 'string' ? startDate.slice(0, 7) : null) ||
            calendarMonthRange(...istMonthKey(now).split('-').map(Number) as [number, number]);

        // Half-open [start, next-month) so IST/UTC conversion cannot pull in the
        // previous month or drop the last evening of the selected month.
        const { start, endExclusive, daysInMonth } = range;
        const queryParams = [userId, start, endExclusive];

        // Total income and expenses — Investment is excluded from expenses
        // (it is asset allocation, not consumption spending).
        // Rent and Food & Dining ARE included as real expenses.
        // Credit card repayments are excluded from both income and expenses.
        const totalsQuery = `
            SELECT 
                SUM(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END) as total_income,
                SUM(CASE WHEN t.type = 'DEBIT' AND ${NON_EXPENSE_FILTER} THEN t.amount ELSE 0 END) as total_expenses,
                COUNT(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN 1 END) as income_count,
                COUNT(CASE WHEN t.type = 'DEBIT' AND ${NON_EXPENSE_FILTER} THEN 1 END) as expense_count,
                COALESCE(SUM(CASE WHEN t.type = 'DEBIT' AND ${REPAYMENT_SQL} THEN t.amount ELSE 0 END), 0) as total_repayments,
                COUNT(CASE WHEN t.type = 'DEBIT' AND ${REPAYMENT_SQL} THEN 1 END) as repayment_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND ${STORED_IST_SQL} >= $2::timestamp
            AND ${STORED_IST_SQL} < $3::timestamp
        `;

        const uniqueDaysQuery = `
            SELECT COUNT(DISTINCT DATE(${STORED_IST_SQL})) as transaction_days
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.type = 'DEBIT'
            AND ${NON_EXPENSE_FILTER}
            AND ${STORED_IST_SQL} >= $2::timestamp
            AND ${STORED_IST_SQL} < $3::timestamp
        `;

        const categoryQuery = `
            SELECT 
                c.name as category,
                SUM(t.amount) as total_amount,
                COUNT(t.id) as transaction_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.type = 'DEBIT'
            AND ${NON_EXPENSE_FILTER}
            AND ${STORED_IST_SQL} >= $2::timestamp
            AND ${STORED_IST_SQL} < $3::timestamp
            GROUP BY c.name
            ORDER BY total_amount DESC
        `;

        const investmentQuery = `
            SELECT 
                COALESCE(SUM(t.amount), 0) as total_invested,
                COUNT(t.id) as investment_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND t.type = 'DEBIT'
            AND COALESCE(c.name, '') = 'Investment'
            AND ${STORED_IST_SQL} >= $2::timestamp
            AND ${STORED_IST_SQL} < $3::timestamp
        `;

        // EXTRACT(DAY) stays in the DB calendar so JS timezone conversion cannot
        // shift a midnight timestamp onto the previous/next day.
        const dailyQuery = `
            SELECT 
                EXTRACT(DAY FROM ${STORED_IST_SQL})::int as day,
                SUM(CASE WHEN t.type = 'DEBIT' AND ${NON_EXPENSE_FILTER} THEN t.amount ELSE 0 END) as daily_expenses,
                SUM(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END) as daily_income
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = $1 
            AND ${STORED_IST_SQL} >= $2::timestamp
            AND ${STORED_IST_SQL} < $3::timestamp
            GROUP BY EXTRACT(DAY FROM ${STORED_IST_SQL})
            ORDER BY day ASC
        `;

        const [totalsResult, uniqueDaysResult, categoryResult, investmentResult, dailyResult] =
            await Promise.all([
                pool.query<TotalsRow>(totalsQuery, queryParams),
                pool.query<UniqueDaysRow>(uniqueDaysQuery, queryParams),
                pool.query<CategoryRow>(categoryQuery, queryParams),
                pool.query(investmentQuery, queryParams),
                pool.query<DailyRow>(dailyQuery, queryParams)
            ]);

        const totals = totalsResult.rows[0];
        const totalIncome = parseFloat(totals?.total_income || '0');
        const totalExpenses = parseFloat(totals?.total_expenses || '0');
        const savings = totalIncome - totalExpenses;
        const transactionDays = parseInt(uniqueDaysResult.rows[0]?.transaction_days || '1', 10) || 1;
        const avgDailySpending = totalExpenses / transactionDays;

        const categoryBreakdown = categoryResult.rows.map(cat => ({
            category: cat.category || 'Uncategorized',
            amount: parseFloat(cat.total_amount),
            count: parseInt(cat.transaction_count, 10),
            percentage: totalExpenses > 0
                ? parseFloat(((parseFloat(cat.total_amount) / totalExpenses) * 100).toFixed(1))
                : 0
        }));

        const topCategories = categoryBreakdown.slice(0, 5);
        const mostSpentCategory = categoryBreakdown.length > 0 ? categoryBreakdown[0] : null;
        const totalInvested = parseFloat(investmentResult.rows[0]?.total_invested || '0');
        const investmentCount = parseInt(investmentResult.rows[0]?.investment_count || '0', 10);
        const creditCardRepayments = {
            total: parseFloat(totals?.total_repayments || '0'),
            count: parseInt(totals?.repayment_count || '0', 10)
        };
        const incomeCount = parseInt(totals?.income_count || '0', 10);
        const expenseCount = parseInt(totals?.expense_count || '0', 10);

        const dataMap = new Map<number, { expense: number; income: number }>();
        dailyResult.rows.forEach(row => {
            const day = Number(row.day);
            if (!Number.isInteger(day) || day < 1 || day > daysInMonth) return;
            dataMap.set(day, {
                expense: parseFloat(row.daily_expenses || '0'),
                income: parseFloat(row.daily_income || '0')
            });
        });

        const dailySpending: { day: number; expense: number; income: number }[] = [];
        for (let day = 1; day <= daysInMonth; day++) {
            const data = dataMap.get(day) || { expense: 0, income: 0 };
            dailySpending.push({ day, expense: data.expense, income: data.income });
        }

        // Legacy: last 7 days with data (kept for backward compatibility)
        const dailyPattern = dailyResult.rows.slice(-7).map(row => ({
            date: `${start.slice(0, 8)}${pad2(Number(row.day))}`,
            expenses: parseFloat(row.daily_expenses || '0'),
            income: parseFloat(row.daily_income || '0')
        })).reverse();

        res.json({
            period: {
                start,
                end: endExclusive,
                days: transactionDays
            },
            summary: {
                totalIncome,
                totalExpenses,
                savings,
                avgDailySpending,
                totalInvested,
                investmentCount,
                incomeCount,
                expenseCount,
                totalTransactions: incomeCount + expenseCount + investmentCount
            },
            mostSpentCategory,
            categoryBreakdown: appendRepaymentCategory(categoryBreakdown, creditCardRepayments),
            creditCardRepayments,
            cardSummary: await loadCardSummary(userId, start, endExclusive),
            topCategories,
            dailyPattern,
            dailySpending
        });

    } catch (error) {
        console.error('Analytics stats error:', error);
        res.status(500).json({ error: 'Failed to fetch analytics data' });
    }
});

export default router;
