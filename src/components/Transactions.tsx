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
          <div className="flex max-w-[360px] items-center gap-3">
            <MerchantAvatar name={row.original.description} size="sm" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{row.original.description}</div>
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
            <div className="text-right">
              <Amount
                value={row.original.amount}
                showSign={isCredit}
                className={`text-[15px] ${isCredit ? 'text-income' : 'text-foreground'}`}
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
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Transactions</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Every synced bank and card entry, newest first
        </p>
      </div>

      {/* Summary: what the current filters add up to */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <SummaryTile label="Money in" value={filteredStats.income} tone="in" />
        <SummaryTile label="Spent" value={filteredStats.expense} tone="out" />
        <SummaryTile label="Net" value={netFiltered} tone={netFiltered >= 0 ? 'in' : 'out'} signed />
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
                        className={`shrink-0 text-[15px] ${isCredit ? 'text-income' : 'text-foreground'}`}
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
                <div className="flex flex-col items-center rounded-3xl bg-secondary/70 px-4 py-6 text-center">
                  <MerchantAvatar name={selectedTx.description} size="lg" />
                  <div className="mt-3 line-clamp-2 text-sm font-semibold">{selectedTx.description}</div>
                  <div
                    className={`mt-2 text-4xl ${
                      selectedTx.type === 'CREDIT' ? 'text-income' : 'text-foreground'
                    }`}
                  >
                    <Amount value={selectedTx.amount} showSign={selectedTx.type === 'CREDIT'} />
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    {selectedTx.type === 'CREDIT' ? 'Received' : 'Paid'} · {selectedTx.bank_name}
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

function SummaryTile({
  label,
  value,
  tone,
  signed,
}: {
  label: string;
  value: number;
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
        {formatINR(value, { compact: true, showSign: signed })}
      </div>
    </div>
  );
}

export default Transactions;
