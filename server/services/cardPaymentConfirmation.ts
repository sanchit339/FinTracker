export type ConfirmationProvider = 'kiwi' | 'cred';
export type ConfirmationKind = 'payment' | 'bill_due';

export interface CardPaymentConfirmation {
    provider: ConfirmationProvider;
    kind: ConfirmationKind;
    amount: number | null;
    cardBank: string | null;
    last4: string | null;
    paidAt: Date | null;
    reference: string | null;
}

export interface ConfirmationEmail {
    id?: string;
    from?: string | null;
    subject?: string | null;
    body?: string | null;
    receivedAt?: Date | string | null;
    date?: string | null;
}

const BANK_LABELS: Record<string, string> = {
    au: 'AU',
    'au small finance': 'AU',
    hdfc: 'HDFC',
    axis: 'Axis',
    icici: 'ICICI',
    sbi: 'SBI',
    kotak: 'Kotak',
    rbl: 'RBL',
    yes: 'Yes',
    indusind: 'IndusInd',
    idfc: 'IDFC',
    hsbc: 'HSBC'
};

export function normalizeCardBank(value: string | null | undefined): string | null {
    if (!value) return null;
    const cleaned = value
        .toLowerCase()
        .replace(/\b(limited|ltd|bank)\b/g, ' ')
        .replace(/[^a-z ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) return null;
    if (cleaned.startsWith('au')) return 'AU';
    return BANK_LABELS[cleaned] || cleaned.replace(/\b\w/g, ch => ch.toUpperCase());
}

function plainText(value: string): string {
    return value
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/gi, '&')
        .replace(/\u20b9/g, '₹')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseAmount(value: string | undefined): number | null {
    if (!value) return null;
    const amount = Number(value.replace(/,/g, ''));
    return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
}

function receivedAt(email: ConfirmationEmail): Date | null {
    if (email.receivedAt) {
        const date = new Date(email.receivedAt);
        if (!Number.isNaN(date.getTime())) return date;
    }
    if (email.date) {
        const date = new Date(email.date);
        if (!Number.isNaN(date.getTime())) return date;
    }
    return null;
}

export function isConfirmationSender(from: string | null | undefined): boolean {
    const value = (from || '').toLowerCase();
    return value.includes('kiwiclub.co.in') || value.includes('cred.club');
}

function providerOf(from: string): ConfirmationProvider | null {
    const value = from.toLowerCase();
    if (value.includes('kiwiclub.co.in')) return 'kiwi';
    if (value.includes('cred.club')) return 'cred';
    return null;
}

function parseKiwi(email: ConfirmationEmail, text: string, subject: string): CardPaymentConfirmation | null {
    const paid = text.match(/Your\s+(AU|HDFC|AXIS|ICICI|SBI|Kotak|RBL|Yes|IndusInd|IDFC|HSBC)(?:\s+Bank)?\s+Credit Card bill of\s+₹\s*([\d,]+(?:\.\d+)?)\s+has been successfully paid via Kiwi/i)
        || subject.match(/Yay!\s+Your\s+(AU|HDFC|AXIS|ICICI|SBI|Kotak|RBL|Yes|IndusInd|IDFC|HSBC)(?:\s+Bank)?\s+Credit Card bill is paid/i);
    if (paid && /successfully paid via Kiwi/i.test(text + ' ' + subject)) {
        const amountMatch = text.match(/bill of\s+₹\s*([\d,]+(?:\.\d+)?)/i);
        return {
            provider: 'kiwi',
            kind: 'payment',
            amount: parseAmount(amountMatch?.[1]),
            cardBank: normalizeCardBank(paid[1]),
            last4: null,
            paidAt: receivedAt(email),
            reference: null
        };
    }

    const due = text.match(/bill for your\s+(AU|HDFC|AXIS|ICICI|SBI|Kotak|RBL|Yes|IndusInd|IDFC|HSBC)(?:\s+Bank)?\s+Credit Card\s+[x*]{2,}\s*-?\s*(\d{4})/i);
    if (due || /Credit Card Bill is due/i.test(subject)) {
        const bankFromSubject = subject.match(/Your\s+(AU|HDFC|AXIS|ICICI|SBI|Kotak|RBL|Yes|IndusInd|IDFC|HSBC)(?:\s+Bank)?\s+Credit Card Bill is due/i);
        return {
            provider: 'kiwi',
            kind: 'bill_due',
            amount: null,
            cardBank: normalizeCardBank(due?.[1] || bankFromSubject?.[1] || null),
            last4: due?.[2] || null,
            paidAt: receivedAt(email),
            reference: null
        };
    }
    return null;
}

function parseCred(email: ConfirmationEmail, text: string, subject: string): CardPaymentConfirmation | null {
    if (!/credit card bill payment was successful/i.test(subject) && !/payment was successful/i.test(text)) {
        return null;
    }
    if (!/amount paid/i.test(text)) return null;

    const card = text.match(/(AU SMALL FINANCE BANK(?: LIMITED)?|AU Bank|HDFC Bank|Axis Bank|ICICI Bank|SBI|Kotak(?: Mahindra)? Bank|RBL Bank|Yes Bank|IndusInd Bank|IDFC(?: FIRST)? Bank|HSBC)\s*[•●*]{2,}\s*(\d{4})/i);
    const amount = text.match(/amount paid\s*₹\s*([\d,]+(?:\.\d+)?)/i);
    const utr = text.match(/UTR No\.?\s*:?\s*([A-Z0-9]+)/i);
    const order = text.match(/Order ID\s*:?\s*([A-Z0-9]+)/i);
    if (!amount) return null;

    return {
        provider: 'cred',
        kind: 'payment',
        amount: parseAmount(amount[1]),
        cardBank: normalizeCardBank(card?.[1] || null),
        last4: card?.[2] || null,
        paidAt: receivedAt(email),
        reference: utr?.[1] || order?.[1] || null
    };
}

export function parseCardPaymentConfirmation(email: ConfirmationEmail): CardPaymentConfirmation | null {
    const from = email.from || '';
    const provider = providerOf(from);
    if (!provider) return null;
    const subject = email.subject || '';
    const text = plainText(email.body || '');
    if (provider === 'kiwi') return parseKiwi(email, text, subject);
    return parseCred(email, text, subject);
}
