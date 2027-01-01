import dotenv from 'dotenv';

dotenv.config();

export interface BankFilter {
    from: string[];
    subject: string[];
    /**
     * Optional extra Gmail search clauses, OR-ed with the from: clauses.
     * Used to catch sender variants of the same alert family.
     */
    extraQueries?: string[];
}

export interface GmailConfig {
    clientId?: string;
    clientSecret?: string;
    redirectUri: string;
    refreshToken?: string;
    scopes: string[];
    bankEmailFilters: Record<string, BankFilter>;
    syncIntervalMinutes: number;
    maxEmailsPerSync: number;
    lookbackDays: number;
}

export const gmailConfig: GmailConfig = {
    clientId: process.env.GMAIL_CLIENT_ID,
    clientSecret: process.env.GMAIL_CLIENT_SECRET,
    redirectUri: process.env.GMAIL_REDIRECT_URI || 'http://localhost:3000/api/gmail/callback',
    refreshToken: process.env.GMAIL_REFRESH_TOKEN,

    // Gmail API scopes
    scopes: [
        'https://www.googleapis.com/auth/gmail.readonly'
    ],

    // Email filters for bank transactions
    bankEmailFilters: {
        'HDFC Bank': {
            from: ['alerts@hdfcbank.bank.in'],
            subject: [] // Transaction alerts only
        },
        'AU Bank': {
            // AU rotates the alert mailbox. Old domain aubank.in (until 9 Dec 2026),
            // new domain au.bank.in (from 10 Dec 2026). Keep every variant seen.
            from: [
                'aucreditcard.alerts@aubank.in',
                'aucreditcards.alerts@aubank.in',
                'creditcard.alerts@aubank.in',
                'creditcards.alerts@aubank.in',
                'creditcards.alert@aubank.in',
                'aucreditcardalerts@au.bank.in',
                'aucreditcardsalerts@au.bank.in',
                'creditcardalerts@au.bank.in',
                'creditcardsalert@au.bank.in',
                'creditcardsalerts@au.bank.in'
            ],
            subject: [], // Match all subjects from these senders
            // Safety net for future mailbox variants: any AU sender whose subject is
            // an AU credit-card alert. Statements, marketing and support mail from
            // aubank.in do not use these subjects.
            extraQueries: [
                '((from:aubank.in OR from:au.bank.in) (subject:"AU Bank Credit Card Transaction Alert" OR subject:"AU Bank Credit Card Payment Alert"))'
            ]
        },
        // Payment confirmations and bill-due mail. These are stored separately
        // and never inserted as transactions.
        'Card confirmations': {
            from: [
                'billreminder@kiwiclub.co.in',
                'protect@cred.club',
                'from@cred.club'
            ],
            subject: [],
            extraQueries: [
                'from:kiwiclub.co.in',
                'from:cred.club'
            ]
        }
    },

    // Sync settings
    syncIntervalMinutes: 10, // Poll every 10 minutes
    maxEmailsPerSync: 50,
    lookbackDays: 90 // Only sync emails from last 90 days on first sync
};

export default gmailConfig;
