import pool from '../config/database.js';
import { chooseAccount } from './accountIdentity.js';
import gmailService from './gmailService.js';
import emailParser from './emailParser.js';
import { CREDIT_CARD_REPAYMENT_CATEGORY, isCreditCardRepayment, isPurchase, isIncomingOrRefund } from './creditCardRepayment.js';
import { ingestConfirmationEmails, isMissingConfirmationTable } from './cardPaymentConfirmationStore.js';

class SyncService {
    private async getRefreshToken(userId: number): Promise<string> {
        const userResult = await pool.query(
            'SELECT gmail_refresh_token FROM users WHERE id = $1',
            [userId]
        );

        const refreshToken = userResult.rows[0]?.gmail_refresh_token;
        if (!refreshToken) {
            throw new Error('Gmail not connected');
        }

        gmailService.setRefreshToken(refreshToken);
        return refreshToken;
    }

    private async markSyncSuccess(userId: number, syncTime: Date = new Date()) {
        await pool.query(
            'UPDATE users SET last_gmail_sync = $1 WHERE id = $2',
            [syncTime, userId]
        );

        await pool.query(
            `INSERT INTO gmail_sync_state (user_id, last_sync_at, sync_status)
             VALUES ($1, $2, 'SUCCESS')
             ON CONFLICT (user_id) DO UPDATE SET last_sync_at = $2, sync_status = 'SUCCESS', error_message = NULL`,
            [userId, syncTime]
        );
    }

    private async markSyncFailure(userId: number, message: string) {
        try {
            await pool.query(
                `INSERT INTO gmail_sync_state (user_id, last_sync_at, sync_status, error_message)
                 VALUES ($1, NOW(), 'FAILED', $2)
                 ON CONFLICT (user_id) DO UPDATE SET last_sync_at = NOW(), sync_status = 'FAILED', error_message = $2`,
                [userId, message]
            );
        } catch (e) {
            console.error('Failed to update sync state:', e);
        }
    }

    private async clearExpiredGmailConnection(userId: number, error: any) {
        if (!gmailService.isAuthFailure(error)) {
            return;
        }
        try {
            await pool.query(
                'UPDATE users SET gmail_email = NULL, gmail_refresh_token = NULL WHERE id = $1',
                [userId]
            );
            console.log(`Cleared expired Gmail token for user ${userId}`);
        } catch (e) {
            console.error('Failed to clear expired Gmail token:', e);
        }
    }


    // Store Kiwi/CRED confirmations. Never creates transactions.
    // A missing table (migration not applied yet) is ignored so bank sync still works.
    private async syncConfirmations(userId: number, sinceDate: Date, untilDate: Date | null = null) {
        try {
            const emails = await gmailService.fetchConfirmationEmails(sinceDate, 500, untilDate);
            const result = await ingestConfirmationEmails(userId, emails);
            console.log('Card confirmations found ' + emails.length + ', stored ' + result.stored);
            return { confirmationsFound: emails.length, confirmationsStored: result.stored, confirmationsParsed: result.parsed };
        } catch (error: any) {
            if (isMissingConfirmationTable(error)) {
                console.warn('card_payment_confirmations table is missing; skip confirmation ingestion');
                return { confirmationsFound: 0, confirmationsStored: 0, confirmationsParsed: 0 };
            }
            throw error;
        }
    }

    /**
     * Sync Gmail emails for a user
     * @param {number} userId - User ID
     * @returns {Promise<Object>} Sync results
     */
    async syncGmailForUser(userId: number) {
        try {
            await this.getRefreshToken(userId);

            // Determine date filter for incremental sync
            const userResult = await pool.query(
                'SELECT last_gmail_sync FROM users WHERE id = $1',
                [userId]
            );
            const lastSync = userResult.rows[0]?.last_gmail_sync;

            let searchAfterDate: Date;
            let isFirstSync = false;

            if (lastSync) {
                // Incremental sync: Fetch only NEW emails since last sync
                searchAfterDate = new Date(lastSync);
                console.log(`📥 Incremental sync - fetching emails since: ${searchAfterDate.toISOString()}`);
            } else {
                // First sync: Fetch all emails from start of current month
                const now = new Date();
                searchAfterDate = new Date(now.getFullYear(), now.getMonth(), 1);
                isFirstSync = true;
                console.log(`🆕 First sync - fetching all emails from: ${searchAfterDate.toISOString()}`);
            }

            // Fetch emails from the determined date
            const emails = await gmailService.fetchEmailsSince(userId, searchAfterDate);
            console.log(`📧 Found ${emails.length} new bank emails`);

            // Parse and store transactions
            const results = await this.processEmails(emails, userId);
            const confirmations = await this.syncConfirmations(userId, searchAfterDate);

            // Update last sync time to NOW (important for incremental sync)
            const syncTime = new Date();
            await this.markSyncSuccess(userId, syncTime);

            console.log(`✅ Sync completed. Last sync time updated to: ${syncTime.toISOString()}`);

            return {
                success: true,
                emailsFound: emails.length,
                emailsProcessed: emails.length,
                transactionsAdded: results.transactionsAdded,
                accountsCreated: results.accountsCreated,
                confirmationsStored: confirmations.confirmationsStored,
                isFirstSync: isFirstSync,
                lastSyncTime: syncTime.toISOString(),
                errors: results.errors.length > 0 ? results.errors : undefined
            };

        } catch (error: any) {
            console.error('Sync error:', error);
            await this.markSyncFailure(userId, error.message);
            await this.clearExpiredGmailConnection(userId, error);
            throw error;
        }
    }

    /**
     * Backfill older emails from a given date (optional until date for a single month).
     * - mode 'salary': deposit/NEFT/TATA/credit style alerts (HDFC)
     * - mode 'au': AU Bank alerts only
     * - mode 'hdfc': HDFC Bank alerts only
     * - mode 'all': every configured bank sender (HDFC + AU)
     *
     * Does not wipe existing transactions. Skips emails already stored by email_id.
     */
    async backfillFromDate(
        userId: number,
        sinceDate: Date,
        options: {
            mode?: 'salary' | 'all' | 'au' | 'hdfc' | 'confirmations';
            maxResults?: number;
            untilDate?: Date | null;
        } = {}
    ) {
        const mode = options.mode || 'au';
        const maxResults = options.maxResults || (mode === 'salary' ? 300 : 500);
        const untilDate = options.untilDate || null;

        try {
            await this.getRefreshToken(userId);

            console.log(
                `🔁 Backfill (${mode}) since ${sinceDate.toISOString()}` +
                (untilDate ? ` until ${untilDate.toISOString()}` : '')
            );

            if (mode === 'confirmations') {
                const confirmations = await this.syncConfirmations(userId, sinceDate, untilDate);
                const syncTime = new Date();
                await this.markSyncSuccess(userId, syncTime);
                return {
                    success: true,
                    mode,
                    since: sinceDate.toISOString(),
                    until: untilDate ? untilDate.toISOString() : null,
                    emailsFound: confirmations.confirmationsFound,
                    emailsProcessed: confirmations.confirmationsFound,
                    transactionsAdded: 0,
                    accountsCreated: 0,
                    confirmationsStored: confirmations.confirmationsStored,
                    confirmationsParsed: confirmations.confirmationsParsed,
                    lastSyncTime: syncTime.toISOString()
                };
            }

            const emails =
                mode === 'salary'
                    ? await gmailService.fetchSalaryDepositEmails(sinceDate, maxResults, untilDate)
                    : await gmailService.fetchEmailsSince(
                        userId,
                        sinceDate,
                        maxResults,
                        untilDate,
                        mode === 'au' ? 'au' : mode === 'hdfc' ? 'hdfc' : 'configured'
                    );

            console.log(`📧 Backfill found ${emails.length} emails`);

            const results = await this.processEmails(emails, userId);
            const confirmations = mode === 'all'
                ? await this.syncConfirmations(userId, sinceDate, untilDate)
                : { confirmationsFound: 0, confirmationsStored: 0, confirmationsParsed: 0 };

            // Keep incremental cursor current so normal sync still works
            const syncTime = new Date();
            await this.markSyncSuccess(userId, syncTime);

            return {
                success: true,
                mode,
                since: sinceDate.toISOString(),
                until: untilDate ? untilDate.toISOString() : null,
                emailsFound: emails.length,
                emailsProcessed: emails.length,
                transactionsAdded: results.transactionsAdded,
                accountsCreated: results.accountsCreated,
                confirmationsStored: confirmations.confirmationsStored,
                lastSyncTime: syncTime.toISOString(),
                errors: results.errors.length > 0 ? results.errors : undefined
            };
        } catch (error: any) {
            console.error('Backfill error:', error);
            await this.markSyncFailure(userId, error.message);
            await this.clearExpiredGmailConnection(userId, error);
            throw error;
        }
    }

    /**
     * Process emails and extract transactions
     * @param {Array} emails - Array of email objects from Gmail API
     * @param {number} userId - User ID
     * @returns {Promise<Object>} Processing results
     */
    async processEmails(emails: any[], userId: number) {
        let transactionsAdded = 0;
        let accountsCreated = 0;
        const errors: string[] = [];

        for (const email of emails) {
            try {
                const emailData = gmailService.extractEmailData(email);
                if (!emailData) continue;

                const transaction = emailParser.parseEmail(emailData);
                if (!transaction) {
                    continue;
                }
                if (transaction.error) {
                    const errorMsg = transaction.errorMessage || 'Failed to parse transaction';
                    await this.logParsingError(userId, emailData, errorMsg);
                    continue;
                }

                const parsedTx = transaction as any;

                // Find or create account
                const accountId = await this.findOrCreateAccount(userId, parsedTx);
                if (accountId && !parsedTx.accountId) {
                    accountsCreated++;
                }

                // Get category ID
                const categoryId = await this.getCategoryId(parsedTx.description, parsedTx.amount, userId, {
                    type: parsedTx.type,
                    bank: parsedTx.bank,
                    merchant: parsedTx.merchant
                });

                // Check if transaction already exists for this user
                const exists = await this.transactionExists(userId, emailData.id);
                if (exists) {
                    console.log(`Transaction already exists for email ${emailData.id}`);
                    continue;
                }

                // Insert transaction
                await this.insertTransaction(userId, accountId, categoryId, parsedTx, emailData.id);
                transactionsAdded++;

            } catch (err: any) {
                console.error('Error processing email:', err);
                errors.push(err.message);
            }
        }

        return { transactionsAdded, accountsCreated, errors };
    }

    /**
     * Find or create bank account
     */
    async findOrCreateAccount(userId: number, transaction: any): Promise<number> {
        const existing = await pool.query(
            'SELECT id, account_number_masked FROM accounts WHERE user_id = $1 AND bank_name = $2 ORDER BY id',
            [userId, transaction.bank]
        );

        const choice = chooseAccount(existing.rows, transaction.accountNumber);

        if (choice.kind === 'existing') {
            // Update balance if available
            if (transaction.balance) {
                await pool.query(
                    'UPDATE accounts SET current_balance = $1, updated_at = NOW() WHERE id = $2',
                    [transaction.balance, choice.id]
                );
            }

            return choice.id;
        }

        // Create new account. The mask is always 4 digits or the single
        // "unidentified" fallback, never blank or a stray word.
        const newAccount = await pool.query(
            'INSERT INTO accounts (user_id, bank_name, account_number_masked, current_balance) VALUES ($1, $2, $3, $4) RETURNING id',
            [userId, transaction.bank, choice.mask, transaction.balance || 0]
        );

        return newAccount.rows[0].id;
    }

    /**
     * Get category ID for a transaction
     */
    async getCategoryId(
        description: string,
        amount: number,
        userId: number,
        details?: { type?: string | null; bank?: string | null; merchant?: string | null }
    ): Promise<number | null> {
        const merchantRepayment =
            details?.type === 'DEBIT' &&
            !/^(spent at|refund at)\s/i.test(description || '') &&
            !isPurchase(description) &&
            !isIncomingOrRefund(description) &&
            isCreditCardRepayment(details.merchant || '', details.type, details.bank);
        const categoryName = merchantRepayment
            ? CREDIT_CARD_REPAYMENT_CATEGORY
            : emailParser.categorizeTransaction(description, amount, details?.type, details?.bank);
        const categoryResult = await pool.query(
            `SELECT id FROM categories
             WHERE lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))) = lower($1)
               AND ((user_id IS NULL AND is_system) OR (user_id = $2 AND NOT $3::boolean))
             ORDER BY is_system DESC, id LIMIT 1`,
            [categoryName, userId, categoryName === CREDIT_CARD_REPAYMENT_CATEGORY]
        );
        return categoryResult.rows[0]?.id || null;
    }

    /**
     * Check if transaction already exists for this user
     */
    async transactionExists(userId: number, emailId: string): Promise<boolean> {
        const result = await pool.query(
            'SELECT id FROM transactions WHERE email_id = $1 AND user_id = $2',
            [emailId, userId]
        );
        return result.rows.length > 0;
    }

    /**
     * Insert transaction into database
     */
    async insertTransaction(userId: number, accountId: number, categoryId: number | null, transaction: any, emailId: string): Promise<void> {
        await pool.query(
            `INSERT INTO transactions 
            (user_id, account_id, category_id, type, amount, description, merchant, balance_after, transaction_date, email_id) 
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
                userId,
                accountId,
                categoryId,
                transaction.type,
                transaction.amount,
                transaction.description,
                transaction.merchant,
                transaction.balance,
                transaction.date || new Date(),
                emailId
            ]
        );
    }

    /**
     * Log email parsing error
     */
    async logParsingError(userId: number, emailData: any, errorMessage: string): Promise<void> {
        await pool.query(
            'INSERT INTO email_parsing_errors (user_id, email_id, email_subject, email_from, email_body, error_message) VALUES ($1, $2, $3, $4, $5, $6)',
            [userId, emailData.id, emailData.subject, emailData.from, emailData.body.substring(0, 500), errorMessage]
        );
    }

    /**
     * Get sync status for a user
     */
    async getSyncStatus(userId: number) {
        const result = await pool.query(
            'SELECT last_sync_at, sync_status, error_message FROM gmail_sync_state WHERE user_id = $1',
            [userId]
        );

        if (result.rows.length === 0) {
            return { synced: false };
        }

        return {
            synced: true,
            lastSyncAt: result.rows[0].last_sync_at,
            status: result.rows[0].sync_status,
            error: result.rows[0].error_message
        };
    }
}

export default new SyncService();
