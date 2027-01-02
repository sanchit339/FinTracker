import { Router, Request, Response } from 'express';
import pool from '../config/database.js';
import { NON_REPAYMENT_SQL } from '../services/creditCardRepayment.js';

const router = Router();

// Get recent transactions across all accounts with pagination
router.get('/transactions/recent', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const {
            limit = '20',
            offset = '0',
            startDate,
            endDate,
            type,  // DEBIT or CREDIT
            search, // Search term
            categoryId, // Explicit category filter
            bank // Explicit bank_name filter
        } = req.query;

        let whereClause = `WHERE t.user_id = $1`;
        const params: any[] = [userId];
        let paramCount = 1;

        // Calendar dates are IST. Convert only the bounds to stored UTC clocks
        // so the timestamp index remains usable. Keep legacy timestamp inputs.
        const calendarDay = /^\d{4}-\d{2}-\d{2}$/;
        if (startDate) {
            paramCount++;
            whereClause += typeof startDate === 'string' && calendarDay.test(startDate)
                ? ` AND t.transaction_date >= (($${paramCount}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC')`
                : ` AND t.transaction_date >= $${paramCount}`;
            params.push(startDate);
        }

        if (endDate) {
            paramCount++;
            whereClause += typeof endDate === 'string' && calendarDay.test(endDate)
                ? ` AND t.transaction_date < ((($${paramCount}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC')`
                : ` AND t.transaction_date <= $${paramCount}`;
            params.push(endDate);
        }

        // Add type filter if provided
        if (type && (type === 'DEBIT' || type === 'CREDIT')) {
            paramCount++;
            whereClause += ` AND t.type = $${paramCount}`;
            params.push(type);
        }

        // Add search filter if provided
        if (search) {
            paramCount++;
            whereClause += ` AND (t.description ILIKE $${paramCount} OR c.name ILIKE $${paramCount} OR a.bank_name ILIKE $${paramCount})`;
            params.push(`%${search}%`);
        }

        // Add explicit category filter
        if (categoryId && categoryId !== 'null') {
            paramCount++;
            whereClause += ` AND t.category_id = $${paramCount}`;
            params.push(categoryId);
        }

        // Add explicit bank filter
        if (bank && typeof bank === 'string' && bank !== 'ALL') {
            paramCount++;
            whereClause += ` AND a.bank_name = $${paramCount}`;
            params.push(bank);
        }

        const baseJoins = `
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            LEFT JOIN accounts a ON t.account_id = a.id
        `;

        // 1. Data Query (with pagination)
        const query = `
            SELECT t.*, 
                   t.transaction_date AT TIME ZONE 'UTC' AS ledger_timestamp,
                   c.name as category_name, 
                   a.bank_name,
                   a.account_number_masked
            ${baseJoins}
            ${whereClause}
            ORDER BY t.transaction_date DESC, t.created_at DESC
            LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}
        `;
        const queryParams = [...params, parseInt(limit as string, 10), parseInt(offset as string, 10)];
        const resultPromise = pool.query(query, queryParams);

        // 2. Count Query
        const countQuery = `
            SELECT COUNT(*) as count
            ${baseJoins}
            ${whereClause}
        `;
        const countPromise = pool.query(countQuery, params);

        // 3. Aggregate Query
        const aggregateQuery = `
            SELECT 
                COALESCE(SUM(CASE WHEN t.type = 'CREDIT' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END), 0) as total_income,
                COALESCE(SUM(CASE WHEN t.type = 'DEBIT' AND ${NON_REPAYMENT_SQL} THEN t.amount ELSE 0 END), 0) as total_expenses
            ${baseJoins}
            ${whereClause}
        `;
        const aggregatePromise = pool.query(aggregateQuery, params);

        // Execute queries concurrently
        const [result, countResult, aggregateResult] = await Promise.all([resultPromise, countPromise, aggregatePromise]);

        const totalCount = parseInt(countResult.rows[0]?.count || '0', 10);
        const aggregates = aggregateResult.rows[0];

        res.json({
            transactions: result.rows,
            pagination: {
                total: totalCount,
                limit: parseInt(limit as string, 10),
                offset: parseInt(offset as string, 10),
                hasMore: (parseInt(offset as string, 10) + parseInt(limit as string, 10)) < totalCount
            },
            aggregates: {
                totalIncome: parseFloat(aggregates?.total_income || '0'),
                totalExpenses: parseFloat(aggregates?.total_expenses || '0')
            }
        });
    } catch (error) {
        console.error('Get recent transactions error:', error);
        res.status(500).json({ error: 'Failed to fetch recent transactions' });
    }
});

// List linked accounts
router.get('/accounts', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const result = await pool.query(
            'SELECT * FROM linked_accounts WHERE user_id = $1 AND is_active = true ORDER BY linked_at DESC',
            [userId]
        );

        res.json({ accounts: result.rows });
    } catch (error) {
        console.error('List accounts error:', error);
        res.status(500).json({ error: 'Failed to list accounts' });
    }
});

// Link a bank account (for testing - manual link)
router.post('/accounts/link', async (req: Request, res: Response) => {
    try {
        const { bankName, accountType, consentId } = req.body;
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        // Generate mock account ID
        const accountId = `acc_${bankName.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}`;

        const result = await pool.query(
            `INSERT INTO linked_accounts (user_id, consent_id, account_id, fip_id, bank_name, account_type, masked_account_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
            [userId, consentId || null, accountId, bankName, bankName, accountType || 'SAVINGS', `****${Math.floor(Math.random() * 10000)}`]
        );

        res.json({
            message: 'Account linked successfully',
            account: result.rows[0]
        });
    } catch (error) {
        console.error('Link account error:', error);
        res.status(500).json({ error: 'Failed to link account' });
    }
});

// Get available banks for the user
router.get('/banks', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const result = await pool.query(
            `SELECT DISTINCT bank_name
             FROM accounts
             WHERE user_id = $1 AND bank_name IS NOT NULL AND bank_name <> ''
             ORDER BY bank_name ASC`,
            [userId]
        );
        res.json({ banks: result.rows.map((r: { bank_name: string }) => r.bank_name) });
    } catch (error) {
        console.error('Fetch banks error:', error);
        res.status(500).json({ error: 'Failed to fetch banks' });
    }
});

// Get available categories (system + user's custom categories if any)
router.get('/categories', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const result = await pool.query(
            `SELECT DISTINCT ON (name) id, name, color, icon, is_system
             FROM categories
             WHERE user_id = $1 OR (user_id IS NULL AND is_system)
             ORDER BY name, is_system DESC, id`,
            [userId]
        );
        res.json({ categories: result.rows });
    } catch (error) {
        console.error('Fetch categories error:', error);
        res.status(500).json({ error: 'Failed to fetch categories' });
    }
});

// Custom categories are private. Never accept an owner or system flag from the client.
router.post('/categories', async (req: Request, res: Response) => {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const raw = req.body?.name;
    const name = typeof raw === 'string' ? raw.trim().replace(/\s+/gu, ' ') : '';
    if (!name || Array.from(name).length > 100 || /[\x00-\x1f\x7f]/.test(name)) {
        return res.status(400).json({ error: 'Enter a category name of 1 to 100 characters.' });
    }

    try {
        // The partial unique index also protects simultaneous submissions.
        const result = await pool.query(
            `INSERT INTO categories (user_id, name, is_system)
             SELECT $1, $2::text, false
             WHERE lower($2) NOT IN ('investment', 'investments', 'uncategorized')
               AND NOT EXISTS (
                   SELECT 1 FROM categories
                   WHERE user_id IS NULL
                     AND lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))) = lower($2)
               )
             ON CONFLICT (user_id, lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))))
                 WHERE user_id IS NOT NULL DO NOTHING
             RETURNING id, name, color, icon, is_system`,
            [userId, name]
        );
        if (!result.rows.length) {
            return res.status(409).json({ error: 'This category already exists or is reserved.' });
        }
        res.status(201).json({ category: result.rows[0] });
    } catch {
        res.status(500).json({ error: 'Could not create category.' });
    }
});

// Update transaction category
router.put('/transactions/:id/category', async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { categoryId } = req.body;
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        // Verify the transaction belongs to the user
        const txCheck = await pool.query(
            'SELECT id FROM transactions WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (txCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Transaction not found or unauthorized' });
        }

        // Verify the category is valid (system or belongs to user)
        if (categoryId !== null) {
            const catCheck = await pool.query(
                'SELECT id FROM categories WHERE id = $1 AND (user_id = $2 OR (user_id IS NULL AND is_system))',
                [categoryId, userId]
            );

            if (catCheck.rows.length === 0) {
                return res.status(400).json({ error: 'Invalid category' });
            }
        }

        // Update the category
        const result = await pool.query(
            `UPDATE transactions 
             SET category_id = $1 
             WHERE id = $2 AND user_id = $3 
             RETURNING id, category_id`,
            [categoryId, id, userId]
        );

        res.json({ 
            message: 'Category updated successfully',
            transaction: result.rows[0]
        });
    } catch (error) {
        console.error('Update transaction category error:', error);
        res.status(500).json({ error: 'Failed to update transaction category' });
    }
});

export default router;
