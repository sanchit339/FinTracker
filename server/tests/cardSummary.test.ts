import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCardSummary, UNASSIGNED_CARD, type CardTransaction } from '../services/cardSummary.js';

let nextId = 1;
function tx(partial: Partial<CardTransaction> & Pick<CardTransaction, 'type' | 'amount' | 'transaction_date'>): CardTransaction {
    return {
        id: nextId++,
        description: '',
        merchant: null,
        bank_name: 'HDFC Bank',
        account_number_masked: '9791',
        category_name: null,
        category_user_id: null,
        category_is_system: null,
        ...partial
    };
}

const repayment = { category_name: 'Credit Card Bill', category_user_id: null, category_is_system: true };

test('AU purchases count as card spend and AU payment alerts count as repayments', () => {
    const rows = [
        tx({ type: 'DEBIT', amount: 100, transaction_date: '2026-12-02T10:00:00', bank_name: 'AU Bank', account_number_masked: 'xx3150', description: 'Spent at UPI/SHOP' }),
        tx({ type: 'DEBIT', amount: 50, transaction_date: '2026-12-03T10:00:00', bank_name: 'AU Bank', account_number_masked: null, description: 'Spent at UPI/SHOP' }),
        tx({ type: 'CREDIT', amount: 20, transaction_date: '2026-12-04T10:00:00', bank_name: 'AU Bank', account_number_masked: 'xx3150', description: 'Refund at UPI/SHOP' }),
        tx({
            type: 'CREDIT', amount: 80, transaction_date: '2026-12-05T10:00:00', bank_name: 'AU Bank',
            account_number_masked: null, description: 'AU Bank Credit Card Payment Alert', ...repayment
        })
    ];
    const summary = buildCardSummary(rows);
    assert.equal(summary.length, 1);
    assert.deepEqual(summary[0], {
        card: 'AU ••3150',
        bank: 'AU',
        last4: '3150',
        spend: 130,
        repayments: 80,
        outstanding: 50,
        spendCount: 2,
        repaymentCount: 1
    });
});

test('HDFC card purchases are spend on that card, not repayments', () => {
    const summary = buildCardSummary([
        tx({
            type: 'DEBIT', amount: 750, transaction_date: '2026-08-09T08:22:23',
            description: 'Payment to inform you that Rs. 750.00 has been debited from your HDFC Bank Credit Card ending 9673 towards BERSHKA',
            category_name: 'Shopping'
        })
    ]);
    assert.equal(summary[0].card, 'HDFC ••9673');
    assert.equal(summary[0].spend, 750);
    assert.equal(summary[0].repayments, 0);
    assert.equal(summary[0].outstanding, 750);
});

test('a bank debit and the matching AU payment alert are counted once', () => {
    const summary = buildCardSummary([
        tx({
            type: 'DEBIT', amount: 15083.65, transaction_date: '2026-12-02T13:40:27',
            description: 'Payment to ***********bdpg@kotakpay (Gokiwi Tech Private Limited)', ...repayment
        }),
        tx({
            type: 'CREDIT', amount: 15083.65, transaction_date: '2026-12-02T13:40:28',
            bank_name: 'AU Bank', account_number_masked: null,
            description: 'AU Bank Credit Card Payment Alert', ...repayment
        }),
        tx({ type: 'DEBIT', amount: 10, transaction_date: '2026-11-01T10:00:00', bank_name: 'AU Bank', account_number_masked: 'xx3150', description: 'Spent at UPI/SHOP' })
    ]);
    const au = summary.find(r => r.card === 'AU ••3150')!;
    assert.equal(au.repayments, 15083.65);
    assert.equal(au.repaymentCount, 1);
    assert.equal(summary.some(r => r.card === UNASSIGNED_CARD), false);
});

test('nearby payments with a small fee difference are treated as the same payment', () => {
    const summary = buildCardSummary([
        tx({
            type: 'DEBIT', amount: 12228.19, transaction_date: '2026-10-30T04:02:39',
            description: 'Payment to *****club@axisb (CRED Club)', ...repayment
        }),
        tx({
            type: 'CREDIT', amount: 12232.19, transaction_date: '2026-10-30T04:02:43',
            bank_name: 'AU Bank', account_number_masked: null, description: 'AU Bank Credit Card Payment Alert', ...repayment
        }),
        tx({ type: 'DEBIT', amount: 1, transaction_date: '2026-10-01T10:00:00', bank_name: 'AU Bank', account_number_masked: 'xx3150', description: 'Spent at UPI/SHOP' })
    ]);
    assert.equal(summary.find(r => r.card === 'AU ••3150')!.repayments, 12232.19);
    assert.equal(summary.find(r => r.card === 'AU ••3150')!.repaymentCount, 1);
    assert.equal(summary.some(r => r.card === UNASSIGNED_CARD), false);
});

test('bank repayments that do not name a card stay unassigned', () => {
    const summary = buildCardSummary([
        tx({
            type: 'DEBIT', amount: 12989, transaction_date: '2026-12-05T07:13:29',
            description: 'Payment to ***********bdpg@kotakpay (Gokiwi Tech Private Limited)', ...repayment
        }),
        tx({
            type: 'DEBIT', amount: 6405.18, transaction_date: '2026-01-02T02:19:40',
            description: 'Payment to cred.club@axisb CRED Club', ...repayment
        }),
        tx({
            type: 'CREDIT', amount: 1.5, transaction_date: '2026-08-23T08:43:02',
            description: 'Payment from GoKiwi Tech Private Ltd (kiwicashback@axisbank)',
            category_name: 'Digital Payments', category_is_system: true
        })
    ]);
    assert.equal(summary.length, 1);
    assert.equal(summary[0].card, UNASSIGNED_CARD);
    assert.equal(summary[0].repayments, 19394.18);
    assert.equal(summary[0].repaymentCount, 2);
});

test('a repayment description that names the card is attributed to it', () => {
    const summary = buildCardSummary([
        tx({
            type: 'DEBIT', amount: 500, transaction_date: '2026-12-01T10:00:00',
            description: 'Payment to HDFC Bank Credit Card ending 9673', ...repayment
        })
    ]);
    assert.equal(summary[0].card, 'HDFC ••9673');
    assert.equal(summary[0].repayments, 500);
});

test('period filter keeps card identity from alerts outside the period', () => {
    const rows = [
        tx({ type: 'DEBIT', amount: 40, transaction_date: '2026-11-02T10:00:00', bank_name: 'AU Bank', account_number_masked: 'xx3150', description: 'Spent at UPI/SHOP' }),
        tx({ type: 'DEBIT', amount: 70, transaction_date: '2026-12-02T10:00:00', bank_name: 'AU Bank', account_number_masked: null, description: 'Spent at UPI/SHOP' }),
        tx({
            type: 'CREDIT', amount: 70, transaction_date: '2026-12-03T10:00:00', bank_name: 'AU Bank',
            account_number_masked: null, description: 'AU Bank Credit Card Payment', ...repayment
        })
    ];
    const summary = buildCardSummary(rows, { start: '2026-12-01', endExclusive: '2027-01-01' });
    assert.equal(summary[0].card, 'AU ••3150');
    assert.equal(summary[0].spend, 70);
    assert.equal(summary[0].repayments, 70);
    assert.equal(summary[0].outstanding, 0);
});

import { parseCardPaymentConfirmation } from '../services/cardPaymentConfirmation.js';
import type { CardConfirmation } from '../services/cardSummary.js';

test('Kiwi payment confirmation names the card bank but not the last 4 digits', () => {
    const parsed = parseCardPaymentConfirmation({
        from: 'Kiwi <billreminder@kiwiclub.co.in>',
        subject: 'Yay! Your HDFC Bank Credit Card bill is paid',
        body: 'Hi USER, Thank you for paying your bill! Your HDFC Bank Credit Card bill of ₹12989 has been successfully paid via Kiwi.',
        receivedAt: '2026-12-05T07:13:40Z'
    });
    assert.equal(parsed?.provider, 'kiwi');
    assert.equal(parsed?.kind, 'payment');
    assert.equal(parsed?.amount, 12989);
    assert.equal(parsed?.cardBank, 'HDFC');
    assert.equal(parsed?.last4, null);
});

test('Kiwi bill-due email gives the card last 4 digits', () => {
    const parsed = parseCardPaymentConfirmation({
        from: 'Kiwi <billreminder@kiwiclub.co.in>',
        subject: 'Your AXIS Bank Credit Card Bill is due on 02-01-2027',
        body: 'The bill for your AXIS Bank Credit Card xxxx-6560 is here. Total amount due: ₹8435.74',
        receivedAt: '2026-12-14T03:11:13Z'
    });
    assert.equal(parsed?.kind, 'bill_due');
    assert.equal(parsed?.cardBank, 'Axis');
    assert.equal(parsed?.last4, '6560');
});

test('CRED payment confirmation includes bank, last 4, amount and UTR', () => {
    const parsed = parseCardPaymentConfirmation({
        from: 'CRED <protect@cred.club>',
        subject: 'your credit card bill payment was successful',
        body: 'Your credit card payment was successful AU SMALL FINANCE BANK LIMITED •••• 3150 payment details amount paid ₹12,232.19 payment date Oct 30, 2026 Order ID: ORDER123 Payment Method: UPI UTR No.: UTRTEST123',
        receivedAt: '2026-10-30T04:02:46Z'
    });
    assert.equal(parsed?.provider, 'cred');
    assert.equal(parsed?.kind, 'payment');
    assert.equal(parsed?.amount, 12232.19);
    assert.equal(parsed?.cardBank, 'AU');
    assert.equal(parsed?.last4, '3150');
    assert.equal(parsed?.reference, 'UTRTEST123');
});

test('a confirmation assigns a GoKiwi debit and bill-due last4 labels Axis', () => {
    const confirmations: CardConfirmation[] = [
        { id: 1, provider: 'kiwi', kind: 'payment', amount: 12989, card_bank: 'HDFC', last4: null, paid_at: '2026-12-05T07:13:40', reference: null },
        { id: 2, provider: 'kiwi', kind: 'bill_due', amount: null, card_bank: 'HDFC', last4: '9673', paid_at: '2026-12-19T08:37:42', reference: null },
        { id: 3, provider: 'kiwi', kind: 'payment', amount: 7001.45, card_bank: 'Axis', last4: null, paid_at: '2026-11-30T16:00:15', reference: null },
        { id: 4, provider: 'kiwi', kind: 'bill_due', amount: null, card_bank: 'Axis', last4: '6560', paid_at: '2026-12-14T03:11:13', reference: null }
    ];
    const summary = buildCardSummary([
        tx({ type: 'DEBIT', amount: 12989, transaction_date: '2026-12-05T07:13:29', description: 'Payment to Gokiwi Tech Private Limited', ...repayment }),
        tx({ type: 'DEBIT', amount: 7001.45, transaction_date: '2026-11-30T15:59:57', description: 'Payment to Gokiwi Tech Private Limited', ...repayment }),
        tx({ type: 'DEBIT', amount: 6405.18, transaction_date: '2026-01-02T02:19:40', description: 'Payment to cred.club@axisb CRED Club', ...repayment })
    ], undefined, confirmations);
    assert.equal(summary.find(r => r.card === 'HDFC ••9673')!.repayments, 12989);
    assert.equal(summary.find(r => r.card === 'Axis ••6560')!.repayments, 7001.45);
    assert.equal(summary.find(r => r.card === 'Axis ••6560')!.spend, 0);
    assert.equal(summary.find(r => r.card === UNASSIGNED_CARD)!.repayments, 6405.18);
});

test('a confirmation is not reused for two bank debits', () => {
    const confirmations: CardConfirmation[] = [
        { id: 1, provider: 'kiwi', kind: 'payment', amount: 1000, card_bank: 'HDFC', last4: '9673', paid_at: '2026-12-05T07:13:40', reference: null }
    ];
    const summary = buildCardSummary([
        tx({ type: 'DEBIT', amount: 1000, transaction_date: '2026-12-05T07:13:29', description: 'Payment to Gokiwi', ...repayment }),
        tx({ type: 'DEBIT', amount: 1000, transaction_date: '2026-12-05T07:14:10', description: 'Payment to Gokiwi', ...repayment })
    ], undefined, confirmations);
    assert.equal(summary.find(r => r.card === 'HDFC ••9673')!.repaymentCount, 1);
    assert.equal(summary.find(r => r.card === UNASSIGNED_CARD)!.repaymentCount, 1);
});

const paidAt = '2026-12-03T10:00:00Z';
function debit(description = 'CRED payment', amount = 1000) {
    return tx({ type: 'DEBIT', amount, description, transaction_date: paidAt, ...repayment });
}
function auPayment(last4 = '2222') {
    return tx({ type: 'CREDIT', bank_name: 'AU Bank', account_number_masked: 'xx' + last4,
        amount: 1000, transaction_date: '2026-12-03T10:01:00Z', ...repayment });
}
function confirmation(card_bank: string, last4: string): CardConfirmation {
    return { id: nextId++, provider: 'cred', kind: 'payment', amount: 1000,
        card_bank, last4, paid_at: paidAt, reference: null };
}

test('CRED confirmation for another issuer keeps the bank debit independent of an AU credit', () => {
    const rows = buildCardSummary([debit(), auPayment()], undefined, [confirmation('HDFC', '1111')]);
    assert.deepEqual(rows.map(r => [r.card, r.repayments]), [['AU ••2222', 1000], ['HDFC ••1111', 1000]]);
});

test('named targets block both exact and fee-tolerant false matches', () => {
    for (const amount of [1000, 1004]) {
        const rows = buildCardSummary([debit('HDFC Bank Credit Card payment', amount), auPayment()]);
        assert.deepEqual(rows.map(r => [r.bank, r.repayments]), [['AU', 1000], ['HDFC', amount]]);
    }
});

test('different AU suffixes stay separate whether confirmed or explicitly named', () => {
    const named = debit('Payment to AU Small Finance Bank credit card ending in xxxx-3333');
    for (const rows of [
        buildCardSummary([named, auPayment()]),
        buildCardSummary([debit(), auPayment()], undefined, [confirmation('AU', '3333')])
    ]) {
        assert.deepEqual(rows.map(r => [r.last4, r.repayments]), [['2222', 1000], ['3333', 1000]]);
    }
});

test('unique confirmed AU transfer is counted once even when funded by HDFC', () => {
    const rows = buildCardSummary([debit(), auPayment()], undefined, [confirmation('AU', '2222')]);
    assert.deepEqual(rows.map(r => [r.card, r.repayments, r.repaymentCount]), [['AU ••2222', 1000, 1]]);
});

test('ambiguous credits, debits and conflicting confirmations do not suppress a repayment', () => {
    const cases = [
        { txs: [debit(), auPayment(), auPayment('3333')], confirmations: [] },
        { txs: [debit(), debit(), auPayment()], confirmations: [] },
        { txs: [debit(), auPayment()], confirmations: [confirmation('AU', '2222'), confirmation('HDFC', '1111')] }
    ];
    for (const { txs, confirmations } of cases) {
        for (const order of [txs, [...txs].reverse()]) {
            const rows = buildCardSummary(order, undefined, confirmations);
            assert.equal(rows.reduce((n, r) => n + r.repaymentCount, 0), txs.length);
        }
    }
});

test('a reference ties the confirmation to the correct debit regardless of input order', () => {
    const rows = [debit(), debit('CRED payment UTRABC123'), auPayment()];
    const conf = { ...confirmation('HDFC', '1111'), reference: 'UTRABC123' };
    for (const order of [rows, [...rows].reverse()]) {
        const result = buildCardSummary(order, undefined, [conf]);
        assert.deepEqual(result.map(r => [r.bank, r.repayments]), [['AU', 1000], ['HDFC', 1000]]);
    }
});

test('card-side repayment alone retains the negative period net without spend', () => {
    const [row] = buildCardSummary([auPayment()], { start: '2026-12-01', endExclusive: '2027-01-01' });
    assert.deepEqual([row.spend, row.repayments, row.outstanding], [0, 1000, -1000]);
});

test('a mismatched masked card number or conflicting reference blocks an AU merge', () => {
    const masked = buildCardSummary([debit('Credit card ending in XX3333'), auPayment()]);
    assert.equal(masked.reduce((n, row) => n + row.repayments, 0), 2000);
    const conflict = buildCardSummary([debit('AU credit card UTRABC123'), auPayment()], undefined,
        [{ ...confirmation('HDFC', '1111'), reference: 'UTRABC123' }]);
    assert.equal(conflict.reduce((n, row) => n + row.repaymentCount, 0), 2);
});
