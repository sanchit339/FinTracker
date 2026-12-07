import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ColumnDef,
  SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
} from '@/components/ui/sheet';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINR, formatISTDateTime, formatShortDate } from '@/lib/format';

interface Category {
  id: number;
  name: string;
  icon: string;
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

interface Stats {
  income: number;
  expense: number;
}

function Transactions() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filters, setFilters] = useState<TransactionFilters>({
    type: 'ALL',
    limit: 20,
    offset: 0,
  });
  const [pagination, setPagination] = useState<Pagination>({
    total: 0,
    hasMore: false,
  });
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedBank, setSelectedBank] = useState<string>('ALL');
  const [filteredStats, setFilteredStats] = useState<Stats>({ income: 0, expense: 0 });
  const [categories, setCategories] = useState<Category[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    fetchCategories();
    fetchBanks();
  }, []);

  const fetchBanks = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/banking/banks', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setBanks(data.banks || []);
      }
    } catch (error) {
      console.error('Error fetching banks:', error);
    }
  };

  const fetchCategories = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/banking/categories', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Error fetching categories:', error);
    }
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
      setTransactions((prev) =>
        prev.map((tx) =>
          tx.id === txId
            ? { ...tx, category_id: parsedId, category_name: category ? category.name : null }
            : tx
        )
      );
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

  const prevFilterValuesRef = useRef({ searchTerm, startDate, endDate, selectedCategory, selectedBank });

  useEffect(() => {
    const prev = prevFilterValuesRef.current;
    const filterChanged =
      prev.searchTerm !== searchTerm ||
      prev.startDate !== startDate ||
      prev.endDate !== endDate ||
      prev.selectedCategory !== selectedCategory ||
      prev.selectedBank !== selectedBank;

    prevFilterValuesRef.current = { searchTerm, startDate, endDate, selectedCategory, selectedBank };

    if (filterChanged && filters.offset !== 0) {
      setFilters((p) => ({ ...p, offset: 0 }));
      return;
    }

    fetchTransactions();
  }, [filters, startDate, endDate, searchTerm, selectedCategory, selectedBank]);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');

      const params = new URLSearchParams({
        limit: String(filters.limit),
        offset: String(filters.offset),
      });

      if (filters.type !== 'ALL') params.append('type', filters.type);
      if (searchTerm) params.append('search', searchTerm);
      if (selectedCategory !== 'ALL') params.append('categoryId', selectedCategory);
      if (selectedBank !== 'ALL') params.append('bank', selectedBank);

      if (startDate) {
        const d = new Date(startDate);
        d.setHours(0, 0, 0, 0);
        params.append('startDate', d.toISOString());
      }
      if (endDate) {
        const d = new Date(endDate);
        d.setHours(23, 59, 59, 999);
        params.append('endDate', d.toISOString());
      }

      const response = await fetch(`/api/banking/transactions/recent?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setTransactions(data.transactions || []);
        setPagination(data.pagination || { total: 0, hasMore: false });
        if (data.aggregates) {
          setFilteredStats({
            income: data.aggregates.totalIncome || 0,
            expense: data.aggregates.totalExpenses || 0,
          });
        }
      }
    } catch {
      toast.error('Failed to load transactions');
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setSearchTerm('');
    setStartDate('');
    setEndDate('');
    setSelectedCategory('ALL');
    setSelectedBank('ALL');
    setFilters((prev) => ({ ...prev, type: 'ALL', offset: 0 }));
  };

  const hasActiveFilters =
    filters.type !== 'ALL' ||
    Boolean(searchTerm) ||
    Boolean(startDate) ||
    Boolean(endDate) ||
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
          <div className="max-w-[320px]">
            <div className="truncate font-medium text-sm">{row.original.description}</div>
            <div className="text-xs text-muted-foreground">
              {row.original.bank_name}
              {row.original.account_number_masked ? ` · ${row.original.account_number_masked}` : ''}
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
              <SelectTrigger className="h-8 w-[165px] text-xs">
                <SelectValue placeholder={row.original.category_name || 'Uncategorized'} />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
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
            <div
              className={`text-right font-semibold tabular-nums whitespace-nowrap ${
                isCredit ? 'text-brand-3 dark:text-brand-6' : 'text-foreground'
              }`}
            >
              {formatINR(row.original.amount, { showSign: isCredit })}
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
      const label = formatShortDate(tx.transaction_date);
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
  const totalPages = Math.max(1, Math.ceil(pagination.total / filters.limit));
  const netFiltered = filteredStats.income - filteredStats.expense;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
          <p className="text-sm text-muted-foreground">
            Search, filter, and categorize synced bank &amp; card entries
          </p>
        </div>

        {/* Summary Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success" className="px-2.5 py-1 text-xs tabular-nums">
            In: {formatINR(filteredStats.income, { compact: true })}
          </Badge>
          <Badge variant="secondary" className="px-2.5 py-1 text-xs tabular-nums">
            Out: {formatINR(filteredStats.expense, { compact: true })}
          </Badge>
          <Badge
            variant={netFiltered >= 0 ? 'info' : 'destructive'}
            className="px-2.5 py-1 text-xs tabular-nums"
          >
            Net: {formatINR(netFiltered, { showSign: true, compact: true })}
          </Badge>
        </div>
      </div>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="p-4 sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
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
              <TabsList className="grid w-full grid-cols-3 lg:w-auto">
                <TabsTrigger value="ALL">All</TabsTrigger>
                <TabsTrigger value="DEBIT">Debit</TabsTrigger>
                <TabsTrigger value="CREDIT">Credit</TabsTrigger>
              </TabsList>
            </Tabs>

            {/* Mobile Filter Drawer Trigger */}
            <div className="flex items-center gap-2 lg:hidden">
              <Drawer open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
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
                      <Label>Bank</Label>
                      <Select value={selectedBank} onValueChange={setSelectedBank}>
                        <SelectTrigger>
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
                      <Label>Category</Label>
                      <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                        <SelectTrigger>
                          <SelectValue placeholder="All Categories" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Categories</SelectItem>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={String(cat.id)}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <Label>From</Label>
                        <Input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>To</Label>
                        <Input
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <Button variant="outline" className="flex-1" onClick={clearFilters}>
                        Reset
                      </Button>
                      <Button className="flex-1" onClick={() => setMobileFiltersOpen(false)}>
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
              <Select value={selectedBank} onValueChange={setSelectedBank}>
                <SelectTrigger className="w-[155px]">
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

              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-[145px]"
                aria-label="Start date"
              />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-[145px]"
                aria-label="End date"
              />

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
              <div className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.dateLabel}
              </div>
              <Card className="divide-y overflow-hidden">
                {group.items.map((tx) => {
                  const isCredit = tx.type === 'CREDIT';
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setSelectedTx(tx)}
                      className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            isCredit
                              ? 'bg-brand-7/25 text-brand dark:text-brand-6'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{tx.description}</div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              {tx.category_name || 'Uncategorized'}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">{tx.bank_name}</span>
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-semibold tabular-nums ${
                          isCredit
                            ? 'text-brand-3 dark:text-brand-6'
                            : 'text-foreground'
                        }`}
                      >
                        {formatINR(tx.amount, { showSign: isCredit })}
                      </span>
                    </button>
                  );
                })}
              </Card>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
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

      {/* Transaction Detail Sheet */}
      <Sheet open={Boolean(selectedTx)} onOpenChange={(open) => !open && setSelectedTx(null)}>
        <SheetContent>
          {selectedTx && (
            <>
              <SheetHeader>
                <SheetTitle>Transaction Details</SheetTitle>
                <SheetDescription>{formatISTDateTime(selectedTx.transaction_date)}</SheetDescription>
              </SheetHeader>

              <div className="mt-6 space-y-5">
                <div className="rounded-xl border bg-muted/40 p-4">
                  <div className="text-xs text-muted-foreground">Amount</div>
                  <div
                    className={`mt-1 text-2xl font-bold tabular-nums ${
                      selectedTx.type === 'CREDIT'
                        ? 'text-brand-3 dark:text-brand-6'
                        : 'text-foreground'
                    }`}
                  >
                    {formatINR(selectedTx.amount, { showSign: selectedTx.type === 'CREDIT' })}
                  </div>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 border-b pb-2">
                    <span className="text-muted-foreground">Description</span>
                    <span className="font-medium text-right">{selectedTx.description}</span>
                  </div>
                  <div className="flex justify-between gap-4 border-b pb-2">
                    <span className="text-muted-foreground">Bank</span>
                    <span className="font-medium">{selectedTx.bank_name}</span>
                  </div>
                  {selectedTx.account_number_masked && (
                    <div className="flex justify-between gap-4 border-b pb-2">
                      <span className="text-muted-foreground">Account / Card</span>
                      <span className="font-mono">{selectedTx.account_number_masked}</span>
                    </div>
                  )}
                  {selectedTx.balance_after != null && (
                    <div className="flex justify-between gap-4 border-b pb-2">
                      <span className="text-muted-foreground">Balance After</span>
                      <span className="font-medium tabular-nums">
                        {formatINR(selectedTx.balance_after)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>Category</Label>
                  <Select
                    value={selectedTx.category_id ? String(selectedTx.category_id) : ''}
                    onValueChange={(val) => handleCategoryUpdate(selectedTx.id, val)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={selectedTx.category_name || 'Uncategorized'} />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={String(cat.id)}>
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

export default Transactions;
