import { test } from 'node:test';
import assert from 'node:assert/strict';
import emailParser from '../services/emailParser.js';
import { chooseAccount, maskLast4, UNIDENTIFIED_MASK } from '../services/accountIdentity.js';

const receivedAt = new Date('2026-05-14T12:00:00.000Z');
const hdfc = 'HDFC Bank <alerts@hdfcbank.bank.in>';

function parse(from: string, subject: string, body: string) {
    return emailParser.parseEmail({ id: 'test', subject, body, receivedAt, from }) as any;
}

test('maskLast4 keeps the last 4 digits and rejects blank or word masks', () => {
    assert.equal(maskLast4('9791'), '9791');
    assert.equal(maskLast4('**9791'), '9791');
    assert.equal(maskLast4('XX9791'), '9791');
    assert.equal(maskLast4('xx3150'), '3150');
    assert.equal(maskLast4('XXXXXX3150'), '3150');
    assert.equal(maskLast4(''), null);
    assert.equal(maskLast4('   '), null);
    assert.equal(maskLast4(null), null);
    assert.equal(maskLast4(undefined), null);
    assert.equal(maskLast4('in'), null);
    assert.equal(maskLast4('from'), null);
    assert.equal(maskLast4('91'), null);
});

test('HDFC "ending in" credit alerts resolve to the account digits, not the word "in"', () => {
    const tx = parse(
        hdfc,
        'View: Account update for your HDFC Bank A/c',
        'Dear Customer, Rs.95.00 has been credited to your account ending in XX9791 on 20-07-26. Sender: SOME PERSON (VPA: someone@okaxis)'
    );
    assert.ok(tx && !tx.error);
    assert.equal(tx.accountNumber, '9791');
});

test('HDFC alerts written as 9791, **9791 and XX9791 all give the same mask', () => {
    const bodies = [
        'Rs.350.00 is debited from your account ending 9791 towards VPA shop@okicici (SOME SHOP) on 23-12-26.',
        'Rs.350.00 is debited from your account **9791 towards VPA shop@okicici (SOME SHOP) on 23-12-26.',
        'Rs.350.00 is debited from your account ending XX9791 towards VPA shop@okicici (SOME SHOP) on 23-12-26.',
        'Payment from your account **9791 by VPA playstore1.bd@axisbank Google Play. Rs.2.00 has been credited.'
    ];
    for (const body of bodies) {
        const tx = parse(hdfc, 'Account update', body);
        assert.ok(tx && !tx.error, body);
        assert.equal(tx.accountNumber, '9791', body);
    }
});

test('HDFC credit card purchase alerts resolve to the card ending', () => {
    const tx = parse(
        hdfc,
        'HDFC Bank Credit Card Transaction',
        'Dear Customer, We would like to inform you that Rs. 2787.30 has been debited from your HDFC Bank Credit Card ending 9673 towards HENNES N MAURITZ on 03-05-2026.'
    );
    assert.ok(tx && !tx.error);
    assert.equal(tx.accountNumber, '9673');
});

test('AU alerts store the card as its last 4 digits', () => {
    const tx = parse(
        'AU Bank Credit Card Alerts <aucreditcardsalerts@au.bank.in>',
        'AU Bank Credit Card Transaction Alert',
        'INR 80.00 were spent on your AU Credit Card xx3150 at UPI/SHOP on 01-01-2027 at 03:13:23 pm.'
    );
    assert.ok(tx && !tx.error);
    assert.equal(tx.accountNumber, '3150');
});

const hdfcRows = [
    { id: 3, account_number_masked: '9791' },
    { id: 4, account_number_masked: '**9791' },
    { id: 7, account_number_masked: 'XX9791' }
];

test('mask variants resolve to one existing account', () => {
    for (const mask of ['9791', '**9791', 'XX9791', 'xx9791']) {
        assert.deepEqual(chooseAccount(hdfcRows, mask), { kind: 'existing', id: 3 });
    }
    assert.deepEqual(chooseAccount([{ id: 26, account_number_masked: 'xx3150' }], '3150'), { kind: 'existing', id: 26 });
});

test('blank, null, "in" and "from" masks never create a new account when the bank has one account', () => {
    const au = [
        { id: 25, account_number_masked: '' },
        { id: 26, account_number_masked: 'xx3150' },
        { id: 29, account_number_masked: null }
    ];
    for (const mask of [null, '', 'in', 'from', undefined]) {
        assert.deepEqual(chooseAccount(au, mask as any), { kind: 'existing', id: 26 }, String(mask));
    }
    assert.deepEqual(chooseAccount(hdfcRows, 'in'), { kind: 'existing', id: 3 });
});

test('a missing mask with several accounts of the bank uses one unidentified fallback', () => {
    const rows = [
        { id: 3, account_number_masked: '9791' },
        { id: 80, account_number_masked: '9673' }
    ];
    assert.deepEqual(chooseAccount(rows, null), { kind: 'create', mask: UNIDENTIFIED_MASK });
    assert.deepEqual(
        chooseAccount([...rows, { id: 81, account_number_masked: 'unidentified' }], 'from'),
        { kind: 'existing', id: 81 }
    );
});

test('a missing mask with no accounts creates only the unidentified fallback', () => {
    assert.deepEqual(chooseAccount([], null), { kind: 'create', mask: UNIDENTIFIED_MASK });
    assert.deepEqual(chooseAccount([{ id: 10, account_number_masked: '' }], 'in'), { kind: 'create', mask: UNIDENTIFIED_MASK });
});

test('a new real mask creates an account stored as last 4 digits', () => {
    assert.deepEqual(chooseAccount(hdfcRows, 'XX9673'), { kind: 'create', mask: '9673' });
});
