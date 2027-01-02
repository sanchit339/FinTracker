import { Alert, AlertDescription } from '@/components/ui/alert';
import { useEffect, useState, useMemo } from 'react';
import { useApiQuery } from '@/lib/use-api-query';
import {
  ColumnDef,
  SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  X,
} from '@/components/icons/lucide-compat';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Skeleton } from '@/components/ui/skeleton';
import { Amount } from '@/components/ui/amount';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { formatINR, formatISTDateTime } from '@/lib/format';

interface Category {
  id: number;
  name: string;
  icon: string | null;
}

interface Transaction {
  id: number;
  type: 'DEBIT' | 'CREDIT';
  description: string;
  bank_name: string;
  account_number_masked?: string | null;
  amount: number;
  category_id?: number | null;
  category_name?: string | null;
  transaction_date: string;
  ledger_timestamp?: string;
  balance_after?: number | null;
}

interface TransactionFilters {
  type: 'ALL' | 'DEBIT' | 'CREDIT';
  limit: number;
  offset: number;
}

interface Pagination {
  total: number;
  hasMore: boolean;
}

interface LedgerPage {
  transactions: Transaction[];
  pagination: Pagination;
  aggregates: { totalIncome: number; totalExpenses: number };
}

function readPage(page: LedgerPage) {
  if (!Array.isArray(page.transactions) || !Number.isFinite(page.pagination?.total) ||
      typeof page.pagination.hasMore !== 'boolean' || !Number.isFinite(page.aggregates?.totalIncome) ||
      !Number.isFinite(page.aggregates?.totalExpenses)) {
    throw new Error('Incomplete transaction page');
  }
  return {
    ...page,
    transactions: page.transactions.map((tx) => ({
      ...tx,
      transaction_date: tx.ledger_timestamp ?? tx.transaction_date,
    })),
  };
}

function readBanks(value: { banks: string[] }) {
  if (!Array.isArray(value.banks)) throw new Error('Missing banks');
  return value;
}

function readCategories(value: { categories: Category[] }) {
  if (!Array.isArray(value.categories)) throw new Error('Missing categories');
  return value;
}

const emptyCriteria = { selectedBank: 'ALL', selectedCategory: 'ALL', rolling: false, startDate: '', endDate: '' };

function currentMonth() {
  const key = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  const [year, month] = key.split('-').map(Number);
  return {
    rolling: true,
    startDate: key + '-01',
    endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

type Dates = Pick<typeof emptyCriteria, 'startDate' | 'endDate'>;

function dateError({ startDate, endDate }: Dates) {
  if (startDate.length > 10 || endDate.length > 10) return 'Enter a four-digit year.';
  return endDate && startDate > endDate ? 'Start must be on or before end.' : '';
}

const dayLabel = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
});

const emptyRows: Transaction[] = [];
const emptyCategories: Category[] = [];

function pageUrl(filters: TransactionFilters, searchTerm: string, criteria: typeof emptyCriteria) {
  const { selectedBank, selectedCategory, startDate, endDate } = criteria;
  const params = new URLSearchParams({
    limit: String(filters.limit),
    offset: String(filters.offset),
  });

  if (filters.type !== 'ALL') params.append('type', filters.type);
  if (searchTerm) params.append('search', searchTerm);
  if (selectedCategory !== 'ALL') params.append('categoryId', selectedCategory);
  if (selectedBank !== 'ALL') params.append('bank', selectedBank);

  // Match Analytics' calendar dates. The ledger uses <= on a PostgreSQL
  // timestamp, so include the final microsecond without a browser zone shift.
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate + 'T23:59:59.999999');

  return `/api/banking/transactions/recent?${params}`;
}

function Transactions() {
  const [filters, setFilters] = useState<TransactionFilters>({ type: 'ALL', limit: 20, offset: 0 });
  const [searchTerm, setSearchTerm] = useState('');
  const [month, setMonth] = useState(currentMonth);
  const [criteria, setCriteria] = useState(() => ({ ...emptyCriteria, ...month }));
  const [invalidDates, setInvalidDates] = useState<Dates | null>(null);
  const [draft, setDraft] = useState(emptyCriteria);
  const { selectedBank, selectedCategory, startDate, endDate } = criteria;
  const thisMonth = criteria.rolling;
  const allTime = !startDate && !endDate;
  const period = thisMonth
    ? new Date(startDate).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
    : allTime ? 'All Time'
    : startDate && endDate ? `${dayLabel.format(new Date(startDate))} – ${dayLabel.format(new Date(endDate))}`
    : startDate ? `From ${dayLabel.format(new Date(startDate))}` : `Through ${dayLabel.format(new Date(endDate))}`;

  useEffect(() => {
    function refreshMonth() {
      const next = currentMonth();
      if (next.startDate === month.startDate) return;
      setMonth(next);
      setDraft((prev) => prev.rolling ? { ...prev, ...next } : prev);
      if (thisMonth) {
        setCriteria((prev) => ({ ...prev, ...next }));
        setFilters((prev) => ({ ...prev, offset: 0 }));
      }
    }
    const timer = window.setInterval(refreshMonth, 60000);
    window.addEventListener('focus', refreshMonth);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshMonth);
    };
  }, [month, thisMonth]);

  const [sorting, setSorting] = useState<SortingState>([]);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    // After a select unmounts, Radix can briefly have no active Escape listener.
    // An open picker owns Escape first. Only dismiss the drawer for an unhandled key.
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing &&
          !document.querySelector('[role="listbox"][data-state="open"]')) {
        setMobileFiltersOpen(false);
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [mobileFiltersOpen]);

  const ledger = useApiQuery(pageUrl(filters, searchTerm, criteria), readPage);
  const bankOptions = useApiQuery('/api/banking/banks', readBanks);
  const categoryOptions = useApiQuery('/api/banking/categories', readCategories);
  const categories = categoryOptions.data?.categories ?? emptyCategories;
  const banks = bankOptions.data?.banks ?? [];
  const transactions = ledger.data?.transactions ?? emptyRows;
  const { loading } = ledger;
  const pagination = ledger.data?.pagination;
  const totals = ledger.data?.aggregates;

  const applyCriteria = (change: Partial<typeof criteria>) => {
    setCriteria((prev) => ({ ...prev, ...change }));
    setFilters((prev) => ({ ...prev, offset: 0 }));
  };

  const handleCategoryUpdate = async (txId: number, newCategoryId: string) => {
    if (!newCategoryId) return;
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/banking/transactions/${txId}/category`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ categoryId: newCategoryId }),
      });

      if (!response.ok) {
        throw new Error('Failed to update category');
      }

      const parsedId = parseInt(newCategoryId, 10);
      const category = categories.find((c) => c.id === parsedId);
      // Re-query because moving a row out of a filtered category changes totals and pagination.
      ledger.reload();
      setSelectedTx((prev) =>
        prev && prev.id === txId
          ? { ...prev, category_id: parsedId, category_name: category ? category.name : null }
          : prev
      );
      toast.success(`Category updated to ${category?.name || 'selected'}`);
    } catch {
      toast.error('Could not update category');
    }
  };

  function applyDates({ startDate, endDate, rolling = false }: Dates & { rolling?: boolean }) {
    if (dateError({ startDate, endDate })) {
      setInvalidDates({ startDate, endDate });
      return;
    }
    setInvalidDates(null);
    applyCriteria({ startDate, endDate, rolling });
  }

  const clearFilters = () => {
    setInvalidDates(null);
    setSearchTerm('');
    setCriteria({ ...emptyCriteria, ...month });
    setFilters((prev) => ({ ...prev, type: 'ALL', offset: 0 }));
  };

  const hasActiveFilters =
    filters.type !== 'ALL' ||
    Boolean(searchTerm) ||
    !thisMonth ||
    Boolean(invalidDates) ||
    selectedCategory !== 'ALL' ||
    selectedBank !== 'ALL';

  const columns = useMemo<ColumnDef<Transaction>[]>(
    () => [
      {
        accessorKey: 'transaction_date',
        header: ({ column }) => (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-3 h-8 text-xs font-medium"
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          >
            Date
            <ArrowUpDown className="h-3.5 w-3.5 ml-1" />
          </Button>
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
            {formatISTDateTime(row.original.transaction_date)}
          </span>
        ),
      },
      {
        accessorKey: 'description',
        header: 'Description',
        cell: ({ row }) => (
          <div className="flex max-w-[360px] items-center gap-3">
            <MerchantAvatar name={row.original.description} size="sm" />
            <div className="min-w-0">
              <button
                type="button"
                className="block max-w-full cursor-pointer truncate text-left text-sm font-semibold hover:underline"
                aria-label={`View details for ${row.original.description}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedTx(row.original);
                }}
              >
                {row.original.description}
              </button>
              <div className="truncate text-xs text-muted-foreground">
                {row.original.bank_name}
                {row.original.account_number_masked ? ` · ${row.original.account_number_masked}` : ''}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'category_name',
        header: 'Category',
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            <Select
              value={row.original.category_id ? String(row.original.category_id) : ''}
              onValueChange={(val) => handleCategoryUpdate(row.original.id, val)}
            >
              <SelectTrigger aria-label={`Category for ${row.original.description}`} className="h-8 w-[165px] text-xs">
                <SelectValue placeholder={row.original.category_name || 'Uncategorized'} />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)} className="max-w-[75vw] [overflow-wrap:anywhere]">
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ),
      },
      {
        accessorKey: 'amount',
        header: ({ column }) => (
          <div className="text-right">
            <Button
              variant="ghost"
              size="sm"
              className="-mr-3 h-8 text-xs font-medium"
              onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            >
              Amount
              <ArrowUpDown className="h-3.5 w-3.5 ml-1" />
            </Button>
          </div>
        ),
        cell: ({ row }) => {
          const isCredit = row.original.type === 'CREDIT';
          return (
            <div className="text-right">
              <Amount
                value={row.original.amount}
                showSign={isCredit}
                className={`text-[15px] ${isCredit ? 'text-[#08723d] dark:text-income' : 'text-foreground'}`}
              />
            </div>
          );
        },
      },
    ],
    [categories]
  );

  const table = useReactTable({
    data: transactions,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  // Group transactions by date for clean mobile scanning
  const groupedMobile = useMemo(() => {
    const groups: { dateLabel: string; items: Transaction[] }[] = [];
    const map = new Map<string, Transaction[]>();

    for (const tx of transactions) {
      const date = new Date(tx.transaction_date);
      const label = Number.isNaN(date.getTime()) ? '—' : dayLabel.format(date);
      if (!map.has(label)) {
        const list: Transaction[] = [];
        map.set(label, list);
        groups.push({ dateLabel: label, items: list });
      }
      map.get(label)!.push(tx);
    }
    return groups;
  }, [transactions]);

  const currentPage = Math.floor(filters.offset / filters.limit) + 1;
  const totalPages = Math.max(1, Math.ceil((pagination?.total ?? 0) / filters.limit));
  const netFiltered = totals ? totals.totalIncome - totals.totalExpenses : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Transactions</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <span aria-live="polite">Period · {period}</span>
          </p>
        </div>
        <AddCategory onCreated={categoryOptions.reload} />
      </div>

      <div role="group" aria-label="Transaction period" className="flex gap-2">
        <Button size="sm" variant={thisMonth ? 'default' : 'outline'} aria-pressed={thisMonth}
          onClick={() => applyDates(month)}>This month</Button>
        <Button size="sm" variant={allTime ? 'default' : 'outline'} aria-pressed={allTime}
          onClick={() => applyDates(emptyCriteria)}>All Time</Button>
      </div>

      {ledger.failed ? (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load transactions or totals for these filters.</AlertDescription>
          <Button variant="outline" size="sm" onClick={ledger.reload}>Retry</Button>
        </Alert>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <SummaryTile label="Money in" value={totals?.totalIncome} tone="in" />
          <SummaryTile label="Spent" value={totals?.totalExpenses} tone="out" />
          <SummaryTile label="Net" value={netFiltered} tone={netFiltered >= 0 ? 'in' : 'out'} signed />
        </div>
      )}

      {bankOptions.failed && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load banks.</AlertDescription>
          <Button variant="outline" size="sm" onClick={bankOptions.reload}>Retry</Button>
        </Alert>
      )}
      {categoryOptions.failed && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-rose-800 opacity-100 dark:text-rose-300">Could not load categories.</AlertDescription>
          <Button variant="outline" size="sm" onClick={categoryOptions.reload}>Retry</Button>
        </Alert>
      )}

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="p-4 sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setFilters((prev) => ({ ...prev, offset: 0 }));
                }}
                aria-label="Search merchant, VPA, or description"
                placeholder="Search merchant, VPA, or description..."
                className="pl-9"
              />
            </div>

            <Tabs
              value={filters.type}
              onValueChange={(v) =>
                setFilters((prev) => ({
                  ...prev,
                  type: v as 'ALL' | 'DEBIT' | 'CREDIT',
                  offset: 0,
                }))
              }
            >
              <TabsList aria-label="Transaction type" className="grid w-full grid-cols-3 lg:w-auto text-foreground/75 dark:text-muted-foreground">
                <TabsTrigger value="ALL" id="ledger-ALL" aria-controls="ledger-panel">All</TabsTrigger>
                <TabsTrigger value="DEBIT" id="ledger-DEBIT" aria-controls="ledger-panel">Debit</TabsTrigger>
                <TabsTrigger value="CREDIT" id="ledger-CREDIT" aria-controls="ledger-panel">Credit</TabsTrigger>
              </TabsList>
            </Tabs>

            {/* Mobile Filter Drawer Trigger */}
            <div className="flex items-center gap-2 lg:hidden">
              <Drawer
                open={mobileFiltersOpen}
                onOpenChange={(open) => {
                  if (open) {
                    setInvalidDates(null);
                    setDraft(criteria);
                  }
                  setMobileFiltersOpen(open);
                }}
              >
                <DrawerTrigger asChild>
                  <Button variant="outline" className="flex-1">
                    <Filter className="h-4 w-4" />
                    More Filters
                  </Button>
                </DrawerTrigger>
                <DrawerContent>
                  <DrawerHeader>
                    <DrawerTitle>Filter Transactions</DrawerTitle>
                  </DrawerHeader>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="filter-selectedBank">Bank</Label>
                      <Select value={draft.selectedBank} onValueChange={(value) => setDraft({ ...draft, selectedBank: value })}>
                        <SelectTrigger id="filter-selectedBank">
                          <SelectValue placeholder="All Banks" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Banks</SelectItem>
                          {banks.map((bank) => (
                            <SelectItem key={bank} value={bank}>
                              {bank}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="filter-selectedCategory">Category</Label>
                      <Select value={draft.selectedCategory} onValueChange={(value) => setDraft({ ...draft, selectedCategory: value })}>
                        <SelectTrigger id="filter-selectedCategory">
                          <SelectValue placeholder="All Categories" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Categories</SelectItem>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={String(cat.id)} className="max-w-[75vw] [overflow-wrap:anywhere]">
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-3 [&_input]:min-w-0 [&_input]:px-1">
                      <div className="space-y-2">
                        <Label htmlFor="filter-startDate">From</Label>
                        <Input
                          type="date"
                          id="filter-startDate"
                          value={draft.startDate}
                          onChange={(e) => setDraft({ ...draft, rolling: false, startDate: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="filter-endDate">To</Label>
                        <Input
                          type="date"
                          id="filter-endDate"
                          value={draft.endDate}
                          onChange={(e) => setDraft({ ...draft, rolling: false, endDate: e.target.value })}
                        />
                      </div>
                    </div>
                    {dateError(draft) && <p role="alert" className="text-sm">{dateError(draft)}</p>}
                    <div className="flex gap-2 pt-2">
                      <Button variant="outline" className="flex-1" onClick={() => setDraft({ ...emptyCriteria, ...month })}>
                        Reset
                      </Button>
                      <Button
                        className="flex-1"
                        disabled={Boolean(dateError(draft))}
                        onClick={() => {
                          applyCriteria(draft);
                          setMobileFiltersOpen(false);
                        }}
                      >
                        Apply
                      </Button>
                    </div>
                  </div>
                </DrawerContent>
              </Drawer>

              {hasActiveFilters && (
                <Button variant="ghost" size="icon" onClick={clearFilters} aria-label="Clear filters">
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Desktop Inline Filters */}
            <div className="hidden lg:flex flex-wrap items-center gap-2">
              <Select value={selectedBank} onValueChange={(value) => applyCriteria({ selectedBank: value })}>
                <SelectTrigger aria-label="Bank" className="w-[155px]">
                  <SelectValue placeholder="All Banks" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Banks</SelectItem>
                  {banks.map((bank) => (
                    <SelectItem key={bank} value={bank}>
                      {bank}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedCategory} onValueChange={(value) => applyCriteria({ selectedCategory: value })}>
                <SelectTrigger aria-label="Category" className="w-[180px]">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={String(cat.id)} className="max-w-[75vw] [overflow-wrap:anywhere]">
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                type="date"
                value={invalidDates?.startDate ?? startDate}
                onChange={(e) => applyDates({ startDate: e.target.value, endDate: invalidDates?.endDate ?? endDate })}
                className="w-[145px]"
                aria-invalid={Boolean(invalidDates)}
                aria-label="Start date"
              />
              <Input
                type="date"
                value={invalidDates?.endDate ?? endDate}
                onChange={(e) => applyDates({ endDate: e.target.value, startDate: invalidDates?.startDate ?? startDate })}
                className="w-[145px]"
                aria-invalid={Boolean(invalidDates)}
                aria-label="End date"
              />

              {invalidDates && (
                <p role="alert" className="text-sm">{dateError(invalidDates)} Dates haven’t been applied.</p>
              )}
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  <X className="h-3.5 w-3.5" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div
        role="tabpanel"
        id="ledger-panel"
        aria-labelledby={`ledger-${filters.type}`}
        className="space-y-5"
        hidden={ledger.failed}
      >
        {/* Desktop DataTable */}
        <Card className="hidden md:block">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={4}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                    No transactions match your current filters.
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={() => setSelectedTx(row.original)}
                    className="cursor-pointer"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>

        {/* Mobile Date-Grouped Cards */}
        <div className="space-y-4 md:hidden">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <Skeleton className="h-12 w-full" />
                </CardContent>
              </Card>
            ))
          ) : groupedMobile.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                No transactions match your current filters.
              </CardContent>
            </Card>
          ) : (
            groupedMobile.map((group) => (
              <div key={group.dateLabel} className="space-y-2">
                <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.dateLabel}
                </div>
                <Card className="overflow-hidden p-1.5">
                  {group.items.map((tx) => {
                    const isCredit = tx.type === 'CREDIT';
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => setSelectedTx(tx)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-secondary/60"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <MerchantAvatar name={tx.description} />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold">{tx.description}</div>
                            <div className="mt-0.5 truncate text-xs text-muted-foreground">
                              {tx.category_name || 'Uncategorized'} · {tx.bank_name}
                            </div>
                          </div>
                        </div>
                        <Amount
                          value={tx.amount}
                          showSign={isCredit}
                          className={`shrink-0 text-[15px] ${isCredit ? 'text-[#08723d] dark:text-income' : 'text-foreground'}`}
                        />
                      </button>
                    );
                  })}
                </Card>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {pagination && (
          <div className="flex items-center justify-between border-t pt-4 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Page {currentPage} of {totalPages} · {pagination.total} total
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={filters.offset === 0 || loading}
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    offset: Math.max(0, prev.offset - prev.limit),
                  }))
                }
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!pagination.hasMore || loading}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, offset: prev.offset + prev.limit }))
                }
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Transaction Detail Sheet */}
      <Sheet open={Boolean(selectedTx)} onOpenChange={(open) => !open && setSelectedTx(null)}>
        <SheetContent className="overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
          {selectedTx && (
            <>
              <SheetHeader>
                <SheetTitle>Transaction Details</SheetTitle>
                <SheetDescription>{formatISTDateTime(selectedTx.transaction_date)}</SheetDescription>
              </SheetHeader>

              <div className="mt-6 space-y-5">
                <div className="flex flex-col items-center rounded-3xl bg-secondary/70 px-4 py-6 text-center">
                  <MerchantAvatar name={selectedTx.description} size="lg" />
                  <div className="mt-3 line-clamp-2 text-sm font-semibold">{selectedTx.description}</div>
                  <div
                    className={`mt-2 text-4xl ${
                      selectedTx.type === 'CREDIT' ? 'text-[#08723d] dark:text-income' : 'text-foreground'
                    }`}
                  >
                    <Amount value={selectedTx.amount} showSign={selectedTx.type === 'CREDIT'} />
                  </div>
                  <div className="mt-2 text-xs text-foreground/75 dark:text-muted-foreground">
                    {selectedTx.type === 'CREDIT' ? 'Received' : 'Paid'} · {selectedTx.bank_name}
                  </div>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 border-b pb-2 [&>span:first-child]:shrink-0">
                    <span className="text-muted-foreground">Description</span>
                    <span className="min-w-0 font-medium text-right">{selectedTx.description}</span>
                  </div>
                  <div className="flex justify-between gap-4 border-b pb-2 [&>span:first-child]:shrink-0">
                    <span className="text-muted-foreground">Bank</span>
                    <span className="font-medium">{selectedTx.bank_name}</span>
                  </div>
                  {selectedTx.account_number_masked && (
                    <div className="flex justify-between gap-4 border-b pb-2 [&>span:first-child]:shrink-0">
                      <span className="text-muted-foreground">Account / Card</span>
                      <span className="font-mono">{selectedTx.account_number_masked}</span>
                    </div>
                  )}
                  {selectedTx.balance_after != null && (
                    <div className="flex justify-between gap-4 border-b pb-2 [&>span:first-child]:shrink-0">
                      <span className="text-muted-foreground">Balance After</span>
                      <span className="font-medium tabular-nums">
                        {formatINR(selectedTx.balance_after)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="detail-category">Category</Label>
                  <Select
                    value={selectedTx.category_id ? String(selectedTx.category_id) : ''}
                    onValueChange={(val) => handleCategoryUpdate(selectedTx.id, val)}
                  >
                    <SelectTrigger id="detail-category">
                      <SelectValue placeholder={selectedTx.category_name || 'Uncategorized'} />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={String(cat.id)} className="max-w-[75vw] [overflow-wrap:anywhere]">
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function AddCategory({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/banking/categories', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!response.ok) {
        setError(response.status === 409
          ? 'This category already exists or is reserved.'
          : response.status === 400
            ? 'Enter a valid name of up to 100 characters.'
            : 'Could not add category. Please try again.');
        return;
      }
      onCreated();
      setOpen(false);
      setName('');
      toast.success('Category added');
    } catch {
      setError('Could not confirm creation. Check your categories before retrying.');
      onCreated();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (saving) return;
      setOpen(next);
      setName('');
      setError('');
    }}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">Add category</Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Add category</SheetTitle>
          <SheetDescription>Use this private category to organize your transactions.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="category-name">Category name</Label>
            <Input id="category-name" required maxLength={100} value={name} disabled={saving}
              aria-invalid={Boolean(error)} aria-describedby={error ? 'category-error' : undefined}
              onChange={(event) => { setName(event.target.value); setError(''); }} />
            {error && <p id="category-error" role="alert" className="text-sm text-rose-800 dark:text-rose-300">{error}</p>}
          </div>
          <Button type="submit" disabled={!name.trim() || saving}>
            {saving ? 'Adding…' : 'Save category'}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function SummaryTile({
  label,
  value,
  tone,
  signed,
}: {
  label: string;
  value: number | null | undefined;
  tone: 'in' | 'out';
  signed?: boolean;
}) {
  return (
    <div className="widget min-w-0 p-3 sm:p-4">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <span className={`h-1.5 w-1.5 rounded-full ${tone === 'in' ? 'bg-income' : 'bg-chart-2'}`} />
        {label}
      </div>
      <div className="mt-1 truncate font-display text-base font-bold tabular-nums sm:text-xl">
        {value == null ? <Skeleton className="h-6 w-full" /> : formatINR(value, { compact: true, showSign: signed })}
      </div>
    </div>
  );
}

export default Transactions;
