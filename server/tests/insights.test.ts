import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSummary, reportWindow } from '../services/insightsService.js';
import { buildTransactionClusters } from '../services/clusterEngine.js';
import type { Transaction } from '../services/patternEngine.js';

const generatedAt = new Date('2026-12-28T12:00:00Z');
const row = (amount: number, category: string, date = '2026-12-12', credit = false): Transaction => ({
    user_id: 1, account_id: null, category_id: null, category_name: category, category_is_system: true,
    merchant: 'Sample', description: 'Synthetic purchase', type: credit ? 'CREDIT' : 'DEBIT',
    amount, transaction_date: date + 'T00:00:00+05:30'
});

function summary(transactions: Transaction[], month = '2026-12') {
    return buildSummary({
        transactions, monthBounds: reportWindow(month, generatedAt).bounds,
        generatedAt, newTransactionsCount: 0
    });
}

test('monthly savings, top category and trend exclude investments and both sides of card repayments', () => {
    const s = summary([
        row(50000, 'Salary', '2026-12-01', true), row(20000, 'Investment'), row(1000, 'Shopping'),
        row(3500, 'Credit Card Bill'), row(3500, 'Credit Card Bill', '2026-12-02', true),
        row(1000, 'Shopping', '2026-11-30'), row(7000, 'Investment', '2026-11-03')
    ]);
    assert.deepEqual([s.totalExpenses, s.totalIncome, s.netSavings, s.totalInvested], [1000, 50000, 49000, 20000]);
    assert.deepEqual(s.topCategory, { name: 'Shopping', amount: 1000 });
    assert.equal(s.expenseTrendPct, 0);
    assert.equal(s.avgDailySpend, 1000);
});

test('private names and uncategorized purchases remain ordinary spending', () => {
    const s = summary([{ ...row(20, 'Credit Card Bill'), category_is_system: false }, row(50, null)]);
    assert.equal(s.totalExpenses, 70);
    assert.equal(s.debitTransactionCount, 2);
    assert.equal(summary([]).topCategory, null);
});

test('historical reports stop at month end, including leap day, with 120 complete calendar dates', () => {
    const window = reportWindow('2024-02', generatedAt);
    assert.equal(window.through, '2024-02-29');
    assert.equal(window.until.toISOString(), '2024-02-29T18:30:00.000Z');
    assert.equal(+window.until - +window.start, 120 * 86400000);
    assert.equal(summary([row(20, 'A', '2024-02-29'), row(100, 'B', '2024-03-01')], '2024-02').totalExpenses, 20);
});

test('current period rolls at Indian midnight and rejects future and malformed selections', () => {
    const window = reportWindow(null, new Date('2026-12-31T18:30:00Z'));
    assert.equal(window.through, '2027-01-31');
    assert.equal(window.bounds.monthKey, '2027-01');
    for (const month of ['2027-01', '2026-13', '2026-00', '']) {
        assert.throws(() => reportWindow(month, generatedAt), /Invalid month/);
    }
});

test('groups require 30 eligible debits and keep every member once', () => {
    const purchases = Array.from({ length: 30 }, (_, id) => ({ ...row(100 + id, 'Shopping'), id }));
    assert.equal(buildTransactionClusters(purchases.slice(1)).skipped, true);
    const result = buildTransactionClusters(purchases);
    assert.equal(result.skipped, false);
    const ids = result.clusters.flatMap(c => c.members.map(m => m.transactionId));
    assert.equal(ids.length, 30);
    assert.equal(new Set(ids).size, 30);
});
