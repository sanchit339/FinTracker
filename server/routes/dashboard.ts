import { Router, Request, Response } from 'express';
import pool from '../config/database.js';
import { NON_REPAYMENT_SQL } from '../services/creditCardRepayment.js';
import { STORED_IST_SQL, istMonthKey, istMonthRange } from '../services/istTime.js';

const router = Router();

// Get dashboard statistics
router.get('/stats', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        // Current IST month, compared against the stored UTC timestamp converted to IST.
        const { start: startOfMonth, endExclusive: endOfMonth } = istMonthRange(istMonthKey());

        // Get monthly stats — join categories to split out Investment from expenses
        const statsResult = await pool.query(
            `SELECT
                COUNT(*) as total_transactions,
                COALESCE(SUM(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END), 0) as total_income,
                COALESCE(SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') != 'Investment' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END), 0) as total_expenses,
                COALESCE(SUM(CASE WHEN t.type = 'DEBIT' AND COALESCE(c.name, '') = 'Investment' THEN t.amount ELSE 0 END), 0) as total_invested
             FROM transactions t
             LEFT JOIN categories c ON t.category_id = c.id
             WHERE t.user_id = $1
             AND ${STORED_IST_SQL} >= $2::timestamp
             AND ${STORED_IST_SQL} < $3::timestamp`,
            [userId, startOfMonth, endOfMonth]
        );

        const stats = statsResult.rows[0];
        const totalIncome = parseFloat(stats?.total_income || '0') || 0;
        const totalExpenses = parseFloat(stats?.total_expenses || '0') || 0;
        const totalInvested = parseFloat(stats?.total_invested || '0') || 0;

        // Get account balances
        const accountsResult = await pool.query(
            `SELECT COALESCE(SUM(current_balance), 0) as total_balance 
             FROM accounts 
             WHERE user_id = $1`,
            [userId]
        );

        const totalBalance = parseFloat(accountsResult.rows[0]?.total_balance || '0') || 0;

        res.json({
            totalBalance: totalBalance,
            monthlyIncome: totalIncome,
            monthlyExpenses: totalExpenses,
            monthlyInvested: totalInvested,
            transactionCount: parseInt(stats?.total_transactions || '0', 10) || 0,
            netCashFlow: totalIncome - totalExpenses
        });

    } catch (error) {
        console.error('Get dashboard stats error:', error);
        res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
    }
});

export default router;
