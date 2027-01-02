import { CREDIT_CARD_REPAYMENT_CATEGORY, cardPurchaseMerchant, isCreditCardRepayment } from './creditCardRepayment.js';
import { maskLast4 } from './accountIdentity.js';
export interface EmailData {
    id: string;
    subject: string;
    body: string;
    receivedAt: Date;
    from: string;
}

export interface ParsedTransaction {
    error?: false;
    bank: string;
    amount: number | null;
    type: 'DEBIT' | 'CREDIT' | null;
    accountNumber: string | null;
    date: Date;
    balance: number | null;
    description: string;
    merchant: string | null;
    rawBody: string;
}

export interface EmailParseError {
    error: true;
    errorMessage: string;
    subject: string;
    bodyPreview: string;
}

class EmailParser {
    private static readonly MONTH_NAME_TO_INDEX: Record<string, number> = {
        jan: 0, january: 0,
        feb: 1, february: 1,
        mar: 2, march: 2,
        apr: 3, april: 3,
        may: 4,
        jun: 5, june: 5,
        jul: 6, july: 6,
        aug: 7, august: 7,
        sep: 8, sept: 8, september: 8,
        oct: 9, october: 9,
        nov: 10, november: 10,
        dec: 11, december: 11
    };

    private buildDateWithReceivedTime(day: number, monthIndex: number, year: number, receivedAt: Date): Date {
        // Use DATE from the email body with TIME from Gmail-received timestamp in IST.
        // This avoids server-timezone (UTC) shifts that can move 17th -> 18th in UI.
        const istTimeParts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        }).formatToParts(receivedAt);

        const istHour = parseInt(istTimeParts.find(p => p.type === 'hour')?.value || '0', 10);
        const istMinute = parseInt(istTimeParts.find(p => p.type === 'minute')?.value || '0', 10);
        const istSecond = parseInt(istTimeParts.find(p => p.type === 'second')?.value || '0', 10);

        const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const timeStr = `${String(istHour).padStart(2, '0')}:${String(istMinute).padStart(2, '0')}:${String(istSecond).padStart(2, '0')}`;
        return new Date(`${dateStr}T${timeStr}+05:30`);
    }

    private buildDateWithIstClock(
        day: number,
        monthIndex: number,
        year: number,
        hour: number,
        minute: number,
        second: number
    ): Date {
        const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
        return new Date(`${dateStr}T${timeStr}+05:30`);
    }

    private toPlainText(body: string): string {
        if (!body || !body.includes('<')) return body || '';
        return body
            .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
            .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/\s+/g, ' ')
            .trim();
    }

    private to24Hour(hour: number, ampm?: string): number {
        if (!ampm) return hour;
        const marker = ampm.toLowerCase();
        if (marker === 'pm' && hour < 12) return hour + 12;
        if (marker === 'am' && hour === 12) return 0;
        return hour;
    }

    // Parse HDFC Bank transaction emails
    // Formats covered:
    // 1) "Rs. 1234.00 has been debited from account xyz to VPA gpay-xxx@okbizaxis on 09-01-26."
    // 2) UPI credit: "Sender: NAME (VPA: vpa@bank)"
    // 3) Deposit alert: "Amount received: INR 57,253.00 ... Date: 31-JUL-2026 ... NEFT Cr-...-TATA..."
    parseHDFC(emailData: EmailData): ParsedTransaction | EmailParseError {
        try {
            const { subject, body, receivedAt } = emailData;
            const haystack = `${subject}\n${body}`;

            console.log('=== PARSING HDFC EMAIL ===');
            console.log('Subject:', subject);
            console.log('Body preview:', body.substring(0, 300));
            console.log('Email received at:', receivedAt);

            const patterns = {
                // Prefer explicit amount labels used in newer deposit/credit alerts
                amountLabeled: /(?:Amount\s+received|Amount|Txn\s*Amount|Transaction\s+Amount)\s*[:\-]?\s*(?:Rs\.?\s*)?(?:INR\s*)?([,\d]+(?:\.\d{1,2})?)/i,
                // Match: Rs. 123.00 or Rs.INR 1,234.56 or INR 57,253.00 or Rs 123
                amount: /(?:Rs\.?\s*(?:INR\s*)?|INR\s*)([,\d]+(?:\.\d{1,2})?)/i,
                // Match: debited, credited, added, withdrawn, deducted, deposit, received a credit
                type: /(debited|credited|withdrawn|deducted|received\s+a\s+credit|credit\s+in\s+your|deposit(?:ed)?|added)/i,
                // Match: Account: XX9791 | account ending in 9791 | account ending 9791
                account: /Account\s*[:\-]?\s*((?:XX|X{2,}|[*xX]{2,})?\d{3,})/i,
                accountEnding: /account\s+(?:ending\s+in\s+|ending\s+)([A-Z0-9*X]+)/i,
                // Match: everything after "to VPA", "towards VPA" until " on " (debit format)
                recipient: /(?:to|towards)\s+(?:VPA\s+)?(.+?)(?=\s+on\s+\d)/i,
                // Match: "Sender: NAME (VPA: vpa@bank)" — structured UPI credit format
                sender: /Sender:\s+([^(\r\n]+?)\s*\(VPA:\s*([^)]+)\)/i,
                // NEFT/IMPS credit reference: NEFT Cr-CITI...-TATA CONSULTANCY SERVICES LIMITED-NAME-REF
                neftCredit: /(?:NEFT|IMPS|RTGS)\s*Cr[\s\-]+([^\n\r<]+)/i,
                // Match: Avl Bal / Available Balance with Rs or INR
                balance: /(?:Avl\s+Bal|Available\s+Balance)\s*[:\-]?\s*(?:Rs\.?\s*)?(?:INR\s*)?([,\d]+(?:\.\d{1,2})?)/i
            };

            const transaction: ParsedTransaction = {
                bank: 'HDFC Bank',
                amount: null,
                type: null,
                accountNumber: null,
                date: receivedAt, // Use email received time as transaction time!
                balance: null,
                description: '',
                merchant: null,
                rawBody: body
            };

            // Extract amount (labeled first, then generic Rs/INR)
            const amountMatch =
                body.match(patterns.amountLabeled) ||
                subject.match(patterns.amountLabeled) ||
                body.match(patterns.amount) ||
                subject.match(patterns.amount);
            if (amountMatch) {
                transaction.amount = parseFloat(amountMatch[1].replace(/,/g, ''));
                console.log('✓ Amount:', transaction.amount);
            } else {
                console.log('✗ Amount not found');
            }

            // Extract type
            const typeMatch = body.match(patterns.type) || subject.match(patterns.type);
            if (typeMatch) {
                const typeWord = typeMatch[1].toLowerCase().replace(/\s+/g, ' ').trim();
                if (
                    typeWord === 'debited' ||
                    typeWord === 'withdrawn' ||
                    typeWord === 'deducted'
                ) {
                    transaction.type = 'DEBIT';
                } else if (
                    typeWord === 'credited' ||
                    typeWord === 'added' ||
                    typeWord === 'received a credit' ||
                    typeWord.startsWith('credit in your') ||
                    typeWord.startsWith('deposit')
                ) {
                    transaction.type = 'CREDIT';
                }
                console.log('✓ Type:', transaction.type);
            } else {
                console.log('✗ Type not found');
            }

            // Subject/body deposit alert fallback
            if (!transaction.type) {
                const lower = haystack.toLowerCase();
                if (
                    lower.includes('deposit alert') ||
                    lower.includes('new deposit') ||
                    lower.includes('amount received') ||
                    lower.includes('neft cr') ||
                    lower.includes('imps cr') ||
                    lower.includes('rtgs cr')
                ) {
                    transaction.type = 'CREDIT';
                    console.log('✓ Type inferred as CREDIT (deposit/credit alert)');
                } else if (lower.includes('debited') || lower.includes('withdrawn')) {
                    transaction.type = 'DEBIT';
                    console.log('✓ Type inferred as DEBIT');
                }
            }

            // Salary / employer credits must always be CREDIT income.
            const salaryHint = haystack.toLowerCase();
            if (
                salaryHint.includes('salary') ||
                salaryHint.includes('tata consultancy') ||
                salaryHint.includes('neft cr') ||
                salaryHint.includes('imps cr') ||
                salaryHint.includes('imps-cr') ||
                /salary\s*(credit|cr|credited)/i.test(salaryHint)
            ) {
                transaction.type = 'CREDIT';
                console.log('✓ Type forced to CREDIT (salary/income hint)');
            }

            // Extract account number — prefer labeled Account: XX9791 over loose matches
            const accountMatch =
                body.match(patterns.account) ||
                body.match(patterns.accountEnding) ||
                subject.match(patterns.account);
            if (accountMatch) {
                const accountValue = accountMatch[1].trim();
                // Guard against false positives like "balance"
                if (!/^(balance|details|number|no)$/i.test(accountValue)) {
                    // Store only the last 4 digits, and drop captures with no
                    // digits at all ("in", "from"), which are not account numbers.
                    transaction.accountNumber = maskLast4(accountValue);
                    console.log('✓ Account:', transaction.accountNumber);
                } else {
                    console.log('✗ Account false positive ignored:', accountValue);
                }
            } else {
                console.log('✗ Account not found');
            }

            // HDFC credit card purchase alerts name the card, not an account:
            // "debited from your HDFC Bank Credit Card ending 9673 towards ..."
            if (!transaction.accountNumber) {
                const cardEnding = haystack.match(/credit\s+card\s+ending\s+(?:in\s+)?(?:[x*]*)(\d{4})\b/i);
                if (cardEnding) {
                    transaction.accountNumber = cardEnding[1];
                    console.log('✓ Card:', transaction.accountNumber);
                }
            }

            // Extract recipient/merchant
            // Debit format: 'towards VPA vpa@bank on DD-MM-YY'
            // UPI credit: 'Sender: NAME (VPA: vpa@bank)'
            // NEFT salary credit: 'Reference Details: NEFT Cr-...-TATA CONSULTANCY...'
            const recipientMatch = body.match(patterns.recipient);
            const senderMatch = body.match(patterns.sender);
            const neftCreditMatch = body.match(patterns.neftCredit);

            if (recipientMatch) {
                transaction.merchant = recipientMatch[1].trim();
                transaction.description = `${transaction.type === 'DEBIT' ? 'Payment to' : 'Payment from'} ${transaction.merchant}`;
                console.log('✓ Merchant (recipient):', transaction.merchant);
            } else if (senderMatch) {
                const senderName = senderMatch[1].trim();
                const senderVpa = senderMatch[2].trim();
                transaction.merchant = `${senderName} (${senderVpa})`;
                transaction.description = `Payment from ${senderName} (${senderVpa})`;
                console.log('✓ Merchant (sender):', transaction.merchant);
            } else if (neftCreditMatch) {
                // Example: CITI0100000-TATA CONSULTANCY SERVICES LIMITED-SANCHIT BHARAT INGALE-CITIN...
                const ref = neftCreditMatch[1].trim();
                const parts = ref.split('-').map((part) => part.trim()).filter(Boolean);
                // Prefer the first long alpha token group that looks like an organization/person name
                const namePart =
                    parts.find((part) => /tata|consultancy|limited|ltd|pvt|private|services/i.test(part)) ||
                    parts.find((part) => /[A-Za-z]{4,}/.test(part) && !/^[A-Z]{4}\d/.test(part)) ||
                    parts[1] ||
                    ref;
                transaction.merchant = namePart;
                transaction.description = `Payment from ${namePart}`;
                console.log('✓ Merchant (NEFT/IMPS credit):', transaction.merchant);
            } else {
                transaction.description = subject || 'HDFC Transaction';
                console.log('✗ Merchant not found, using subject');
            }

            // Extract balance
            const balanceMatch = body.match(patterns.balance);
            if (balanceMatch) {
                transaction.balance = parseFloat(balanceMatch[1].replace(/,/g, ''));
                console.log('✓ Balance:', transaction.balance);
            }

            // Extract transaction date from email body.
            // Supports numeric months and month names: 31-JUL-2026, 31/07/2026, 23-07-26
            const datePatterns: RegExp[] = [
                /on\s+(\d{1,2})-(\d{1,2})-(\d{2,4})/i,
                /on\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i,
                /dated?\s+(\d{1,2})-(\d{1,2})-(\d{2,4})/i,
                /dated?\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i,
                /Date\s*[:\-]?\s*(\d{1,2})-(\d{1,2})-(\d{2,4})/i,
                /Date\s*[:\-]?\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i,
                // Deposit alert format: Date: 31-JUL-2026
                /Date\s*[:\-]?\s*(\d{1,2})-([A-Za-z]{3,9})-(\d{2,4})/i,
                /Date\s*[:\-]?\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{2,4})/i,
                /on\s+(\d{1,2})-([A-Za-z]{3,9})-(\d{2,4})/i
            ];

            let transactionDate: Date | null = null;
            for (const pattern of datePatterns) {
                const dateMatch = body.match(pattern);
                if (!dateMatch) continue;

                const day = parseInt(dateMatch[1], 10);
                const monthToken = dateMatch[2];
                let year = parseInt(dateMatch[3], 10);

                let monthIndex: number;
                if (/^\d+$/.test(monthToken)) {
                    monthIndex = parseInt(monthToken, 10) - 1;
                } else {
                    monthIndex = EmailParser.MONTH_NAME_TO_INDEX[monthToken.toLowerCase()];
                    if (monthIndex === undefined) {
                        continue;
                    }
                }

                if (year < 100) {
                    year = year < 50 ? 2000 + year : 1900 + year;
                }

                if (day < 1 || day > 31 || monthIndex < 0 || monthIndex > 11) {
                    continue;
                }

                transactionDate = this.buildDateWithReceivedTime(day, monthIndex, year, receivedAt);
                console.log('✓ Transaction Date (from email body + received time):', transactionDate.toISOString());
                break;
            }

            // Use parsed date if found, otherwise fallback to email received time
            transaction.date = transactionDate || receivedAt;
            if (!transactionDate) {
                console.log('ℹ️ Transaction Date not found in body, using email received time:', receivedAt.toISOString());
            }

            // Check if we have minimum required fields
            if (!transaction.amount || !transaction.type) {
                const missingFields: string[] = [];
                if (!transaction.amount) missingFields.push('amount');
                if (!transaction.type) missingFields.push('type');
                const errorMsg = `Missing required fields: ${missingFields.join(', ')}. Body preview: ${body.substring(0, 200)}`;
                console.log('✗ PARSING FAILED -', errorMsg);

                return {
                    error: true,
                    errorMessage: errorMsg,
                    subject,
                    bodyPreview: body.substring(0, 500)
                };
            }

            console.log('✓ PARSING SUCCESS');
            return transaction;
        } catch (error: any) {
            console.error('Error parsing HDFC email:', error);
            return {
                error: true,
                errorMessage: `Exception: ${error.message}`,
                subject: emailData.subject,
                bodyPreview: emailData.body?.substring(0, 500) || ''
            };
        }
    }

    // AU Bank credit card alert:
    // "INR 257.00 were spent on your AU Credit Card xx3150 at UPI/BLINKIT on 30-11-2026 at 01:37:53 pm."
    parseAU(emailData: EmailData): ParsedTransaction | EmailParseError {
        try {
            const { subject, receivedAt } = emailData;
            const body = this.toPlainText(emailData.body);

            console.log('=== PARSING AU BANK EMAIL ===');
            console.log('Subject:', subject);
            console.log('Body preview:', body.substring(0, 300));

            const transaction: ParsedTransaction = {
                bank: 'AU Bank',
                amount: null,
                type: null,
                accountNumber: null,
                date: receivedAt,
                balance: null,
                description: '',
                merchant: null,
                rawBody: emailData.body
            };

            const spentMatch = body.match(
                /(?:INR|Rs\.?)\s*([,\d]+(?:\.\d{1,2})?)\s+(?:were|was|has been|have been)\s+spent\b/i
            );
            const debitMatch = body.match(
                /(?:INR|Rs\.?)\s*([,\d]+(?:\.\d{1,2})?)\s+(?:has been\s+|have been\s+|were\s+|was\s+)?(?:debited|deducted|withdrawn)\b/i
            );
            const creditMatch = body.match(
                /(?:INR|Rs\.?)\s*([,\d]+(?:\.\d{1,2})?)\s+(?:has been\s+|have been\s+|were\s+|was\s+)?(?:credited|refunded|reversed)\b/i
            );

            const candidates: { index: number; amount: string; type: 'DEBIT' | 'CREDIT' }[] = [];
            if (spentMatch?.index !== undefined) {
                candidates.push({ index: spentMatch.index, amount: spentMatch[1], type: 'DEBIT' });
            }
            if (debitMatch?.index !== undefined) {
                candidates.push({ index: debitMatch.index, amount: debitMatch[1], type: 'DEBIT' });
            }
            if (creditMatch?.index !== undefined) {
                candidates.push({ index: creditMatch.index, amount: creditMatch[1], type: 'CREDIT' });
            }
            candidates.sort((a, b) => a.index - b.index);

            if (candidates.length > 0) {
                transaction.amount = parseFloat(candidates[0].amount.replace(/,/g, ''));
                transaction.type = candidates[0].type;
                console.log('✓ Amount:', transaction.amount, 'Type:', transaction.type);
            } else {
                console.log('✗ Amount/type not found');
            }

            // "AU Credit Card xx3150", older "AU Bank Credit Card xx3150",
            // and payment alerts "credited to your Card xx3150".
            const cardMatch =
                body.match(/AU\s+(?:Bank\s+)?Credit\s+Card\s+([xX*]{2,}\s?\d{3,6})/i) ||
                body.match(/\bCard\s+([xX*]{2,}\s?\d{3,6})/i);
            if (cardMatch) {
                transaction.accountNumber = maskLast4(cardMatch[1]);
                console.log('✓ Card:', transaction.accountNumber);
            }

            // "at UPI/BLINKIT on 30-11-2026 at 01:37:53 pm"
            const merchantDateMatch = body.match(
                /\bat\s+(.+?)\s+on\s+(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+at\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm))?/i
            );
            if (merchantDateMatch) {
                const merchant = merchantDateMatch[1].trim().replace(/[.\s]+$/, '');
                if (merchant && !/^https?:/i.test(merchant)) {
                    transaction.merchant = merchant;
                    transaction.description = transaction.type === 'CREDIT'
                        ? `Refund at ${merchant}`
                        : `Spent at ${merchant}`;
                    console.log('✓ Merchant:', transaction.merchant);
                }

                const day = parseInt(merchantDateMatch[2], 10);
                const monthIndex = parseInt(merchantDateMatch[3], 10) - 1;
                const year = parseInt(merchantDateMatch[4], 10);
                if (day >= 1 && day <= 31 && monthIndex >= 0 && monthIndex <= 11) {
                    if (merchantDateMatch[5]) {
                        const hour = this.to24Hour(parseInt(merchantDateMatch[5], 10), merchantDateMatch[8]);
                        const minute = parseInt(merchantDateMatch[6], 10);
                        const second = merchantDateMatch[7] ? parseInt(merchantDateMatch[7], 10) : 0;
                        transaction.date = this.buildDateWithIstClock(day, monthIndex, year, hour, minute, second);
                    } else {
                        transaction.date = this.buildDateWithReceivedTime(day, monthIndex, year, receivedAt);
                    }
                    console.log('✓ Transaction Date:', transaction.date.toISOString());
                }
            }

            // Payment alerts: "Payment of Rs.16,172.33 was credited to your Card xx3150 on 01/01/2027."
            // No merchant and a DD/MM/YYYY date, so the merchant/date pattern above does not apply.
            const slashDateMatch = body.match(/\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\b/i);
            if (slashDateMatch && transaction.date === receivedAt) {
                const day = parseInt(slashDateMatch[1], 10);
                const monthIndex = parseInt(slashDateMatch[2], 10) - 1;
                const year = parseInt(slashDateMatch[3], 10);
                if (day >= 1 && day <= 31 && monthIndex >= 0 && monthIndex <= 11) {
                    transaction.date = this.buildDateWithReceivedTime(day, monthIndex, year, receivedAt);
                    console.log('✓ Transaction Date (DD/MM/YYYY):', transaction.date.toISOString());
                }
            }

            if (!transaction.description) {
                if (/payment alert/i.test(subject || '') || /payment of\s+(?:rs\.?|inr)\s*[\d,]+.*credited to your card/i.test(body)) {
                    transaction.description = 'AU Bank Credit Card Payment';
                    transaction.merchant = transaction.merchant || 'AU Bank Credit Card Payment';
                } else {
                    transaction.description = subject || 'AU Bank Credit Card Transaction';
                }
            }

            if (!transaction.amount || !transaction.type) {
                const missingFields: string[] = [];
                if (!transaction.amount) missingFields.push('amount');
                if (!transaction.type) missingFields.push('type');
                const errorMsg = `Missing required fields: ${missingFields.join(', ')}. Body preview: ${body.substring(0, 200)}`;
                console.log('✗ PARSING FAILED -', errorMsg);
                return {
                    error: true,
                    errorMessage: errorMsg,
                    subject,
                    bodyPreview: body.substring(0, 500)
                };
            }

            console.log('✓ PARSING SUCCESS');
            return transaction;
        } catch (error: any) {
            console.error('Error parsing AU Bank email:', error);
            return {
                error: true,
                errorMessage: `Exception: ${error.message}`,
                subject: emailData.subject,
                bodyPreview: emailData.body?.substring(0, 500) || ''
            };
        }
    }

    // AU Bank credit-card alerts come from several mailboxes on aubank.in and,
    // since 10 Dec 2026, on au.bank.in, e.g. aucreditcardsalerts@au.bank.in.
    // Also accept any AU sender when the subject is an AU credit-card alert,
    // so a new mailbox variant is still parsed. Marketing, statements and
    // support mail from AU do not use these subjects.
    private isAuBankAlert(fromLower: string, subject: string): boolean {
        const address = (fromLower.match(/<([^>]+)>/)?.[1] || fromLower).trim();
        const at = address.lastIndexOf('@');
        if (at < 0) return false;
        const local = address.slice(0, at);
        const domain = address.slice(at + 1);
        if (domain !== 'aubank.in' && domain !== 'au.bank.in') return false;

        if (/^(?:au)?credit_?cards?\.?alerts?$/.test(local)) return true;

        return /AU Bank Credit Card (?:Transaction|Payment) Alert/i.test(subject);
    }

    // Route by sender. HDFC savings alerts and AU credit-card alerts.
    parseEmail(emailData: EmailData): ParsedTransaction | EmailParseError | null {
        const { from } = emailData;

        if (!from) return null;

        const fromLower = from.toLowerCase();

        if (this.isAuBankAlert(fromLower, emailData.subject || '')) {
            return this.parseAU(emailData);
        }

        if (fromLower.includes('alerts@hdfcbank.bank.in')) {
            return this.parseHDFC(emailData);
        }

        console.log('Unknown bank email from:', from);
        return null;
    }

    // Categorize transaction based on description
    categorizeTransaction(description: string, amount: any = null, type?: string | null, bank?: string | null): string {
        if (!description) return 'Uncategorized';

        if (isCreditCardRepayment(description, type, bank)) {
            return CREDIT_CARD_REPAYMENT_CATEGORY;
        }

        // Older HDFC alerts stored the whole purchase message as the description.
        // Categorize the merchant, not the words describing the card used.
        const purchaseMerchant = cardPurchaseMerchant(description);
        if (purchaseMerchant !== null) {
            if (!purchaseMerchant) {
                return Number(amount) === 13 ? 'Transportation' : 'Uncategorized';
            }
            const result = this.categorizeTransaction(purchaseMerchant, amount, type, bank);
            // Paying for a purchase doesn't become a repayment based on its merchant.
            return result === CREDIT_CARD_REPAYMENT_CATEGORY ? 'Uncategorized' : result;
        }

        const desc = description.toLowerCase();

        // Exact amount overrides (e.g. ₹13 is almost always transportation like BEST bus)
        if (amount === 13 || amount === 13.00 || amount === '13' || amount === '13.00') {
            return 'Transportation';
        }

        // Investment
        if (desc.includes('groww') || desc.includes('zerodha') ||
            desc.includes('mutual fund') || desc.includes('investment') ||
            desc.includes('stock') || desc.includes('sip')) {
            return 'Investment';
        }

        // Rent
        if (desc.includes('rentok') || desc.includes('rent') ||
            desc.includes('rental') || desc.includes('landlord')) {
            return 'Rent';
        }

        // Salary/Income — check early so UPI/NEFT salary is not mislabeled
        // as Digital Payments, and so "credited" is not caught by Credit Card Bill.
        if (desc.includes('salary') ||
            desc.includes('tata consultancy') ||
            desc.includes('tata consultancy services') ||
            desc.includes('payment received') ||
            (desc.includes('income') && !desc.includes('credit card'))) {
            return 'Salary';
        }

        // Food & Dining (check early - specific)
        if (desc.includes('swiggy') || desc.includes('zomato') ||
            desc.includes('food') || desc.includes('restaurant') ||
            desc.includes('cafe') || desc.includes('pizza') ||
            desc.includes('burger') || desc.includes('dominos') ||
            desc.includes('hotel') ||
            desc.includes('sangita maruti pujari') ||
            desc.includes('radhakrushna shamrao mahadik') ||
            desc.includes('sudhakar chandrakant khobrekar') ||
            desc.includes('new guru snacks centre') ||
            desc.includes('guru snacks') ||
            desc.includes('sunita laxman dhanawade') ||
            desc.includes('dhanawade') ||
            desc.includes('zepto') || desc.includes('blinkit')) {
            return 'Food & Dining';
        }

        // Transportation (check before Digital Payments - specific)
        if (desc.includes('uber') || desc.includes('ola') ||
            desc.includes('rapido') || desc.includes('petrol') ||
            desc.includes('fuel') || desc.includes('metro') ||
            desc.includes('bus') || desc.includes('taxi') ||
            desc.includes('chalo') || desc.includes('railway') ||
            desc.includes('train') || desc.includes('irctc') ||
            desc.includes('indian railways') || desc.includes('best') ||
            desc.includes('pmpml') || desc.includes('nmmt') ||
            desc.includes('auto') || desc.includes('rickshaw') ||
            desc.includes('ticket')) {
            return 'Transportation';
        }

        // Shopping
        if (desc.includes('amazon') || desc.includes('flipkart') ||
            desc.includes('myntra') || desc.includes('shop') ||
            desc.includes('store') || desc.includes('purchase')) {
            return 'Shopping';
        }

        // Bills & Utilities
        if (desc.includes('electricity') || desc.includes('water') ||
            desc.includes('gas') || desc.includes('broadband') ||
            desc.includes('mobile') || desc.includes('recharge') ||
            desc.includes('bill') || desc.includes('jio') ||
            desc.includes('airtel') || desc.includes('vi')) {
            return 'Bills & Utilities';
        }

        // Digital Payments & UPI (generic - keep after specific biller checks)
        if (desc.includes('gpay') || desc.includes('phonepe') ||
            desc.includes('paytm') || desc.includes('upi') ||
            desc.includes('@') || desc.includes('ybl') ||
            desc.includes('okaxis') || desc.includes('payu')) {
            return 'Digital Payments';
        }

        // Entertainment
        if (desc.includes('netflix') || desc.includes('spotify') ||
            desc.includes('prime') || desc.includes('hotstar') ||
            desc.includes('movie') || desc.includes('game')) {
            return 'Entertainment';
        }

        // Healthcare
        if (desc.includes('hospital') || desc.includes('doctor') ||
            desc.includes('medical') || desc.includes('pharmacy') ||
            desc.includes('medicine') || desc.includes('health')) {
            return 'Healthcare';
        }

        // Generic credit wording only after specific rules
        if (desc.includes('credited')) {
            return 'Other Income';
        }

        return 'Uncategorized';
    }
}

export default new EmailParser();
