import { useLayoutEffect, useRef, useState, ReactNode } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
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
} from '@/components/icons/lucide-compat';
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
  const navigation = useNavigationType();
  const main = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    // Leave Back/Forward scroll restoration to the browser.
    if (navigation === 'POP') return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    main.current?.scrollTo({ top: 0, behavior: 'instant' });
    main.current?.focus({ preventScroll: true });
  }, [location.pathname, navigation]);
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
          aria-label={item.label}
          aria-current={active ? 'page' : undefined}
          title={compact ? item.label : undefined}
          onClick={onNavigate}
          className={cn(
            'flex items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition-colors',
            active
              ? 'bg-foreground text-background'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
            compact && 'justify-center px-2'
          )}
        >
          <item.icon className="h-4 w-4 shrink-0" />
          {!compact && <span className="truncate">{item.label}</span>}
        </Link>
      );
    });

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 sticky top-0 h-screen border-r border-border bg-background transition-[width] duration-200',
          collapsed ? 'w-[72px]' : 'w-[220px]'
        )}
      >
        <div className={cn('flex items-center gap-2 px-4 py-5', collapsed && 'justify-center px-2')}>
          <Link to="/" aria-label="FinTrack" className="flex min-w-0 items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-white">
              <Wallet className="h-4 w-4" />
            </span>
            {!collapsed && <span className="truncate font-display text-base font-bold">FinTrack</span>}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="ml-auto p-1 text-muted-foreground hover:text-foreground"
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
              className="mb-2 flex w-full items-center justify-center rounded-full py-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label="Expand sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
          {renderNav(collapsed)}
        </nav>

        <div className={cn('border-t border-border p-3 space-y-1', collapsed && 'px-2')}>
          <Button
            variant="ghost"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            className={cn(
              'w-full justify-start gap-2.5 text-muted-foreground hover:bg-secondary hover:text-foreground',
              collapsed && 'justify-center px-2'
            )}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            {!collapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
          </Button>
          <Button
            variant="ghost"
            onClick={onLogout}
            aria-label="Sign Out"
            className={cn(
              'w-full justify-start gap-2.5 text-muted-foreground hover:bg-secondary hover:text-rose-600',
              collapsed && 'justify-center px-2'
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-background/85 px-3 backdrop-blur-md lg:hidden">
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
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white">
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
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white">
                <Wallet className="h-3.5 w-3.5" />
              </span>
              <span className="font-display text-base font-bold">FinTrack</span>
            </Link>
          </div>
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </header>

        <main ref={main} tabIndex={-1} className="min-w-0 flex-1 outline-none overflow-y-auto pb-28 lg:pb-10">
          <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6 lg:px-10 lg:py-9">{children}</div>
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-safe lg:hidden"
      >
        <div
          className={cn(
            'pointer-events-auto mx-auto mb-2 grid h-16 max-w-md gap-1 rounded-full border border-border bg-card/90 p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:shadow-[0_8px_30px_rgba(0,0,0,0.5)]',
            navItems.length === 5
              ? 'grid-cols-5 max-[400px]:grid-cols-[1.1fr_1.3fr_1fr_.9fr_.95fr] max-[400px]:gap-0'
              : 'grid-cols-4'
          )}
        >
          {navItems.map((item) => {
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 text-[10.5px] font-semibold transition-colors',
                  active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <item.icon className="h-4 w-4" />
                <span
                  className={cn(
                    'max-w-full truncate',
                    navItems.length > 4 && 'text-[9px] min-[400px]:text-[10.5px]'
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default AppShell;
