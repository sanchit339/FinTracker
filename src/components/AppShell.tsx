import { useState, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  BrainCircuit,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeft,
  Settings as SettingsIcon,
  Sun,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useTheme } from '@/components/ThemeProvider';

interface AppShellProps {
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
}

export function AppShell({ onLogout, children }: AppShellProps) {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const insightsEnabled =
    String(import.meta.env.VITE_ENABLE_HYBRID_INSIGHTS || 'false').toLowerCase() === 'true';

  const navItems: NavItem[] = [
    { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
    { path: '/analytics', label: 'Analytics', icon: BarChart3 },
    ...(insightsEnabled ? [{ path: '/insights', label: 'Insights', icon: BrainCircuit }] : []),
    { path: '/settings', label: 'Settings', icon: SettingsIcon },
  ];

  const currentPage = navItems.find((item) => item.path === location.pathname)?.label || 'FinTrack';

  const renderNav = (compact: boolean, onNavigate?: () => void) =>
    navItems.map((item) => {
      const active = location.pathname === item.path;
      return (
        <Link
          key={item.path}
          to={item.path}
          aria-current={active ? 'page' : undefined}
          title={compact ? item.label : undefined}
          onClick={onNavigate}
          className={cn(
            'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
            active
              ? 'bg-brand text-white'
              : 'text-zinc-500 hover:bg-brand-7/25 hover:text-brand dark:hover:bg-brand/20 dark:hover:text-brand-7',
            compact && 'justify-center px-2'
          )}
        >
          <item.icon className="h-4 w-4 shrink-0" />
          {!compact && <span className="truncate">{item.label}</span>}
        </Link>
      );
    });

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900 dark:bg-background dark:text-foreground">
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 sticky top-0 h-screen border-r border-zinc-200 bg-white dark:border-border dark:bg-card transition-[width] duration-200',
          collapsed ? 'w-[72px]' : 'w-[220px]'
        )}
      >
        <div className={cn('flex items-center gap-2 px-4 py-5', collapsed && 'justify-center px-2')}>
          <Link to="/" className="flex min-w-0 items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
              <Wallet className="h-4 w-4" />
            </span>
            {!collapsed && <span className="truncate text-sm">FinTrack</span>}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="ml-auto p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              aria-label="Collapse sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className={cn('flex-1 space-y-1', collapsed ? 'px-2' : 'px-3')}>
          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="mb-2 flex w-full items-center justify-center rounded-lg py-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              aria-label="Expand sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
          {renderNav(collapsed)}
        </nav>

        <div className={cn('border-t border-zinc-200 p-3 space-y-1 dark:border-border', collapsed && 'px-2')}>
          <Button
            variant="ghost"
            onClick={toggleTheme}
            className={cn(
              'w-full justify-start gap-2.5 text-zinc-500 hover:text-zinc-900',
              collapsed && 'justify-center px-2'
            )}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            {!collapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
          </Button>
          <Button
            variant="ghost"
            onClick={onLogout}
            className={cn(
              'w-full justify-start gap-2.5 text-zinc-500 hover:text-rose-600',
              collapsed && 'justify-center px-2'
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-4 dark:border-border dark:bg-card lg:hidden">
          <div className="flex items-center gap-2">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="flex w-[280px] flex-col p-0">
                <SheetHeader className="border-b px-4 py-5 text-left">
                  <SheetTitle className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
                      <Wallet className="h-4 w-4" />
                    </span>
                    FinTrack
                  </SheetTitle>
                </SheetHeader>
                <nav className="flex-1 space-y-1 px-3 py-4">{renderNav(false, () => setMobileOpen(false))}</nav>
                <div className="border-t p-4">
                  <Button
                    variant="outline"
                    className="w-full justify-start gap-2 text-rose-600"
                    onClick={() => {
                      setMobileOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
            <Link to="/" className="flex items-center gap-2 font-semibold">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
                <Wallet className="h-3.5 w-3.5" />
              </span>
              <span className="text-sm">{currentPage}</span>
            </Link>
          </div>
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto pb-20 lg:pb-8">
          <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</div>
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 pb-safe backdrop-blur-md dark:border-border dark:bg-card/95 lg:hidden"
      >
        <div
          className="grid h-14"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium sm:text-[11px]',
                  active ? 'text-brand dark:text-brand-7' : 'text-zinc-400'
                )}
              >
                <item.icon className="h-4 w-4" />
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default AppShell;
