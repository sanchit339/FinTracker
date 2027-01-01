import {
    CREDIT_CARD_REPAYMENT_CATEGORY,
    cardPurchaseMerchant,
    isCardSideRepayment
} from './creditCardRepayment.js';

// A bank debit and the card's own payment alert are the same bill payment when
// the amounts match and they are this close together.
export const REPAYMENT_MATCH_WINDOW_MS = 15 * 60 * 1000;

export const UNASSIGNED_CARD = 'Unassigned card';

export interface CardConfirmation {
    id: number;
    provider: string | null;
    kind: string | null;
    amount: number | string | null;
    card_bank: string | null;
    last4: string | null;
    paid_at: Date | string | null;
    reference: string | null;
}

// Small fee differences between the bank debit and the amount credited to the card
// are treated as the same payment when the two records are only seconds apart.
export const REPAYMENT_FEE_TOLERANCE = 50;
export const NEAR_EQUAL_WINDOW_MS = 2 * 60 * 1000;
export const CONFIRMATION_MATCH_WINDOW_MS = 30 * 60 * 1000;


export interface CardTransaction {
    id: number;
    type: string;
    amount: number | string;
    transaction_date: Date | string;
    description: string | null;
    merchant: string | null;
    bank_name: string | null;
    account_number_masked: string | null;
    category_name: string | null;
    category_user_id: number | null;
    category_is_system: boolean | null;
}

export interface CardSummaryRow {
    card: string;
    bank: string | null;
    last4: string | null;
    spend: number;
    repayments: number;
    outstanding: number;
    spendCount: number;
    repaymentCount: number;
}

interface CardRef {
    bank: string;
    last4: string | null;
}

const BANK_NAMES: Record<string, string> = {
    au: 'AU',
    hdfc: 'HDFC',
    axis: 'Axis',
    icici: 'ICICI',
    sbi: 'SBI',
    kotak: 'Kotak',
    rbl: 'RBL',
    yes: 'Yes',
    indusind: 'IndusInd',
    idfc: 'IDFC',
    hsbc: 'HSBC',
    bob: 'BOB',
    pnb: 'PNB',
    federal: 'Federal',
    one: 'One',
    onecard: 'One'
};

const BANK_WORD = 'au|hdfc|axis|icici|sbi|kotak|rbl|yes|indusind|idfc|hsbc|bob|pnb|federal|onecard|one';

function round(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

function text(t: CardTransaction): string {
    return `${t.description || ''} ${t.merchant || ''}`.trim();
}

function bankLabel(word: string): string {
    const key = word.toLowerCase().replace(/\s+bank$/, '');
    return BANK_NAMES[key] || word.replace(/\b\w/g, ch => ch.toUpperCase());
}

function last4Of(value: string | null | undefined): string | null {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length >= 4 ? digits.slice(-4) : null;
}

function timeOf(t: CardTransaction): number {
    return new Date(t.transaction_date).getTime();
}

function cents(t: CardTransaction): number {
    return Math.round(Number(t.amount) * 100);
}

function isRepaymentCategory(t: CardTransaction): boolean {
    return t.category_name === CREDIT_CARD_REPAYMENT_CATEGORY && t.category_user_id == null && t.category_is_system === true;
}

function isCardSideRepaymentRow(t: CardTransaction): boolean {
    return t.type === 'CREDIT' && t.bank_name === 'AU Bank' &&
        (isCardSideRepayment(t.description || '') || isRepaymentCategory(t));
}

function isBankSideRepaymentRow(t: CardTransaction): boolean {
    return t.type === 'DEBIT' && t.bank_name !== 'AU Bank' && isRepaymentCategory(t) &&
        cardPurchaseMerchant(t.description || '') === null;
}

function isAuRefund(t: CardTransaction): boolean {
    if (t.type !== 'CREDIT' || t.bank_name !== 'AU Bank' || isCardSideRepaymentRow(t)) return false;
    return /^(refund at|refund from)\b/i.test(t.description || '') ||
        /(^|[^a-z])(refund|refunded|reversal|reversed)([^a-z]|$)/i.test(text(t));
}

function hdfcCardPurchase(t: CardTransaction): CardRef | null {
    if (t.type !== 'DEBIT' || t.bank_name === 'AU Bank') return null;
    const description = t.description || '';
    if (cardPurchaseMerchant(description) === null) return null;
    const m = description.match(/([a-z]+)\s+bank\s+credit\s+card\s+ending\s+(?:in\s+)?[x*]*\s*(\d{4})/i);
    if (!m) return { bank: 'HDFC', last4: null };
    return { bank: bankLabel(m[1]), last4: m[2] };
}

// Only used for repayments whose description explicitly names the card being paid.
function cardNamedInText(value: string): CardRef | null {
    const re = new RegExp(`\\b(${BANK_WORD})\\b(?:\\s+bank)?\\s+credit\\s*card(?:\\s+(?:ending(?:\\s+in)?|xx|xxxx))?\\s*[x*]*\\s*(\\d{4})?`, 'i');
    const m = value.match(re);
    if (!m) return null;
    return { bank: bankLabel(m[1]), last4: m[2] || null };
}

function label(card: CardRef): string {
    return card.last4 ? `${card.bank} ••${card.last4}` : `${card.bank} card`;
}

export interface CardSummaryPeriod {
    start: string;
    endExclusive: string;
}

function inPeriod(t: CardTransaction, period?: CardSummaryPeriod): boolean {
    if (!period) return true;
    const time = timeOf(t);
    return time >= new Date(period.start + 'T00:00:00').getTime() &&
        time < new Date(period.endExclusive + 'T00:00:00').getTime();
}

export function buildCardSummary(allRows: CardTransaction[], period?: CardSummaryPeriod, confirmations: CardConfirmation[] = []): CardSummaryRow[] {
    // Last 4 digits known for each card-issuing bank, from any of its alerts.
    const knownLast4 = new Map<string, Set<string>>();
    const remember = (bank: string, last4: string | null) => {
        if (!last4) return;
        if (!knownLast4.has(bank)) knownLast4.set(bank, new Set());
        knownLast4.get(bank)!.add(last4);
    };

    const auCard = (t: CardTransaction): CardRef => ({ bank: 'AU', last4: last4Of(t.account_number_masked) });

    for (const t of allRows) {
        if (t.bank_name === 'AU Bank') remember('AU', last4Of(t.account_number_masked));
        const purchase = hdfcCardPurchase(t);
        if (purchase) remember(purchase.bank, purchase.last4);
    }
    for (const c of confirmations) {
        if (c.card_bank) remember(bankLabel(c.card_bank), c.last4);
    }

    const resolve = (card: CardRef): CardRef => {
        if (card.last4) return card;
        const known = knownLast4.get(card.bank);
        return known && known.size === 1 ? { bank: card.bank, last4: [...known][0] } : card;
    };

    const summary = new Map<string, CardSummaryRow>();
    const bucket = (card: CardRef | null): CardSummaryRow => {
        const key = card ? `${card.bank}|${card.last4 || ''}` : UNASSIGNED_CARD;
        if (!summary.has(key)) {
            summary.set(key, {
                card: card ? label(card) : UNASSIGNED_CARD,
                bank: card ? card.bank : null,
                last4: card ? card.last4 : null,
                spend: 0,
                repayments: 0,
                outstanding: 0,
                spendCount: 0,
                repaymentCount: 0
            });
        }
        return summary.get(key)!;
    };

    const rows = allRows.filter(t => inPeriod(t, period));
    for (const t of rows) {
        if (t.bank_name === 'AU Bank' && t.type === 'DEBIT') {
            const row = bucket(resolve(auCard(t)));
            row.spend += Number(t.amount);
            row.spendCount += 1;
        } else if (isAuRefund(t)) {
            const row = bucket(resolve(auCard(t)));
            row.spend -= Number(t.amount);
        } else {
            const purchase = hdfcCardPurchase(t);
            if (purchase) {
                const row = bucket(resolve(purchase));
                row.spend += Number(t.amount);
                row.spendCount += 1;
            }
        }
    }

    const cardSide = allRows.filter(isCardSideRepaymentRow);
    const bankSide = allRows.filter(isBankSideRepaymentRow);
    const payments = confirmations.filter(c => (c.kind || 'payment') === 'payment' && c.amount != null && c.paid_at);

    const usedBank = new Set<number>();
    const usedConfirm = new Set<number>();
    const debitConfirmation = new Map<number, CardConfirmation>();

    for (const debit of bankSide) {
        let best: CardConfirmation | null = null;
        let bestDiff = Infinity;
        let bestGap = Infinity;
        for (const conf of payments) {
            if (usedConfirm.has(conf.id)) continue;
            const gap = Math.abs(new Date(conf.paid_at as string).getTime() - timeOf(debit));
            if (gap > CONFIRMATION_MATCH_WINDOW_MS) continue;
            const diff = Math.abs(Number(conf.amount) - Number(debit.amount));
            const ref = (conf.reference || '').trim();
            const refHit = ref.length >= 6 && text(debit).toUpperCase().includes(ref.toUpperCase());
            if (!refHit && diff > REPAYMENT_FEE_TOLERANCE) continue;
            if (diff < bestDiff || (diff === bestDiff && gap < bestGap)) {
                best = conf;
                bestDiff = diff;
                bestGap = gap;
            }
        }
        if (best) {
            usedConfirm.add(best.id);
            debitConfirmation.set(debit.id, best);
        }
    }

    const debitCardCredit = new Map<number, CardTransaction>();
    for (const credit of cardSide) {
        let best: CardTransaction | null = null;
        let bestScore = Infinity;
        for (const debit of bankSide) {
            if (usedBank.has(debit.id)) continue;
            const gap = Math.abs(timeOf(debit) - timeOf(credit));
            const diff = Math.abs(Number(debit.amount) - Number(credit.amount));
            const exact = cents(debit) === cents(credit) && gap <= REPAYMENT_MATCH_WINDOW_MS;
            const near = diff <= REPAYMENT_FEE_TOLERANCE && gap <= NEAR_EQUAL_WINDOW_MS;
            if (!exact && !near) continue;
            const score = diff * 1_000_000 + gap;
            if (score < bestScore) {
                best = debit;
                bestScore = score;
            }
        }
        if (best) {
            usedBank.add(best.id);
            debitCardCredit.set(best.id, credit);
        }
        if (!inPeriod(credit, period)) continue;
        const row = bucket(resolve(auCard(credit)));
        row.repayments += Number(credit.amount);
        row.repaymentCount += 1;
    }

    for (const debit of bankSide) {
        if (usedBank.has(debit.id) || !inPeriod(debit, period)) continue;
        const conf = debitConfirmation.get(debit.id);
        let card: CardRef | null = null;
        if (conf?.card_bank) {
            card = resolve({ bank: bankLabel(conf.card_bank), last4: conf.last4 || null });
        } else {
            const named = cardNamedInText(text(debit));
            card = named ? resolve(named) : null;
        }
        const row = bucket(card);
        const amount = conf?.amount != null ? Number(conf.amount) : Number(debit.amount);
        row.repayments += amount;
        row.repaymentCount += 1;
    }

    const result = [...summary.values()].map(row => ({
        ...row,
        spend: round(row.spend),
        repayments: round(row.repayments),
        outstanding: round(row.spend - row.repayments)
    }));

    result.sort((a, b) => {
        if (a.card === UNASSIGNED_CARD) return 1;
        if (b.card === UNASSIGNED_CARD) return -1;
        return a.card.localeCompare(b.card);
    });
    return result;
}
