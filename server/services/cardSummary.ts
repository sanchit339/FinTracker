import {
    CREDIT_CARD_REPAYMENT_CATEGORY,
    cardPurchaseMerchant,
    isCardSideRepayment
} from './creditCardRepayment.js';

// Amount and time identify candidates only. Verify the destination before matching.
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
    const re = new RegExp(`\\b(${BANK_WORD})\\b(?:\\s+small\\s+finance)?(?:\\s+bank)?\\s+(?:credit\\s*card|card|cc)\\b(?:\\s+ending(?:\\s+in)?)?[\\s:x*•-]*(\\d{4}\\b)?`, 'i');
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
    return time >= new Date(period.start + 'T00:00:00+05:30').getTime() &&
        time < new Date(period.endExclusive + 'T00:00:00+05:30').getTime();
}

// Match only when each side has a single best candidate. Equal evidence must
// not be resolved by input order (the analytics query has no guaranteed order).
function mutualMatches<T extends { id: number }>(
    debits: CardTransaction[], candidates: T[],
    score: (debit: CardTransaction, candidate: T) => [number, number] | null
): Map<number, T> {
    type Choice = { score: number; id: number | null };
    const byDebit = new Map<number, Choice>();
    const byCandidate = new Map<number, Choice>();
    function consider(choices: Map<number, Choice>, key: number, id: number, value: number) {
        const best = choices.get(key);
        if (!best || value < best.score) choices.set(key, { score: value, id });
        else if (value === best.score) best.id = null;
    }
    for (const debit of debits) {
        for (const candidate of candidates) {
            const ranks = score(debit, candidate);
            if (!ranks || !ranks.every(Number.isFinite)) continue;
            consider(byDebit, debit.id, candidate.id, ranks[0]);
            consider(byCandidate, candidate.id, debit.id, ranks[1]);
        }
    }
    const matches = new Map<number, T>();
    for (const candidate of candidates) {
        const id = byCandidate.get(candidate.id)?.id;
        if (id != null && byDebit.get(id)?.id === candidate.id) matches.set(id, candidate);
    }
    return matches;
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

    // The debit account identifies the funding bank, not the card being paid.
    const named = new Map(bankSide.map(d => [d.id, cardNamedInText(text(d))]));
    // A masked target can be explicit even when the issuer is omitted.
    const namedSuffix = new Map(bankSide.map(d => [
        d.id, named.get(d.id)?.last4 ?? text(d).match(/\b(?:credit\s*)?card\s+ending(?:\s+in)?[\s:x*•-]*(\d{4})\b/i)?.[1]
    ]));
    const referenceMatches = (debit: CardTransaction, conf: CardConfirmation) => {
        const ref = (conf.reference || '').trim();
        return ref.length >= 6 && text(debit).toUpperCase().includes(ref.toUpperCase());
    };
    const referenced = new Set(payments.filter(c => c.reference && bankSide.some(d =>
        Math.abs(new Date(c.paid_at!).getTime() - timeOf(d)) <= CONFIRMATION_MATCH_WINDOW_MS &&
        referenceMatches(d, c)
    )));
    const possibleConfirmation = new Set<number>();
    const debitConfirmation = mutualMatches(bankSide, payments, (debit, conf) => {
        const gap = Math.abs(new Date(conf.paid_at!).getTime() - timeOf(debit));
        if (gap > CONFIRMATION_MATCH_WINDOW_MS) return null;
        const diff = Math.abs(Number(conf.amount) - Number(debit.amount));
        const refHit = referenceMatches(debit, conf);
        if (referenced.has(conf) && !refHit) return null;
        if (!refHit && diff > REPAYMENT_FEE_TOLERANCE) return null;
        const card = named.get(debit.id);
        const suffix = namedSuffix.get(debit.id);
        if ((card && conf.card_bank && card.bank !== bankLabel(conf.card_bank)) ||
            (suffix && conf.last4 && suffix !== conf.last4)) {
            if (refHit) possibleConfirmation.add(debit.id);
            return null;
        }
        possibleConfirmation.add(debit.id);
        // An explicit payment reference outranks a nearby amount-only match.
        if (refHit) return [0, 0];
        // Don't guess between equally priced confirmations for different cards.
        const rank = 1 + Math.round(diff * 100);
        const namedPenalty = card ? 0 : REPAYMENT_FEE_TOLERANCE * 100 + 1;
        return [rank, (rank + namedPenalty) * (CONFIRMATION_MATCH_WINDOW_MS + 1) + gap];
    });

    const destination = (debit: CardTransaction): CardRef | null => {
        const conf = debitConfirmation.get(debit.id);
        const card = named.get(debit.id);
        const bank = conf?.card_bank ? bankLabel(conf.card_bank) : card?.bank;
        return bank ? { bank, last4: conf?.last4 || namedSuffix.get(debit.id) || null } : null;
    };

    const matched = mutualMatches(bankSide, cardSide, (debit, credit) => {
        const gap = Math.abs(timeOf(debit) - timeOf(credit));
        const diff = Math.abs(cents(debit) - cents(credit));
        const exact = diff === 0 && gap <= REPAYMENT_MATCH_WINDOW_MS;
        const near = diff <= REPAYMENT_FEE_TOLERANCE * 100 && gap <= NEAR_EQUAL_WINDOW_MS;
        if (!exact && !near) return null;

        const card = destination(debit);
        if (card && card.bank !== 'AU') return null;
        if (possibleConfirmation.has(debit.id) && !debitConfirmation.has(debit.id)) return null;
        const suffix = namedSuffix.get(debit.id) || debitConfirmation.get(debit.id)?.last4;
        if (suffix && resolve(auCard(credit)).last4 !== suffix) return null;
        // Prefer identified destinations, then exact amounts. Proximity alone
        // cannot distinguish two otherwise plausible transfers.
        const rank = (suffix ? 0 : card ? 2 : 4) + (exact ? 0 : 1);
        return [rank, rank];
    });
    for (const credit of cardSide) {
        if (!inPeriod(credit, period)) continue;
        const row = bucket(resolve(auCard(credit)));
        row.repayments += Number(credit.amount);
        row.repaymentCount += 1;
    }

    for (const debit of bankSide) {
        if (matched.has(debit.id) || !inPeriod(debit, period)) continue;
        const conf = debitConfirmation.get(debit.id);
        const card = destination(debit);
        const row = bucket(card ? resolve(card) : null);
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
