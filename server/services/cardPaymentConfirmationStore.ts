import pool from '../config/database.js';
import gmailService from './gmailService.js';
import { parseCardPaymentConfirmation, type CardPaymentConfirmation } from './cardPaymentConfirmation.js';

export interface StoredConfirmation extends CardPaymentConfirmation {
    emailId: string;
}

// Stored transaction_date values match the UTC clock of the source email.
// Keep confirmation times on that same clock so amount/time matching lines up.
function storedWallClock(date: Date | null): string | null {
    if (!date) return null;
    return date.toISOString().slice(0, 19).replace('T', ' ');
}

export async function saveCardPaymentConfirmation(
    userId: number,
    emailId: string,
    parsed: CardPaymentConfirmation
): Promise<boolean> {
    const result = await pool.query(
        `INSERT INTO card_payment_confirmations
            (user_id, email_id, provider, kind, amount, card_bank, last4, paid_at, reference, subject)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (user_id, email_id) DO NOTHING
         RETURNING id`,
        [
            userId,
            emailId,
            parsed.provider,
            parsed.kind,
            parsed.amount,
            parsed.cardBank,
            parsed.last4,
            storedWallClock(parsed.paidAt),
            parsed.reference,
            null
        ]
    );
    return result.rows.length > 0;
}

export async function ingestConfirmationEmails(userId: number, emails: any[]): Promise<{ stored: number; parsed: number; skipped: number }> {
    let stored = 0;
    let parsedCount = 0;
    let skipped = 0;
    for (const email of emails) {
        const emailData = gmailService.extractEmailData(email);
        if (!emailData?.id) {
            skipped++;
            continue;
        }
        const parsed = parseCardPaymentConfirmation(emailData);
        if (!parsed) {
            skipped++;
            continue;
        }
        parsedCount++;
        const inserted = await saveCardPaymentConfirmation(userId, emailData.id, parsed);
        if (inserted) stored++;
    }
    return { stored, parsed: parsedCount, skipped };
}

export function isMissingConfirmationTable(error: any): boolean {
    return error?.code === '42P01';
}
