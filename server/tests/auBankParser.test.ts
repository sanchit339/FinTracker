import { test } from 'node:test';
import assert from 'node:assert/strict';
import emailParser from '../services/emailParser.js';
import gmailConfig from '../config/gmail.js';

// Redacted samples modelled on real AU Bank credit-card alert emails.
// Card digits replaced with xx0000; names are as printed by the bank's merchant field.
const receivedAt = new Date('2027-01-01T09:43:25.000Z');

function parse(from: string, subject: string, body: string, at: Date = receivedAt) {
    return emailParser.parseEmail({ id: 'test', subject, body, receivedAt: at, from }) as any;
}

const spendNew = "AU Small Finance Bank Dear Customer, Namaskar! INR 80.00 were spent on your AU Credit Card xx0000 at UPI/MR JOKHULAL RAMBH on 01-01-2027 at 03:13:23 pm. Click to know the available balance https://app.au.bank.in/oBF3/example If this transaction was not done by you, call 180012001500. Warm Regards, AU Small Finance Bank";
const spendOldWording = "AU Small Finance Bank Dear Customer, Namaskar! INR 100.00 were spent on your AU Bank Credit Card xx0000 at UPI/KOKAN SWAD KITCHEN on 21-09-2026 at 08:40:30 pm. Click to know the available balance https://app.au.bank.in/oBF3/example If this transaction was not done by you, call 180012001500. Warm Regards, AU Small Finance Bank";
const payment = 'AU Small Finance Bank Dear Customer, Namaskar! Payment of Rs.16,172.33 was credited to your Card xx0000 on 01/01/2027. For any queries, pls call 180012001500. Warm Regards, AU Bank Credit Cards';

const newDomainSenders = [
    'AU Bank Credit Card Alerts <aucreditcardsalerts@au.bank.in>',
    'AU Bank Credit Card Alerts <aucreditcardalerts@au.bank.in>',
    'AU Bank Credit Card Alerts <creditcardsalerts@au.bank.in>',
    'AU Bank Credit Card Alerts <creditcardsalert@au.bank.in>',
    'AU Bank Credit Card Alerts <creditcardalerts@au.bank.in>'
];

const oldDomainSenders = [
    'AU Bank Credit Card Alerts <aucreditcard.alerts@aubank.in>',
    'AU Bank Credit Card Alerts <aucreditcards.alerts@aubank.in>',
    'AU Bank Credit Card Alerts <creditcard.alerts@aubank.in>',
    'AU Bank Credit Card Alerts <creditcards.alerts@aubank.in>',
    'AU Bank Credit Card Alerts <creditcards.alert@aubank.in>'
];

test('AU spend alerts from every au.bank.in sender are parsed as debits', () => {
    for (const from of newDomainSenders) {
        const tx = parse(from, 'AU Bank Credit Card Transaction Alert', spendNew);
        assert.ok(tx && !tx.error, from);
        assert.equal(tx.bank, 'AU Bank');
        assert.equal(tx.type, 'DEBIT');
        assert.equal(tx.amount, 80);
        assert.equal(tx.accountNumber, 'xx0000');
        assert.equal(tx.merchant, 'UPI/MR JOKHULAL RAMBH');
        assert.equal(tx.date.toISOString(), '2027-01-01T09:43:23.000Z');
    }
});

test('AU spend alerts from older aubank.in senders still parse, including "AU Bank Credit Card" wording', () => {
    for (const from of oldDomainSenders) {
        const tx = parse(from, 'AU Bank Credit Card Transaction Alert', spendOldWording, new Date('2026-09-21T15:10:31.000Z'));
        assert.ok(tx && !tx.error, from);
        assert.equal(tx.type, 'DEBIT');
        assert.equal(tx.amount, 100);
        assert.equal(tx.accountNumber, 'xx0000');
        assert.equal(tx.merchant, 'UPI/KOKAN SWAD KITCHEN');
        assert.equal(tx.date.toISOString(), '2026-09-21T15:10:30.000Z');
    }
});

test('AU card payment alerts are parsed as credits with card and date', () => {
    for (const from of [newDomainSenders[0], oldDomainSenders[2]]) {
        const tx = parse(from, 'AU Bank Credit Card Payment Alert', payment, new Date('2027-01-02T07:51:32.000Z'));
        assert.ok(tx && !tx.error, from);
        assert.equal(tx.type, 'CREDIT');
        assert.equal(tx.amount, 16172.33);
        assert.equal(tx.accountNumber, 'xx0000');
        assert.equal(tx.description, 'AU Bank Credit Card Payment');
        // 01/01/2027 in the body, clock time from the received timestamp (IST)
        assert.equal(tx.date.toISOString(), '2027-01-01T07:51:32.000Z'); // body date, not the received day
    }
});

test('HTML-only AU alert bodies are parsed', () => {
    const html = '<html><body><p>Dear Customer,</p><p>Namaskar!</p><p>INR 292.00 were spent on your AU Credit Card xx0000 at UPI/BLINKIT on 31-12-2026 at 09:45:36 pm.</p></body></html>';
    const tx = parse(newDomainSenders[2], 'AU Bank Credit Card Transaction Alert', html);
    assert.ok(tx && !tx.error);
    assert.equal(tx.amount, 292);
    assert.equal(tx.type, 'DEBIT');
    assert.equal(tx.merchant, 'UPI/BLINKIT');
});

test('unknown future AU alert mailbox is accepted when the subject is an AU card alert', () => {
    const tx = parse('AU Bank Credit Card Alerts <cardalerts9@au.bank.in>', 'AU Bank Credit Card Transaction Alert', spendNew);
    assert.ok(tx && !tx.error);
    assert.equal(tx.amount, 80);
});

test('AU marketing, statements and support mail are not treated as transactions', () => {
    assert.equal(parse('AU Credit Cards <credit_cards@connect.aubank.in>', "December's Best Offers", spendNew), null);
    assert.equal(parse('AU Small Finance Bank <estatements@aubank.in>', 'Your KOSMO Rupay Credit Card Statement -December 2026 is here!', 'statement'), null);
    assert.equal(parse('AU Small Finance Bank <Service@connect.aubank.in>', 'Wish You a Merry Christmas', 'hello'), null);
});

test('HDFC routing is unchanged', () => {
    const tx = parse(
        'HDFC Bank <alerts@hdfcbank.bank.in>',
        'You have done a UPI txn',
        'Rs.350.00 is debited from your account ending 1234 towards VPA shop@okicici (SOME SHOP) on 23-12-26.'
    );
    assert.ok(tx && !tx.error);
    assert.equal(tx.bank, 'HDFC Bank');
});

test('Gmail AU sender config lists every observed alert mailbox and the subject safety net', () => {
    const au = gmailConfig.bankEmailFilters['AU Bank'];
    for (const from of [...newDomainSenders, ...oldDomainSenders]) {
        const address = from.match(/<([^>]+)>/)![1];
        assert.ok(au.from.includes(address), address);
    }
    assert.ok(au.extraQueries?.some(q => q.includes('from:au.bank.in') && q.includes('subject:"AU Bank Credit Card Transaction Alert"')));
});
