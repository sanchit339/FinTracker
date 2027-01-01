// Production already has this system category; keep its name and existing transactions.
export const CREDIT_CARD_REPAYMENT_CATEGORY = 'Credit Card Bill';

// These patterns are mirrored in server/db/categorize_credit_card_repayments.sql.
// A test checks that the two stay in sync.
export const CARD_SIDE_PATTERNS = [
    '^au bank credit card payment( alert)?$',
    'payment of[[:space:]]+(rs[.]?|inr|₹)[[:space:]]*[0-9,]+([.][0-9]{1,2})?[[:space:]]+(was|has been)[[:space:]]+credited to your (credit )?card([^a-z0-9]|$)'
];

export const BANK_SIDE_PATTERNS = [
    '(^|[^a-z0-9])gokiwi([^a-z0-9]|$)|gokiwitech[.@_]',
    '(^|[^a-z0-9])cred([^a-z0-9]|$)|(^|[^a-z0-9])dreamplug([^a-z0-9]|$)',
    '(^|[^a-z0-9])credit[[:space:]]*card[[:space:]]+(bill|payment|repayment|dues?)([^a-z0-9]|$)',
    '(^|[^a-z0-9])(payment|repayment|paid|transfer|transferred)[[:space:]]+(to|towards|for|of)[[:space:]]+(your[[:space:]]+|my[[:space:]]+)?([a-z]+[[:space:]]+){0,2}credit[[:space:]]*card([^a-z0-9]|$)',
    '(^|[^a-z0-9])cc[[:space:]]*(bill|payment|repayment)([^a-z0-9]|$)',
    '^credit card repayment$'
];

export const CARD_PURCHASE_PATTERN =
    '(debited|deducted|spent)[[:space:]]+(from|on)[[:space:]]+your[[:space:]]+([a-z]+[[:space:]]+){0,3}credit card([^a-z0-9]|$)';

export const EXCLUDED_CREDIT_PATTERN =
    '^(payment from|refund at|refund from)([^a-z0-9]|$)|(^|[^a-z0-9])(cashback|refund|refunded|reversal|reversed)([^a-z0-9]|$)';

function matches(text: string, patterns: string[]): boolean {
    return patterns.some(p => new RegExp(p.replaceAll('[[:space:]]', '\\s'), 'i').test(text));
}

export function cardPurchaseMerchant(description: string): string | null {
    const m = description.match(/(?:debited|deducted|spent)\s+(?:from|on)\s+your\s+(?:[a-z]+\s+){0,3}credit card\b(.*)$/i);
    if (!m) return null;
    const merchant = m[1].match(/\s(?:towards|at)\s+(.+)$/i);
    return merchant ? merchant[1].trim() : '';
}

export function isPurchase(description: string): boolean {
    return cardPurchaseMerchant(description || '') !== null;
}

export function isIncomingOrRefund(description: string): boolean {
    return matches((description || '').trim().toLowerCase(), [EXCLUDED_CREDIT_PATTERN]);
}

export function isCardSideRepayment(description: string): boolean {
    return matches(description.trim().toLowerCase(), CARD_SIDE_PATTERNS);
}

export function isCreditCardRepayment(description: string, type?: string | null, bank?: string | null): boolean {
    if (!description) return false;
    const desc = description.trim().toLowerCase();
    if (isCardSideRepayment(desc)) return !type || type === 'CREDIT';
    if (type && type !== 'DEBIT') return false;
    // A purchase made with a card is spending, not repayment of that card.
    if (cardPurchaseMerchant(desc) !== null || /^(spent at|refund at)\s/.test(desc)) return false;
    if (matches(desc, [EXCLUDED_CREDIT_PATTERN])) return false;
    if (bank === 'AU Bank') return false;
    return matches(desc, BANK_SIDE_PATTERNS);
}

// Only the system category changes accounting; a private category with the same name does not.
export const REPAYMENT_SQL = "(COALESCE(c.name, '') = 'Credit Card Bill' AND c.user_id IS NULL AND COALESCE(c.is_system, FALSE))";

export function isRepaymentTransaction(t: { category_name?: string | null; category_is_system?: boolean | null }): boolean {
    return t.category_name === CREDIT_CARD_REPAYMENT_CATEGORY && t.category_is_system === true;
}

// Negation keeps uncategorized transactions (the left join yields NULLs).
export const NON_REPAYMENT_SQL = "NOT COALESCE(" + REPAYMENT_SQL + ", FALSE)";
