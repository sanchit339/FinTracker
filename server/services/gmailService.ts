import { google } from 'googleapis';
import gmailConfig from '../config/gmail.js';
import pool from '../config/database.js';

class GmailService {
    public oauth2Client: any;

    constructor() {
        this.oauth2Client = new google.auth.OAuth2(
            gmailConfig.clientId,
            gmailConfig.clientSecret,
            gmailConfig.redirectUri
        );
    }

    private assertOAuthConfigured(): void {
        if (!gmailConfig.clientId || !gmailConfig.clientSecret) {
            throw new Error(
                'Gmail OAuth is not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET on the server.'
            );
        }
    }

    isAuthFailure(error: any): boolean {
        const dataError = error?.response?.data?.error;
        const errorCode = typeof dataError === 'string' ? dataError : dataError?.status || '';
        const apiMessage =
            (typeof dataError === 'object' && dataError?.message) ||
            error?.response?.data?.error_description ||
            error?.errors?.[0]?.message ||
            error?.message ||
            '';
        const blob = `${errorCode} ${apiMessage}`.toLowerCase();
        return (
            blob.includes('invalid_grant') ||
            blob.includes('expired or revoked') ||
            blob.includes('invalid credentials') ||
            blob.includes('login required') ||
            blob.includes('session expired')
        );
    }

    /**
     * Turn Google API / OAuth errors into actionable messages for the UI.
     */
    private formatGmailError(error: any, fallback: string): Error {
        const status = error?.response?.status || error?.code;
        const dataError = error?.response?.data?.error;
        const apiMessage =
            (typeof dataError === 'object' && dataError?.message) ||
            error?.response?.data?.error_description ||
            error?.errors?.[0]?.message ||
            error?.message ||
            '';

        const lower = String(apiMessage).toLowerCase();

        if (status === 401 || this.isAuthFailure(error)) {
            return new Error(
                'Gmail access expired or was revoked. Disconnect Gmail in Settings, connect again, then rerun backfill.'
            );
        }

        if (status === 403) {
            if (lower.includes('access_not_configured') || lower.includes('gmail api')) {
                return new Error('Gmail API is not enabled on this Google Cloud project.');
            }
            if (lower.includes('insufficient') || lower.includes('permission')) {
                return new Error('Gmail permission missing. Reconnect Gmail and approve all requested access.');
            }
            return new Error(`Gmail access denied: ${apiMessage || '403 Forbidden'}`);
        }

        if (status === 429 || lower.includes('rate limit') || lower.includes('quota')) {
            return new Error('Gmail rate limit hit. Wait a minute and try again with a smaller backfill.');
        }

        if (lower.includes('invalid_request') || lower.includes('failed precondition')) {
            return new Error(`Gmail request invalid: ${apiMessage}`);
        }

        if (apiMessage) {
            return new Error(`${fallback}: ${apiMessage}`);
        }

        return new Error(fallback);
    }

    // Generate OAuth URL for user authorization with state
    getAuthUrl(userId: number): string {
        this.assertOAuthConfigured();

        // Encode the userId into the state parameter securely
        const state = Buffer.from(JSON.stringify({ userId })).toString('base64');

        return this.oauth2Client.generateAuthUrl({
            access_type: 'offline',
            scope: gmailConfig.scopes,
            prompt: 'consent',
            state: state
        });
    }

    // Exchange authorization code for tokens
    async getTokensFromCode(code: string): Promise<any> {
        try {
            this.assertOAuthConfigured();
            const { tokens } = await this.oauth2Client.getToken(code);
            return tokens;
        } catch (error) {
            console.error('Error getting tokens from code:', error);
            throw this.formatGmailError(error, 'Failed to exchange authorization code');
        }
    }

    // Set refresh token for user
    setRefreshToken(refreshToken: string): void {
        this.assertOAuthConfigured();
        this.oauth2Client.setCredentials({
            refresh_token: refreshToken,
            access_token: undefined,
            expiry_date: undefined
        });
    }

    // Get Gmail API client
    getGmailClient() {
        this.assertOAuthConfigured();
        return google.gmail({ version: 'v1', auth: this.oauth2Client });
    }

    private buildHdfcFromQuery(): string {
        const hdfcFilters = gmailConfig.bankEmailFilters?.['HDFC Bank'];
        const fromList = Array.isArray(hdfcFilters?.from) ? hdfcFilters.from.filter(Boolean) : [];
        const senderClauses = fromList.map(sender => `from:${sender}`);
        return senderClauses.length > 0
            ? `(${[...new Set(senderClauses)].join(' OR ')})`
            : 'from:alerts@hdfcbank.bank.in';
    }

    private buildAuFromQuery(): string {
        const auFilters = gmailConfig.bankEmailFilters?.['AU Bank'];
        const fromList = Array.isArray(auFilters?.from) ? auFilters.from.filter(Boolean) : [];
        const extra = Array.isArray(auFilters?.extraQueries) ? auFilters.extraQueries.filter(Boolean) : [];
        const senderClauses = [...fromList.map(sender => `from:${sender}`), ...extra];
        return senderClauses.length > 0
            ? `(${[...new Set(senderClauses)].join(' OR ')})`
            : 'from:creditcards.alerts@aubank.in';
    }

    // Every configured bank sender (HDFC alerts + AU).
    private buildTransactionFromQuery(): string {
        const senderClauses: string[] = [];
        for (const [bank, filters] of Object.entries(gmailConfig.bankEmailFilters || {})) {
            // Confirmation mail is fetched separately and is not a bank transaction.
            if (bank === 'Card confirmations') continue;
            const fromList = Array.isArray(filters?.from) ? filters.from.filter(Boolean) : [];
            for (const sender of fromList) {
                senderClauses.push(`from:${sender}`);
            }
            const extra = Array.isArray(filters?.extraQueries) ? filters.extraQueries.filter(Boolean) : [];
            senderClauses.push(...extra);
        }
        return senderClauses.length > 0
            ? `(${[...new Set(senderClauses)].join(' OR ')})`
            : 'from:alerts@hdfcbank.bank.in';
    }

    private toGmailAfterDate(sinceDate: Date | string): string {
        // Gmail 'after:' excludes the specified date, so subtract 1 day to include target date.
        const adjustedDate = new Date(sinceDate);
        adjustedDate.setDate(adjustedDate.getDate() - 1);
        return adjustedDate.toISOString().split('T')[0].replace(/-/g, '/');
    }

    private toGmailBeforeDate(untilDate: Date | string): string {
        // Gmail 'before:' is exclusive of that calendar day in practice for YYYY/MM/DD.
        // Use day after untilDate so the full until day is included.
        const d = new Date(untilDate);
        d.setDate(d.getDate() + 1);
        return d.toISOString().split('T')[0].replace(/-/g, '/');
    }

    private buildDateRangeQuery(sinceDate: Date | string, untilDate?: Date | string | null): string {
        const after = this.toGmailAfterDate(sinceDate);
        if (!untilDate) {
            return `after:${after}`;
        }
        const before = this.toGmailBeforeDate(untilDate);
        return `after:${after} before:${before}`;
    }

    /**
     * Fetch full Gmail messages for an arbitrary search query (with pagination).
     */
    async fetchEmailsByQuery(query: string, maxResults: number = 500): Promise<any[]> {
        try {
            const gmail = this.getGmailClient();
            console.log('Gmail search query:', query);

            const messageRefs: { id?: string | null }[] = [];
            let pageToken: string | undefined;

            while (messageRefs.length < maxResults) {
                const pageSize = Math.min(100, maxResults - messageRefs.length);
                const response = await gmail.users.messages.list({
                    userId: 'me',
                    q: query,
                    maxResults: pageSize,
                    pageToken
                });

                const pageMessages = response.data.messages || [];
                messageRefs.push(...pageMessages);
                pageToken = response.data.nextPageToken || undefined;

                if (!pageToken || pageMessages.length === 0) {
                    break;
                }
            }

            console.log(`Found ${messageRefs.length} Gmail messages for query`);

            if (messageRefs.length === 0) {
                return [];
            }

            // Fetch full messages in small batches to avoid rate limits
            const fullMessages: any[] = [];
            const batchSize = 10;
            for (let i = 0; i < messageRefs.length; i += batchSize) {
                const batch = messageRefs.slice(i, i + batchSize);
                const batchResults = await Promise.all(
                    batch.map(async (msg) => {
                        try {
                            return await gmail.users.messages.get({
                                userId: 'me',
                                id: msg.id || '',
                                format: 'full'
                            });
                        } catch (err) {
                            console.error(`Failed to fetch message ${msg.id}:`, err);
                            return null;
                        }
                    })
                );
                for (const result of batchResults) {
                    if (result?.data) {
                        fullMessages.push(result.data);
                    }
                }
            }

            if (fullMessages.length === 0 && messageRefs.length > 0) {
                throw new Error(
                    'Gmail found messages but none could be downloaded. Reconnect Gmail and try again.'
                );
            }

            return fullMessages;
        } catch (error: any) {
            console.error('Error fetching emails by query:', error?.response?.data || error);
            // Don't double-wrap our own errors
            if (
                error?.message?.includes('Gmail access expired') ||
                error?.message?.includes('Gmail session expired') ||
                error?.message?.includes('Gmail OAuth is not configured') ||
                error?.message?.includes('Gmail API is not enabled') ||
                error?.message?.includes('Gmail access denied') ||
                error?.message?.includes('Gmail rate limit') ||
                error?.message?.includes('Gmail found messages but none')
            ) {
                throw error;
            }
            throw this.formatGmailError(error, 'Failed to fetch emails from Gmail');
        }
    }

    // Kiwi and CRED confirmation / bill-due mail. Not bank transaction alerts.
    buildConfirmationQuery(): string {
        const filters = gmailConfig.bankEmailFilters?.['Card confirmations'];
        const fromList = Array.isArray(filters?.from) ? filters.from.filter(Boolean) : [];
        const extra = Array.isArray(filters?.extraQueries) ? filters.extraQueries.filter(Boolean) : [];
        const clauses = [...fromList.map(sender => 'from:' + sender), ...extra];
        return clauses.length > 0 ? '(' + [...new Set(clauses)].join(' OR ') + ')' : 'from:kiwiclub.co.in';
    }

    async fetchConfirmationEmails(
        sinceDate: Date | string,
        maxResults: number = 500,
        untilDate?: Date | string | null
    ): Promise<any[]> {
        const query = this.buildConfirmationQuery() + ' ' + this.buildDateRangeQuery(sinceDate, untilDate);
        return this.fetchEmailsByQuery(query, maxResults);
    }

    // Fetch emails since a specific date (optional until date for month windows).
    // scope 'configured' is every bank in gmailConfig. scope 'hdfc' or 'au' targets a single bank.
    async fetchEmailsSince(
        userId: number,
        sinceDate: Date | string,
        maxResults: number = 500,
        untilDate?: Date | string | null,
        scope: 'configured' | 'hdfc' | 'au' = 'configured'
    ): Promise<any[]> {
        const fromQuery = scope === 'hdfc'
            ? this.buildHdfcFromQuery()
            : scope === 'au'
                ? this.buildAuFromQuery()
                : this.buildTransactionFromQuery();
        // Keep subject open because bank templates/subjects vary.
        const query = `${fromQuery} ${this.buildDateRangeQuery(sinceDate, untilDate)}`;
        return this.fetchEmailsByQuery(query, maxResults);
    }

    /**
     * Fetch salary / deposit-credit style HDFC emails in a date window.
     * Broader than before so months with slightly different templates (e.g. May) are not missed.
     */
    async fetchSalaryDepositEmails(
        sinceDate: Date | string,
        maxResults: number = 300,
        untilDate?: Date | string | null
    ): Promise<any[]> {
        const fromQuery = this.buildHdfcFromQuery();
        // Multiple templates HDFC has used for salary/credits over time
        const contentQuery = [
            '"TATA CONSULTANCY SERVICES LIMITED"',
            '"TATA CONSULTANCY"',
            'TATA',
            '"NEFT Cr"',
            'NEFT',
            '"IMPS Cr"',
            '"RTGS Cr"',
            '"Amount received"',
            '"received a credit"',
            'subject:Deposit',
            'subject:credit',
            'subject:Credited'
        ].join(' OR ');

        const query = `${fromQuery} ${this.buildDateRangeQuery(sinceDate, untilDate)} (${contentQuery})`;
        return this.fetchEmailsByQuery(query, maxResults);
    }

    // Fetch emails with filters (legacy method)
    async fetchEmails(userId: number, maxResults: number = 50): Promise<any[]> {
        try {
            // Get user's refresh token
            const userResult = await pool.query(
                'SELECT gmail_email FROM users WHERE id = $1',
                [userId]
            );

            if (!userResult.rows[0]?.gmail_email) {
                throw new Error('Gmail not connected for this user');
            }

            const gmail = this.getGmailClient();

            // Build query for bank transaction emails
            const bankQueries: string[] = [];
            for (const [_, filters] of Object.entries(gmailConfig.bankEmailFilters)) {
                const fromQuery = filters.from.map(f => `from:${f}`).join(' OR ');
                const subjectQuery = filters.subject.map(s => `subject:${s}`).join(' OR ');
                if (subjectQuery) {
                    bankQueries.push(`(${fromQuery}) AND (${subjectQuery})`);
                } else {
                    bankQueries.push(`(${fromQuery})`);
                }
            }

            const query = bankQueries.join(' OR ');

            // List messages
            const response = await gmail.users.messages.list({
                userId: 'me',
                q: query,
                maxResults: maxResults
            });

            const messages = response.data.messages || [];
            console.log(`Found ${messages.length} transaction emails`);

            // Fetch full message details
            const emailPromises = messages.map(msg =>
                gmail.users.messages.get({
                    userId: 'me',
                    id: msg.id || '',
                    format: 'full'
                })
            );

            const fullMessages = await Promise.all(emailPromises);
            return fullMessages.map(m => m.data);

        } catch (error) {
            console.error('Error fetching emails:', error);
            throw new Error('Failed to fetch emails from Gmail');
        }
    }

    // Get label list (for debugging/setup)
    async getLabels(userId: number): Promise<any> {
        try {
            const gmail = this.getGmailClient();
            const response = await gmail.users.labels.list({
                userId: 'me'
            });
            return response.data.labels;
        } catch (error) {
            console.error('Error getting labels:', error);
            throw error;
        }
    }

    // Set up push notifications (webhook)
    async setupPushNotifications(userId: number, topicName: string): Promise<any> {
        try {
            const gmail = this.getGmailClient();
            const response = await gmail.users.watch({
                userId: 'me',
                requestBody: {
                    topicName: topicName,
                    labelIds: ['INBOX']
                }
            });

            // Store history ID for future syncs
            await pool.query(
                'INSERT INTO gmail_sync_state (user_id, last_history_id) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET last_history_id = $2',
                [userId, response.data.historyId]
            );

            console.log('Push notifications setup:', response.data);
            return response.data;
        } catch (error) {
            console.error('Error setting up push notifications:', error);
            throw error;
        }
    }

    // Extract email data from Gmail message
    extractEmailData(message: any): any {
        try {
            const headers = message.payload.headers;
            const subject = headers.find((h: any) => h.name === 'Subject')?.value || '';
            const from = headers.find((h: any) => h.name === 'From')?.value || '';
            const dateHeader = headers.find((h: any) => h.name === 'Date')?.value || '';

            // Get email received time from Gmail (internalDate is in milliseconds)
            // This is the actual time when Gmail received the email - most accurate!
            const receivedTime = message.internalDate ? new Date(parseInt(message.internalDate, 10)) : new Date(dateHeader);

            // Extract body - Gmail API returns base64url encoded data
            let body = '';

            // Try to get body from different possible locations
            if (message.payload.body && message.payload.body.data) {
                // Body is directly in payload
                body = Buffer.from(message.payload.body.data, 'base64url').toString('utf-8');
            } else if (message.payload.parts) {
                // Body is in parts (multipart email)
                for (const part of message.payload.parts) {
                    // Look for text/plain or text/html
                    if (part.mimeType === 'text/plain' && part.body?.data) {
                        body = Buffer.from(part.body.data, 'base64url').toString('utf-8');
                        break;
                    } else if (part.mimeType === 'text/html' && part.body?.data && !body) {
                        // Use HTML as fallback, strip tags properly
                        const htmlBody = Buffer.from(part.body.data, 'base64url').toString('utf-8');
                        body = this.extractTextFromHTML(htmlBody);
                    } else if (part.parts) {
                        // Nested parts (like multipart/alternative)
                        for (const nestedPart of part.parts) {
                            if (nestedPart.mimeType === 'text/plain' && nestedPart.body?.data) {
                                body = Buffer.from(nestedPart.body.data, 'base64url').toString('utf-8');
                                break;
                            } else if (nestedPart.mimeType === 'text/html' && nestedPart.body?.data && !body) {
                                const htmlBody = Buffer.from(nestedPart.body.data, 'base64url').toString('utf-8');
                                body = this.extractTextFromHTML(htmlBody);
                            }
                        }
                        if (body) break;
                    }
                }
            }

            console.log(`📧 Extracted email - Subject: "${subject}", Body length: ${body.length}, Received: ${receivedTime.toISOString()}`);

            return {
                id: message.id,
                subject,
                from,
                date: dateHeader,
                receivedAt: receivedTime, // Actual time when Gmail received the email
                body: body.trim()
            };
        } catch (error) {
            console.error('Error extracting email data:', error);
            return null;
        }
    }

    // Helper to extract text from HTML emails
    extractTextFromHTML(html: string): string {
        let text = html;

        // Remove style blocks
        text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');

        // Remove script blocks
        text = text.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');

        // Remove HTML comments
        text = text.replace(/<!--[\s\S]*?-->/g, '');

        // Remove all remaining HTML tags
        text = text.replace(/<[^>]+>/g, ' ');

        // Decode HTML entities
        text = text.replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");

        // Clean up whitespace
        text = text.replace(/\s+/g, ' ').trim();

        return text;
    }
}

export default new GmailService();
