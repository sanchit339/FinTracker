import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import pool from '../config/database.js';
import analytics from '../routes/analytics.js';
import { REPAYMENT_SQL } from '../services/creditCardRepayment.js';

const originalQuery = pool.query;
after(async () => {
    pool.query = originalQuery;
    await pool.end();
});

async function call(path: string, query: Record<string, string> = {}): Promise<any> {
    const layer = (analytics as any).stack.find((l: any) => l.route?.path === path && l.route.methods.get);
    let status = 200;
    let body: any;
    const res: any = {
        status(code: number) { status = code; return res; },
        json(value: any) { body = value; return res; }
    };
    await layer.route.stack[0].handle({ user: { userId: 4 }, query }, res);
    assert.equal(status, 200);
    return body;
}

function mockQueries(repayments: { total: number; count: number }, withSpending = true) {
    const queries: { sql: string; params: any[] }[] = [];
    (pool as any).query = async (sql: string, params: any[]) => {
        queries.push({ sql, params });
        const repaymentsQuery = sql.includes('as total_repayments');
        if (sql.includes('as month_key')) {
            return { rows: [{
                month_key: '2026-12', total_income: '1000', total_expenses: withSpending ? '500' : '0',
                total_invested: '200', income_count: '1', expense_count: withSpending ? '2' : '0', investment_count: '1'
            }] };
        }
        if (sql.includes('as total_invested')) {
            return { rows: [{ total_invested: '200', investment_count: '1' }] };
        }
        if (sql.includes('as total_income')) {
            return { rows: [{
                total_income: '1000', total_expenses: withSpending ? '500' : '0',
                income_count: '1', expense_count: withSpending ? '2' : '0',
                total_repayments: String(repayments.total), repayment_count: String(repayments.count)
            }] };
        }
        if (repaymentsQuery) {
            return { rows: [{ total_repayments: String(repayments.total), repayment_count: String(repayments.count) }] };
        }
        if (sql.includes('as total_amount')) {
            return { rows: withSpending ? [{ category: 'Shopping', total_amount: '500', transaction_count: '2' }] : [] };
        }
        if (sql.includes('transaction_days')) return { rows: [{ transaction_days: '2' }] };
        return { rows: [] };
    };
    return queries;
}

for (const [path, query] of [
    ['/stats', { month: '2026-12' }],
    ['/overview', {}]
] as const) {
    test(path + ' returns repayments separately without changing spending or income', async () => {
        const queries = mockQueries({ total: 3500.5, count: 2 });
        const data = await call(path, { ...query });

        assert.deepEqual(data.creditCardRepayments, { total: 3500.5, count: 2 });
        assert.equal(data.summary.totalExpenses, 500);
        assert.equal(data.summary.totalIncome, 1000);
        assert.equal(data.summary.totalInvested, 200);
        assert.equal(data.summary.savings ?? data.summary.totalSavings, 500);
        assert.equal(data.mostSpentCategory.category, 'Shopping');
        assert.deepEqual(data.categoryBreakdown[1], {
            category: 'Credit Card Bill',
            amount: 3500.5,
            count: 2,
            percentage: 0,
            excludedFromSpending: true
        });
        if (path === '/stats') {
            assert.deepEqual(data.topCategories.map((c: any) => c.category), ['Shopping']);
        }

        const repaymentQuery = queries.find(q => q.sql.includes('as total_repayments'))!;
        assert.ok(repaymentQuery);
        assert.ok(repaymentQuery.sql.includes(REPAYMENT_SQL));
        assert.ok(repaymentQuery.sql.includes("t.type = 'DEBIT'"));
        assert.equal(repaymentQuery.params[0], 4);
        if (path === '/stats') {
            assert.deepEqual(repaymentQuery.params, [4, '2026-12-01', '2027-01-01']);
        }
    });

    test(path + ' omits the repayment category when there are no repayments', async () => {
        mockQueries({ total: 0, count: 0 });
        const data = await call(path, { ...query });
        assert.deepEqual(data.creditCardRepayments, { total: 0, count: 0 });
        assert.deepEqual(data.categoryBreakdown.map((c: any) => c.category), ['Shopping']);
    });

    test(path + ' shows repayments in a period with no other spending', async () => {
        mockQueries({ total: 100, count: 1 }, false);
        const data = await call(path, { ...query });
        assert.equal(data.mostSpentCategory, null);
        assert.equal(data.summary.totalExpenses, 0);
        assert.equal(data.categoryBreakdown[0].category, 'Credit Card Bill');
        assert.equal(data.categoryBreakdown[0].excludedFromSpending, true);
    });
}
