import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import emailParser from '../services/emailParser.js';
import {
    CREDIT_CARD_REPAYMENT_CATEGORY, CARD_SIDE_PATTERNS, BANK_SIDE_PATTERNS,
    CARD_PURCHASE_PATTERN, EXCLUDED_CREDIT_PATTERN, isCreditCardRepayment,
    isRepaymentTransaction
} from '../services/creditCardRepayment.js';

function parse(from: string, subject: string, body: string): any {
    const tx = emailParser.parseEmail({
        id: 'test', from, subject, body,
        receivedAt: new Date('2027-01-01T07:51:27.000Z')
    }) as any;
    assert.ok(tx && !tx.error);
    return tx;
}

test('HDFC debits to Kiwi and CRED are credit card repayments', () => {
    const samples = [
        ['Rs.16172.33 is debited from your account ending 0000 towards VPA ***********bdpg@kotakpay (Gokiwi Tech Private Limited) on 01-01-27.', 16172.33],
        ['Rs.7379.56 is debited from your account ending 0000 towards VPA gokiwitech.bdpg@kotakpay (Gokiwi Tech Private Limited) on 01-10-26.', 7379.56],
        ['Rs.4505.49 is debited from your account ending 0000 towards VPA *****club@axisb (CRED Club) on 01-10-26.', 4505.49],
        ['Rs. 6405.18 has been debited from account XX0000 to VPA cred.club@axisb on 02-01-26.', 6405.18],
        ['Rs.500.00 is debited from your account ending 0000 towards VPA cardbills@hdfcbank (Credit Card Bill Payment) on 02-01-26.', 500]
    ] as const;
    for (const [body, amount] of samples) {
        const tx = parse('HDFC Bank <alerts@hdfcbank.bank.in>', 'You have done a UPI txn', body);
        assert.equal(tx.type, 'DEBIT');
        assert.equal(tx.amount, amount);
        assert.equal(emailParser.categorizeTransaction(tx.description, tx.amount, tx.type, tx.bank),
            CREDIT_CARD_REPAYMENT_CATEGORY, tx.description);
    }
});

test('AU card payment alerts are repayments on the card side', () => {
    for (const subject of ['AU Bank Credit Card Payment Alert', 'AU Bank Credit Card Transaction Alert']) {
        const tx = parse('AU Bank <aucreditcardsalerts@au.bank.in>', subject,
            'AU Small Finance Bank Dear Customer, Namaskar! Payment of Rs.16,172.33 was credited to your Card xx0000 on 01/01/2027.');
        assert.equal(tx.type, 'CREDIT');
        assert.equal(emailParser.categorizeTransaction(tx.description, tx.amount, tx.type, tx.bank),
            CREDIT_CARD_REPAYMENT_CATEGORY);
    }
    const raw = 'Payment of Rs.16,172.33 was credited to your Card xx0000 on 01/01/2027.';
    assert.equal(isCreditCardRepayment(raw, 'CREDIT', 'AU Bank'), true);
    assert.equal(isCreditCardRepayment('AU Bank Credit Card Payment Alert', 'CREDIT', 'AU Bank'), true);
});

test('both sides of the same repayment are recognised independently', () => {
    assert.equal(isCreditCardRepayment('Payment to ***********bdpg@kotakpay (Gokiwi Tech Private Limited)', 'DEBIT', 'HDFC Bank'), true);
    assert.equal(isCreditCardRepayment('AU Bank Credit Card Payment', 'CREDIT', 'AU Bank'), true);
    assert.equal(isRepaymentTransaction({ category_name: CREDIT_CARD_REPAYMENT_CATEGORY, category_is_system: true }), true);
    assert.equal(isRepaymentTransaction({ category_name: CREDIT_CARD_REPAYMENT_CATEGORY, category_is_system: false }), false);
    assert.equal(isRepaymentTransaction({ category_name: 'Shopping', category_is_system: true }), false);
});

test('explicit direct bank repayment descriptions are recognised', () => {
    for (const description of [
        'Payment to HDFC Bank Credit Card',
        'HDFC Credit Card Payment',
        'Transfer towards your credit card',
        'CC payment',
        'CC bill',
        'Credit card repayment',
        'Payment to dreamplug@axisbank'
    ]) {
        assert.equal(emailParser.categorizeTransaction(description, 1000, 'DEBIT', 'HDFC Bank'),
            CREDIT_CARD_REPAYMENT_CATEGORY, description);
    }
    assert.equal(emailParser.categorizeTransaction('Payment to cred.club@axisb', 13, 'DEBIT', 'HDFC Bank'),
        CREDIT_CARD_REPAYMENT_CATEGORY);
});

test('cashback, refunds, purchases and unrelated payments are not repayments', () => {
    const samples: [string, 'DEBIT' | 'CREDIT', string][] = [
        ['Payment from GoKiwi Tech Private Ltd (kiwicashback@axisbank)', 'CREDIT', 'HDFC Bank'],
        ['Payment from CRED Club (cred.club@axisb)', 'CREDIT', 'HDFC Bank'],
        ['CRED Club', 'CREDIT', 'HDFC Bank'],
        ['Refund of credit card payment', 'DEBIT', 'HDFC Bank'],
        ['Refund at UPI/AMAZON', 'CREDIT', 'AU Bank'],
        ['Spent at UPI/CRED', 'DEBIT', 'AU Bank'],
        ['Payment to inform you that Rs. 750.00 has been debited from your HDFC Bank Credit Card ending 0000 towards BERSHKA RETAIL INDIA P', 'DEBIT', 'HDFC Bank'],
        ['Payment to billdesk@hdfcbank (BillDesk)', 'DEBIT', 'HDFC Bank'],
        ['Payment to someone@kotakpay (RENTOK)', 'DEBIT', 'HDFC Bank'],
        ['Payment to eazyapp@example (EAZYAPP TECH PVT LTD)', 'DEBIT', 'HDFC Bank'],
        ['Payment to credited@okicici (Accredited Services)', 'DEBIT', 'HDFC Bank'],
        ['Payment to someone@ybl (Kiwi Fruit Store)', 'DEBIT', 'HDFC Bank']
    ];
    for (const [description, type, bank] of samples) {
        assert.equal(isCreditCardRepayment(description, type, bank), false, description);
    }
    assert.equal(emailParser.categorizeTransaction(samples[0][0], 100, 'CREDIT', 'HDFC Bank'), 'Digital Payments');
    assert.equal(emailParser.categorizeTransaction(samples[6][0].replace('BERSHKA RETAIL INDIA P', 'SPYKAR'), 750, 'DEBIT', 'HDFC Bank'), 'Uncategorized');
    assert.equal(emailParser.categorizeTransaction('Payment to someone@okicici (SOME PERSON)', 500, 'DEBIT', 'HDFC Bank'), 'Digital Payments');
    assert.equal(emailParser.categorizeTransaction(
        'Payment to inform you that Rs. 750.00 has been debited from your HDFC Bank Credit Card ending 0000 towards AMAZON',
        750, 'DEBIT', 'HDFC Bank'), 'Shopping');
});

test('existing categories remain unchanged', () => {
    assert.equal(emailParser.categorizeTransaction('Payment to groww.brk@validhdfc (GROWW)', 1000), 'Investment');
    assert.equal(emailParser.categorizeTransaction('Payment to rentok.payu@hdfcbank (RENTOK)', 9450), 'Rent');
    assert.equal(emailParser.categorizeTransaction('Payment from TATA CONSULTANCY SERVICES', 50000), 'Salary');
    assert.equal(emailParser.categorizeTransaction('Spent at UPI/BLINKIT', 257), 'Food & Dining');
    assert.equal(emailParser.categorizeTransaction('Payment to shop@okicici', 13), 'Transportation');
});

test('migration uses the same repayment patterns', () => {
    const sql = fs.readFileSync(new URL('../db/categorize_credit_card_repayments.sql', import.meta.url), 'utf8');
    for (const pattern of [...CARD_SIDE_PATTERNS, ...BANK_SIDE_PATTERNS, CARD_PURCHASE_PATTERN, EXCLUDED_CREDIT_PATTERN]) {
        assert.ok(sql.includes("'" + pattern + "'"), pattern);
    }
});
test('migration moves previously misfiled card purchases to Shopping', () => {
    const sql = fs.readFileSync(new URL('../db/categorize_credit_card_repayments.sql', import.meta.url), 'utf8');
    const purchases = sql.slice(sql.indexOf('WITH purchases AS'), sql.indexOf('UPDATE transactions t'));
    assert.ok(purchases.includes("AND name = 'Shopping'"));
    assert.ok(purchases.includes('AND t.id IN (2056, 2057, 2058)'));
});
