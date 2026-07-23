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
    // Parse HDFC Bank transaction emails
    // Format: "Dear Customer, Rs. 1234.00 has been debited from account xyz to VPA gpay-xxx@okbizaxis on 09-01-26."
    parseHDFC(emailData: EmailData): ParsedTransaction | EmailParseError {
        try {
            const { subject, body, receivedAt } = emailData;

            console.log('=== PARSING HDFC EMAIL ===');
            console.log('Subject:', subject);
            console.log('Body preview:', body.substring(0, 300));
            console.log('Email received at:', receivedAt);

            const patterns = {
                // Match: Rs. 123.00 or Rs.INR 1,234.56 or Rs 123
                amount: /Rs\.?\s*(?:INR\s*)?([,\d]+\.?\d*)/i,
                // Match: debited, credited, added, withdrawn, deducted
                type: /(debited|credited|added|withdrawn|deducted)/i,
                // Match: account number — handles both 'ending 9791' and 'ending in 9791' (new credit format)
                account: /account\s+(?:ending\s+in\s+|ending\s+)?([A-Z0-9*X]+)/i,
                // Match: everything after "to VPA", "towards VPA" until " on " (debit format)
                recipient: /(?:to|towards)\s+(?:VPA\s+)?(.+?)(?=\s+on\s+\d)/i,
                // Match: "Sender: NAME (VPA: vpa@bank)" — new structured credit format
                sender: /Sender:\s+([^(\r\n]+?)\s*\(VPA:\s*([^)]+)\)/i,
                // Match: Avl Bal or Available balance
                balance: /(?:Avl\s+Bal|Available\s+balance)[:\s]*Rs\.?\s*(?:INR\s*)?([,\d]+\.?\d*)/i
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

            // Extract amount
            const amountMatch = body.match(patterns.amount) || subject.match(patterns.amount);
            if (amountMatch) {
                transaction.amount = parseFloat(amountMatch[1].replace(/,/g, ''));
                console.log('✓ Amount:', transaction.amount);
            } else {
                console.log('✗ Amount not found');
            }

            // Extract type
            const typeMatch = body.match(patterns.type) || subject.match(patterns.type);
            if (typeMatch) {
                const typeWord = typeMatch[1].toLowerCase();
                // Map variations to DEBIT/CREDIT
                if (typeWord === 'debited' || typeWord === 'withdrawn' || typeWord === 'deducted') {
                    transaction.type = 'DEBIT';
                } else if (typeWord === 'credited' || typeWord === 'added') {
                    transaction.type = 'CREDIT';
                }
                console.log('✓ Type:', transaction.type);
            } else {
                console.log('✗ Type not found');
            }

            // Extract account number
            const accountMatch = body.match(patterns.account) || subject.match(patterns.account);
            if (accountMatch) {
                transaction.accountNumber = accountMatch[1];
                console.log('✓ Account:', transaction.accountNumber);
            } else {
                console.log('✗ Account not found');
            }

            // Extract recipient/merchant
            // Debit format: 'towards VPA vpa@bank on DD-MM-YY'
            // Credit format (new): 'Sender: NAME (VPA: vpa@bank)'
            const recipientMatch = body.match(patterns.recipient);
            const senderMatch = body.match(patterns.sender);

            if (recipientMatch) {
                transaction.merchant = recipientMatch[1];
                transaction.description = `${transaction.type === 'DEBIT' ? 'Payment to' : 'Payment from'} ${recipientMatch[1]}`;
                console.log('✓ Merchant (recipient):', transaction.merchant);
            } else if (senderMatch) {
                // New credit email format: extract sender name + VPA
                const senderName = senderMatch[1].trim();
                const senderVpa = senderMatch[2].trim();
                transaction.merchant = `${senderName} (${senderVpa})`;
                transaction.description = `Payment from ${senderName} (${senderVpa})`;
                console.log('✓ Merchant (sender):', transaction.merchant);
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
            // HDFC templates vary (DD-MM-YY, DD-MM-YYYY, DD/MM/YY, DD/MM/YYYY).
            const datePatterns = [
                /on\s+(\d{2})-(\d{2})-(\d{2,4})/i,
                /on\s+(\d{2})\/(\d{2})\/(\d{2,4})/i,
                /dated?\s+(\d{2})-(\d{2})-(\d{2,4})/i,
                /dated?\s+(\d{2})\/(\d{2})\/(\d{2,4})/i,
                // New credit email format: 'a. Date: 23-07-26'
                /[Dd]ate[:\s]+(\d{2})-(\d{2})-(\d{2,4})/,
                /[Dd]ate[:\s]+(\d{2})\/(\d{2})\/(\d{2,4})/
            ];

            let transactionDate: Date | null = null;
            for (const pattern of datePatterns) {
                const dateMatch = body.match(pattern);
                if (dateMatch) {
                    const day = parseInt(dateMatch[1]);
                    const month = parseInt(dateMatch[2]) - 1; // JS months are 0-indexed
                    let year = parseInt(dateMatch[3], 10);

                    // Convert 2-digit year to 4-digit (26 -> 2026). Keep 4-digit as-is.
                    if (year < 100) {
                        year = year < 50 ? 2000 + year : 1900 + year;
                    }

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

                    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const timeStr = `${String(istHour).padStart(2, '0')}:${String(istMinute).padStart(2, '0')}:${String(istSecond).padStart(2, '0')}`;
                    transactionDate = new Date(`${dateStr}T${timeStr}+05:30`);
                    console.log('✓ Transaction Date (from email body + received time):', transactionDate.toISOString());
                    break;
                }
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

                // Return error details instead of null for better debugging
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

    // Main parse function - only HDFC for now
    parseEmail(emailData: EmailData): ParsedTransaction | EmailParseError | null {
        const { from } = emailData;

        if (!from) return null;

        const fromLower = from.toLowerCase();

        if (fromLower.includes('hdfc')) {
            return this.parseHDFC(emailData);
        }

        console.log('Unknown bank email from:', from);
        return null;
    }

    // Categorize transaction based on description
    categorizeTransaction(description: string, amount: any = null): string {
        if (!description) return 'Uncategorized';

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

        // Credit Card Bill
        if (desc.includes('cred') || desc.includes('credit card') ||
            desc.includes('cc bill') || desc.includes('card payment')) {
            return 'Credit Card Bill';
        }

        // Food & Dining (check early - specific)
        if (desc.includes('swiggy') || desc.includes('zomato') ||
            desc.includes('food') || desc.includes('restaurant') ||
            desc.includes('cafe') || desc.includes('pizza') ||
            desc.includes('burger') || desc.includes('dominos') ||
            desc.includes('hotel') ||
            desc.includes('sangita maruti pujari') ||
            desc.includes('radhakrushna shamrao mahadik') ||
            desc.includes('sudhakar chandrakant khobrekar')) {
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

        // Salary/Income
        if (desc.includes('salary') || desc.includes('credited') ||
            desc.includes('income') || desc.includes('payment received') ||
            desc.includes('tata consultancy services')) {
            return 'Salary';
        }

        return 'Uncategorized';
    }
}

export default new EmailParser();
