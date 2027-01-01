import { useState } from 'react';
import { useApiQuery } from '@/lib/use-api-query';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Trash2,
  Unplug,
} from '@/components/icons/lucide-compat';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';

interface GmailStatus {
  connected: boolean;
  email: string | null;
}

function readGmailStatus(value: GmailStatus) {
  if (typeof value.connected !== 'boolean') throw new Error('Unknown Gmail connection');
  return value;
}

function toISODate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function Settings() {
  const { data: gmailStatus, failed, loading, reload: checkGmailStatus } =
    useApiQuery('/api/gmail/status', readGmailStatus);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Backfill form state (replaces hardcoded May buttons)
  const [backfillMode, setBackfillMode] = useState<'au' | 'hdfc' | 'all' | 'salary'>('au');
  const [sinceDate, setSinceDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toISODate(d);
  });
  const [untilDate, setUntilDate] = useState<string>(() => toISODate(new Date()));

  const connectGmail = async () => {
    try {
      setActiveAction('connect');
      setStatusMessage(null);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/auth/url', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to start authorization');
      }
      const data = await response.json();
      const width = 600;
      const height = 700;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;
      const popup = window.open(
        data.authUrl,
        'Gmail Authorization',
        `width=${width},height=${height},left=${left},top=${top}`
      );
      if (!popup || popup.closed || typeof popup.closed === 'undefined') {
        throw new Error('Popup was blocked. Please allow popups for this site.');
      }

      const timer = setInterval(() => {
        if (popup.closed) {
          clearInterval(timer);
          setActiveAction(null);
          toast.info('Checking Gmail connection...');
          setTimeout(checkGmailStatus, 1500);
        }
      }, 500);
    } catch (error: any) {
      toast.error(error.message);
      setActiveAction(null);
    }
  };

  const disconnectGmail = async () => {
    try {
      setActiveAction('disconnect');
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Failed to disconnect');
      checkGmailStatus();
      toast.success('Gmail disconnected');
    } catch {
      toast.error('Failed to disconnect Gmail');
    } finally {
      setActiveAction(null);
    }
  };

  const syncGmail = async () => {
    try {
      setActiveAction('sync-new');
      setStatusMessage(null);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.details || result.error || 'Failed to sync');
      const text =
        result.emailsFound > 0
          ? `Found ${result.emailsFound} emails, added ${result.transactionsAdded} new transactions.`
          : 'Already up to date — no new emails found.';
      setStatusMessage({ type: 'success', text });
      toast.success(text);
    } catch (error: any) {
      const text = /expired|revoked|invalid_grant|session expired/i.test(error.message)
        ? 'Gmail access expired. Disconnect Gmail, connect again, then sync again.'
        : error.message;
      setStatusMessage({ type: 'error', text });
      toast.error(text);
      if (/expired|revoked|invalid_grant|session expired/i.test(error.message)) {
        setTimeout(checkGmailStatus, 400);
      }
    } finally {
      setActiveAction(null);
    }
  };

  const syncAllMonth = async () => {
    try {
      setActiveAction('sync-month');
      setStatusMessage(null);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/sync-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.details || result.error || 'Failed to sync month');
      const text =
        result.emailsFound > 0
          ? `Found ${result.emailsFound} emails this month, added ${result.transactionsAdded} new transactions.`
          : 'No emails found for the current month.';
      setStatusMessage({ type: 'success', text });
      toast.success(text);
    } catch (error: any) {
      setStatusMessage({ type: 'error', text: error.message });
      toast.error(error.message);
    } finally {
      setActiveAction(null);
    }
  };

  const applyPreset = (days: number | 'month') => {
    const end = new Date();
    const start = new Date();
    if (days === 'month') {
      start.setDate(1);
    } else {
      start.setDate(end.getDate() - days);
    }
    setSinceDate(toISODate(start));
    setUntilDate(toISODate(end));
  };

  const runBackfill = async () => {
    if (untilDate && sinceDate > untilDate) {
      toast.error('"From" date must be before or equal to "To" date');
      return;
    }

    try {
      setActiveAction('backfill');
      setStatusMessage(null);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/sync-backfill', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          since: sinceDate,
          until: untilDate || undefined,
          mode: backfillMode,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.details || result.error || 'Backfill failed');

      const text =
        result.emailsFound > 0
          ? `Backfill scanned ${result.emailsFound} emails and added ${result.transactionsAdded} new transaction${result.transactionsAdded === 1 ? '' : 's'}.`
          : 'No matching emails found in Gmail for that date range.';
      setStatusMessage({ type: 'success', text });
      toast.success(text);
    } catch (error: any) {
      const text = /expired|revoked|invalid_grant|session expired/i.test(error.message)
        ? 'Gmail access expired. Disconnect Gmail, connect again, then rerun backfill.'
        : error.message;
      setStatusMessage({ type: 'error', text });
      toast.error(text);
      if (/expired|revoked|invalid_grant|session expired/i.test(error.message)) {
        setTimeout(checkGmailStatus, 400);
      }
    } finally {
      setActiveAction(null);
    }
  };

  const resetSync = async () => {
    try {
      setActiveAction('reset');
      const token = localStorage.getItem('token');
      const response = await fetch('/api/gmail/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to reset');
      toast.success(result.message);
      setStatusMessage({ type: 'success', text: result.message });
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setActiveAction(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Card>
          <CardContent className="p-6 space-y-4">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your Gmail integration, historical backfill, and workspace data
        </p>
      </div>

      {failed && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not verify the Gmail connection.</AlertDescription>
          <Button variant="outline" size="sm" onClick={checkGmailStatus}>Retry</Button>
        </Alert>
      )}

      {statusMessage && (
        <Alert variant={statusMessage.type === 'success' ? 'success' : 'destructive'}>
          <AlertDescription>{statusMessage.text}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="gmail" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 sm:w-auto sm:inline-grid text-foreground/75 dark:text-muted-foreground">
          <TabsTrigger value="gmail" className="px-1.5 text-xs sm:px-3 sm:text-sm">Gmail</TabsTrigger>
          <TabsTrigger value="backfill" className="px-1.5 text-xs sm:px-3 sm:text-sm">Sync &amp; Backfill</TabsTrigger>
          <TabsTrigger value="danger" className="px-1.5 text-xs sm:px-3 sm:text-sm">Danger Zone</TabsTrigger>
        </TabsList>

        {/* Tab 1: Gmail Integration */}
        <TabsContent value="gmail" className="space-y-4">
          {gmailStatus && (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                <div className="min-w-0">
                  <CardTitle className="text-base">Gmail Connection</CardTitle>
                  <CardDescription>
                    Read-only access to bank transaction alert senders
                  </CardDescription>
                </div>
                <Badge variant={gmailStatus.connected ? 'success' : 'secondary'} className={gmailStatus.connected ? 'shrink-0 whitespace-nowrap text-[#08723d] dark:text-income' : 'shrink-0 whitespace-nowrap'}>
                  {gmailStatus.connected ? 'Connected' : 'Not Connected'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-5">
                {gmailStatus.connected ? (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-income/12 text-income">
                          <CheckCircle2 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm [overflow-wrap:anywhere]">{gmailStatus.email}</div>
                          <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                            <span>HDFC Bank</span>
                            <span>·</span>
                            <span>AU Bank Credit Cards</span>
                          </div>
                        </div>
                      </div>

                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm" disabled={activeAction !== null}>
                            <Unplug className="h-4 w-4" />
                            Disconnect
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Disconnect Gmail?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Your already synced transactions will remain in your ledger, but
                              automatic email syncing will stop until you reconnect.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={disconnectGmail}>
                              Disconnect
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed p-6 text-center space-y-3">
                    <Mail className="h-8 w-8 mx-auto text-muted-foreground" />
                    <div>
                      <div className="font-semibold text-sm">Connect your Gmail account</div>
                      <p className="mt-1 text-xs text-muted-foreground max-w-md mx-auto">
                        Automatically sync HDFC Bank and AU Bank transaction alerts into your ledger.
                      </p>
                    </div>
                    <Button onClick={connectGmail} disabled={activeAction !== null}>
                      {activeAction === 'connect' && <Loader2 className="h-4 w-4 animate-spin" />}
                      Connect Gmail Account
                    </Button>
                  </div>
                )}

                <Accordion type="single" collapsible>
                  <AccordionItem value="setup" className="border-none">
                    <AccordionTrigger className="text-xs text-muted-foreground">
                      Having trouble? View Gmail API setup checklist
                    </AccordionTrigger>
                    <AccordionContent className="text-xs text-muted-foreground space-y-2 pt-1">
                      <ol className="list-decimal pl-4 space-y-1.5">
                        <li>Open Google Cloud Console and select your project.</li>
                        <li>Go to APIs &amp; Services → Library and enable the Gmail API.</li>
                        <li>Verify your OAuth redirect URI matches <code className="font-mono">GMAIL_REDIRECT_URI</code>.</li>
                        <li>See <code className="font-mono">docs/GMAIL_SETUP.md</code> for full instructions.</li>
                      </ol>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 2: Sync & Backfill */}
        <TabsContent value="backfill" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quick Sync</CardTitle>
              <CardDescription>
                Fetch recent bank alerts since your last sync or the start of this month
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button
                onClick={syncGmail}
                disabled={!gmailStatus?.connected || activeAction !== null}
              >
                {activeAction === 'sync-new' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Sync New Emails
              </Button>
              <Button
                variant="outline"
                onClick={syncAllMonth}
                disabled={!gmailStatus?.connected || activeAction !== null}
              >
                {activeAction === 'sync-month' && <Loader2 className="h-4 w-4 animate-spin" />}
                Re-sync Current Month
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarRange className="h-4 w-4" />
                Historical Backfill
              </CardTitle>
              <CardDescription>
                Import older transactions for any date range without deleting existing data
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => applyPreset(7)}>
                  Last 7 Days
                </Button>
                <Button variant="secondary" size="sm" onClick={() => applyPreset(30)}>
                  Last 30 Days
                </Button>
                <Button variant="secondary" size="sm" onClick={() => applyPreset(90)}>
                  Last 90 Days
                </Button>
                <Button variant="secondary" size="sm" onClick={() => applyPreset('month')}>
                  This Month
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const year = new Date().getFullYear();
                    setSinceDate(`${year}-08-15`);
                    setUntilDate(toISODate(new Date()));
                  }}
                >
                  From 15 Aug
                </Button>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="backfill-scope">Scope</Label>
                  <Select
                    value={backfillMode}
                    onValueChange={(v) => setBackfillMode(v as 'au' | 'hdfc' | 'all' | 'salary')}
                  >
                    <SelectTrigger id="backfill-scope">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="au">AU Bank only</SelectItem>
                      <SelectItem value="hdfc">HDFC Bank only</SelectItem>
                      <SelectItem value="all">All Banks (HDFC + AU)</SelectItem>
                      <SelectItem value="salary">Salary / Deposit Credits (HDFC)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="backfill-since">From</Label>
                  <Input
                    id="backfill-since"
                    type="date"
                    value={sinceDate}
                    onChange={(e) => setSinceDate(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="backfill-until">To (optional)</Label>
                  <Input
                    id="backfill-until"
                    type="date"
                    value={untilDate}
                    onChange={(e) => setUntilDate(e.target.value)}
                  />
                </div>
              </div>

              <Button
                onClick={runBackfill}
                disabled={!gmailStatus?.connected || activeAction !== null}
              >
                {activeAction === 'backfill' && <Loader2 className="h-4 w-4 animate-spin" />}
                Run Backfill
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Danger Zone */}
        <TabsContent value="danger">
          <Card className="border-rose-500/30">
            <CardHeader>
              <CardTitle className="text-base text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                Danger Zone
              </CardTitle>
              <CardDescription>
                Destructive actions for local development and testing
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-sm">
                <div className="font-medium">Reset Synced Transactions</div>
                <p className="text-xs text-muted-foreground">
                  Deletes all synced transactions and resets the Gmail sync cursor (disabled in production).
                </p>
              </div>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" className="dark:bg-rose-700 dark:hover:bg-rose-800" size="sm" disabled={activeAction !== null}>
                    <Trash2 className="h-4 w-4" />
                    Reset Data
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete all synced transactions?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently removes all transactions for your account and clears the
                      Gmail sync cursor. This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={resetSync}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90 dark:bg-rose-700 dark:hover:bg-rose-800"
                    >
                      Yes, Delete Everything
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default Settings;
