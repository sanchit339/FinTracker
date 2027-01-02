// Account identity helpers.
//
// Bank alerts write the same account many ways: "9791", "**9791", "XX9791", "xx3150".
// Only the last 4 digits identify the account, so masks are compared and stored as
// those 4 digits. A value with fewer than 4 digits (blank, null, or a word the
// parser captured by mistake, such as "in" or "from") does not identify an account.

export const UNIDENTIFIED_MASK = 'unidentified';

export function maskLast4(value: string | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    const digits = String(value).replace(/\D/g, '');
    return digits.length >= 4 ? digits.slice(-4) : null;
}

export interface ExistingAccount {
    id: number;
    account_number_masked: string | null;
}

export type AccountChoice =
    | { kind: 'existing'; id: number }
    | { kind: 'create'; mask: string };

// Pick the row that should hold a transaction, preferring the row already stored
// as plain last 4 digits, then the oldest row.
function pickCanonical(rows: ExistingAccount[]): ExistingAccount {
    return [...rows].sort((a, b) => {
        const aPlain = a.account_number_masked === maskLast4(a.account_number_masked) ? 0 : 1;
        const bPlain = b.account_number_masked === maskLast4(b.account_number_masked) ? 0 : 1;
        return aPlain - bPlain || a.id - b.id;
    })[0];
}

/**
 * Decide which account a parsed transaction belongs to.
 *
 * - A mask with 4+ digits resolves to the existing account with the same last 4
 *   digits, whatever prefix it was stored with, or creates one stored as last 4.
 * - A missing or junk mask never creates a new account. It joins the bank's only
 *   known account when the bank has exactly one, otherwise the bank's single
 *   "unidentified" fallback account.
 */
export function chooseAccount(existing: ExistingAccount[], parsedMask: string | null | undefined): AccountChoice {
    const wanted = maskLast4(parsedMask);
    const real = existing.filter(row => maskLast4(row.account_number_masked) !== null);

    if (wanted) {
        const matches = real.filter(row => maskLast4(row.account_number_masked) === wanted);
        if (matches.length > 0) return { kind: 'existing', id: pickCanonical(matches).id };
        return { kind: 'create', mask: wanted };
    }

    const distinct = new Set(real.map(row => maskLast4(row.account_number_masked)));
    if (distinct.size === 1) {
        return { kind: 'existing', id: pickCanonical(real).id };
    }

    const fallback = existing
        .filter(row => (row.account_number_masked || '').trim().toLowerCase() === UNIDENTIFIED_MASK)
        .sort((a, b) => a.id - b.id)[0];
    if (fallback) return { kind: 'existing', id: fallback.id };
    return { kind: 'create', mask: UNIDENTIFIED_MASK };
}
