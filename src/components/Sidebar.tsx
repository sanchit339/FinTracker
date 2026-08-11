import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './Sidebar.css';

interface SidebarProps {
    onLogout: () => void;
}

interface NavItem {
    path: string;
    icon: string;
    label: string;
}

interface NavSection {
    id: string;
    title: string;
    items: NavItem[];
}

function Sidebar({ onLogout }: SidebarProps) {
    const location = useLocation();
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const insightsEnabled = String(import.meta.env.VITE_ENABLE_HYBRID_INSIGHTS || 'false').toLowerCase() === 'true';

    const navSections: NavSection[] = [
        {
            id: 'main',
            title: 'Main',
            items: [
                { path: '/', icon: '📊', label: 'Dashboard' },
                { path: '/transactions', icon: '💸', label: 'Transactions' },
            ],
        },
        {
            id: 'analytics',
            title: 'Analytics',
            items: [
                { path: '/analytics', icon: '📈', label: 'Monthly Analytics' },
                ...(insightsEnabled
                    ? [{ path: '/insights', icon: '🧠', label: 'Insights' }]
                    : []),
            ],
        },
        {
            id: 'account',
            title: 'Account',
            items: [
                { path: '/settings', icon: '⚙️', label: 'Settings' },
            ],
        },
    ];

    const toggleMobileMenu = () => {
        setIsMobileOpen((open) => !open);
    };

    const closeMobileMenu = () => {
        setIsMobileOpen(false);
    };

    const handleNavClick = () => {
        closeMobileMenu();
    };

    // Lock body scroll when mobile menu is open
    useEffect(() => {
        if (!isMobileOpen) return;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                closeMobileMenu();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [isMobileOpen]);

    // Close drawer on route change
    useEffect(() => {
        closeMobileMenu();
    }, [location.pathname]);

    return (
        <>
            {/* Mobile Header */}
            <header className="mobile-header">
                <h1 className="sidebar-logo">
                    <span className="logo-icon">💰</span>
                    <span>FinTrack</span>
                </h1>
                <button
                    className="hamburger-btn"
                    onClick={toggleMobileMenu}
                    aria-label={isMobileOpen ? 'Close menu' : 'Open menu'}
                    aria-expanded={isMobileOpen}
                    aria-controls="app-sidebar"
                    type="button"
                >
                    {isMobileOpen ? '✕' : '☰'}
                </button>
            </header>

            {/* Overlay for mobile */}
            {isMobileOpen && (
                <div
                    className="sidebar-overlay"
                    onClick={closeMobileMenu}
                    aria-hidden="true"
                />
            )}

            <aside
                id="app-sidebar"
                className={`sidebar ${isMobileOpen ? 'mobile-open' : ''}`}
                aria-hidden={false}
            >
                <div className="sidebar-header">
                    <h1 className="sidebar-logo">
                        <span className="logo-icon">💰</span>
                        <span>FinTrack</span>
                    </h1>
                    <button
                        type="button"
                        className="sidebar-close-btn"
                        onClick={closeMobileMenu}
                        aria-label="Close menu"
                    >
                        ✕
                    </button>
                </div>

                <nav className="sidebar-nav" aria-label="Main navigation">
                    {navSections.map((section) => (
                        <div key={section.id} className="nav-section">
                            <p className="nav-section-title">{section.title}</p>
                            <div className="nav-section-items">
                                {section.items.map((item) => {
                                    const isActive =
                                        item.path === '/'
                                            ? location.pathname === '/'
                                            : location.pathname.startsWith(item.path);

                                    return (
                                        <Link
                                            key={item.path}
                                            to={item.path}
                                            className={`nav-item ${isActive ? 'active' : ''}`}
                                            onClick={handleNavClick}
                                        >
                                            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                                            <span className="nav-label">{item.label}</span>
                                        </Link>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>

                <div className="sidebar-footer">
                    <button
                        type="button"
                        onClick={() => {
                            handleNavClick();
                            onLogout();
                        }}
                        className="btn btn-ghost w-full text-danger logout-btn"
                    >
                        🚪 Logout
                    </button>
                </div>
            </aside>
        </>
    );
}

export default Sidebar;
