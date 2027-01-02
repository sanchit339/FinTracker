import { buildCardSummary } from '../services/cardSummary.js';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSummary, reportWindow } from '../services/insightsService.js';
import { buildTransactionClusters } from '../services/clusterEngine.js';
import { istCalendarDate, istMonthKey, istMonthRange, STORED_IST_SQL, STORED_UTC_INSTANT_SQL } from '../services/istTime.js';
import type { Transaction } from '../services/patternEngine.js';

// Stored values are UTC wall clocks. node-postgres on a UTC server returns them
// as the true instant, which is what Insights receives after AT TIME ZONE 'UTC'.
const storedUtc = (stored: string) => new Date(stored.replace(' ', 'T') + 'Z');

const tx = (amount: number, stored: string, category = 'Shopping'): Transaction => ({
    user_id: 1, account_id: null, category_id: null, category_name: category, category_is_system: true,
    merchant: 'Sample', description: 'Synthetic purchase', type: 'DEBIT',
    amount, transaction_date: storedUtc(stored)
});

test('00:45 IST on the 1st is stored as the previous UTC day and belongs to the new IST month', () => {
    // 2026-05-01 00:45:00 IST == 2026-04-30 19:15:00 UTC.
    const instant = storedUtc('2026-04-30 19:15:00');
    assert.equal(instant.toISOString(), '2026-04-30T19:15:00.000Z');
    assert.equal(istCalendarDate(instant), '2026-05-01');
    assert.equal(istMonthKey(instant), '2026-05');
    assert.equal(instant.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }), 'Friday');
    // The stored UTC calendar day is Thursday 30 April.
    assert.equal(instant.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), 'Thursday');

    const may = buildSummary({
        transactions: [tx(37, '2026-04-30 19:15:00')],
        monthBounds: reportWindow('2026-05', new Date('2026-06-15T00:00:00Z')).bounds,
        generatedAt: new Date('2026-06-15T00:00:00Z'),
        newTransactionsCount: 0
    });
    const april = buildSummary({
        transactions: [tx(37, '2026-04-30 19:15:00')],
        monthBounds: reportWindow('2026-04', new Date('2026-06-15T00:00:00Z')).bounds,
        generatedAt: new Date('2026-06-15T00:00:00Z'),
        newTransactionsCount: 0
    });
    assert.equal(may.totalExpenses, 37);
    assert.equal(april.totalExpenses, 0);
});

test('late-night IST stays on the same IST day, and 05:29 IST is still the previous UTC day', () => {
    const late = storedUtc('2026-05-01 18:15:00'); // 23:45 IST on 1 May
    assert.equal(istCalendarDate(late), '2026-05-01');
    assert.equal(late.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }), 'Friday');

    const beforeDawn = storedUtc('2026-04-30 23:59:59'); // 05:29 IST on 1 May
    assert.equal(istCalendarDate(beforeDawn), '2026-05-01');

    assert.equal(istCalendarDate(storedUtc('2026-05-01 00:00:00')), '2026-05-01');
    const istMidnight = storedUtc('2026-04-30 18:30:00'); // 00:00 IST on 1 May
    assert.equal(istCalendarDate(istMidnight), '2026-05-01');

    const justBefore = storedUtc('2026-04-30 18:29:59'); // 23:59:59 IST on 30 April
    assert.equal(istCalendarDate(justBefore), '2026-04-30');
});

test('weekday flips when IST crosses midnight but UTC has not', () => {
    // Sunday 2026-05-03 20:00 UTC == Monday 2026-05-04 01:30 IST
    const instant = storedUtc('2026-05-03 20:00:00');
    assert.equal(instant.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), 'Sunday');
    assert.equal(instant.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }), 'Monday');
    const hour = parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(instant), 10);
    assert.equal(hour, 1);
});

test('current month window runs through the IST month end so later dates stay included', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    const window = reportWindow('2027-01', now);
    assert.equal(window.through, '2027-01-31');
    assert.equal(window.bounds.monthKey, '2027-01');
    const summary = buildSummary({
        transactions: [tx(64, '2027-01-02 06:00:00')],
        monthBounds: window.bounds,
        generatedAt: now,
        newTransactionsCount: 0
    });
    assert.equal(summary.totalExpenses, 64);
});

test('IST month range is half-open and rolls over December', () => {
    assert.deepEqual(istMonthRange('2026-05'), { start: '2026-05-01', endExclusive: '2026-06-01' });
    assert.deepEqual(istMonthRange('2026-12'), { start: '2026-12-01', endExclusive: '2027-01-01' });
    assert.match(STORED_UTC_INSTANT_SQL, /AT TIME ZONE 'UTC'/);
    assert.match(STORED_IST_SQL, /AT TIME ZONE 'UTC'/);
    assert.match(STORED_IST_SQL, /AT TIME ZONE 'Asia\/Kolkata'/);
});

test('cluster weekday uses the IST day of the true instant', () => {
    const purchases = Array.from({ length: 30 }, (_, id) => ({
        ...tx(100 + id, '2026-04-30 19:15:00'),
        id
    }));
    const result = buildTransactionClusters(purchases);
    assert.equal(result.skipped, false);
    assert.equal(result.clusters.flatMap(c => c.members).length, 30);
});

test('card spend uses the same half-open Indian month as Analytics', () => {
    const rows = ['2026-04-30 18:29:59', '2026-04-30 18:30:00', '2026-05-31 18:29:59', '2026-05-31 18:30:00']
        .map((stored, id) => ({
            id: id + 1, amount: 2 ** id, type: 'DEBIT' as const, transaction_date: storedUtc(stored),
            description: 'Synthetic purchase', merchant: null, bank_name: 'AU Bank', account_number_masked: null,
            category_name: 'Shopping', category_is_system: true, category_user_id: null
        }));
    const cards = buildCardSummary(rows, istMonthRange('2026-05'));
    assert.equal(cards.reduce((sum, card) => sum + card.spend, 0), 6);
});
