import { useState } from 'react';
import { CreditCard, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatINR, formatShortDate } from '@/lib/format';

interface Account {
  account_id: string;
  bank_name: string;
  masked_account_number?: string;
  account_type: string;
}

interface BankCardProps {
  account: Account;
}

interface BalanceData {
  balance: { amount: number };
  lastUpdated: string;
}

interface Transaction {
  description: string;
  date: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number;
}

const BANK_ACCENT: Record<string, string> = {
  'HDFC Bank': 'bg-[#004C8F]',
  'AU Bank': 'bg-[#E87722]',
  'Union Bank of India': 'bg-[#E31E24]',
  'Indian Overseas Bank': 'bg-[#FF6600]',
};

function BankCard({ account }: BankCardProps) {
  const [showBalance, setShowBalance] = useState(false);
  const [showTransactions, setShowTransactions] = useState(false);
  const [balance, setBalance] = useState<BalanceData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadingAction, setLoadingAction] = useState<'balance' | 'txns' | null>(null);

  const fetchBalance = async () => {
    if (showBalance) {
      setShowBalance(false);
      return;
    }
    setLoadingAction('balance');
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/banking/balance/${account.account_id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Failed to fetch balance');
      const data = await response.json();
      setBalance(data);
      setShowBalance(true);
    } catch {
      toast.error('Failed to fetch account balance');
    } finally {
      setLoadingAction(null);
    }
  };

  const fetchTransactions = async () => {
    if (showTransactions) {
      setShowTransactions(false);
      return;
    }
    setLoadingAction('txns');
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/banking/transactions/${account.account_id}?limit=5`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Failed to fetch transactions');
      const data = await response.json();
      setTransactions(data.transactions || []);
      setShowTransactions(true);
    } catch {
      toast.error('Failed to fetch recent transactions');
    } finally {
      setLoadingAction(null);
    }
  };

  const accentBg = BANK_ACCENT[account.bank_name] || 'bg-primary';

  return (
    <Card className="overflow-hidden">
      <div className={`h-1.5 w-full ${accentBg}`} />
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white ${accentBg}`}>
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{account.bank_name}</h3>
              <p className="text-xs text-muted-foreground font-mono">
                {account.masked_account_number || '••••1234'}
              </p>
            </div>
          </div>
          <Badge variant="secondary" className="text-[11px]">
            {account.account_type}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchBalance}
            disabled={loadingAction !== null}
            className="flex-1"
          >
            {loadingAction === 'balance' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {showBalance ? 'Hide Balance' : 'Check Balance'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={fetchTransactions}
            disabled={loadingAction !== null}
            className="flex-1"
          >
            {loadingAction === 'txns' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : showTransactions ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            {showTransactions ? 'Hide Txns' : 'Last 5 Txns'}
          </Button>
        </div>

        {showBalance && balance && (
          <div className="rounded-lg border bg-muted/40 p-3">
            <div className="text-xs text-muted-foreground">Available Balance</div>
            <div className="mt-0.5 text-xl font-bold tabular-nums">
              {formatINR(balance.balance.amount)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Updated {formatShortDate(balance.lastUpdated)}
            </div>
          </div>
        )}

        {showTransactions && transactions.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <div className="text-xs font-medium text-muted-foreground">Last 5 Transactions</div>
            {transactions.map((txn, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-medium">{txn.description}</div>
                  <div className="text-muted-foreground">{formatShortDate(txn.date)}</div>
                </div>
                <span
                  className={`shrink-0 font-semibold tabular-nums ${
                    txn.type === 'CREDIT'
                      ? 'text-brand-3 dark:text-brand-6'
                      : 'text-foreground'
                  }`}
                >
                  {formatINR(txn.amount, { showSign: txn.type === 'CREDIT' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default BankCard;
