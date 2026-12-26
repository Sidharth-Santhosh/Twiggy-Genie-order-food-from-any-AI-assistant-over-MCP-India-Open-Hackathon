import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Compass,
  LogOut,
  MessageSquareText,
  Moon,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Sun,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { TwiggyLogo } from './TwiggyLogo';
import { preloadRoute } from '../lib/routePreload';

export function Navbar() {
  const { user, cart, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const navItems = [
    { to: '/workspace', label: 'Order Concierge', icon: MessageSquareText },
    { to: '/restaurants', label: 'Restaurants', icon: Compass },
    { to: '/cart', label: 'Cart', icon: ShoppingBag, badge: cart?.item_count ?? 0 },
    { to: '/orders', label: 'Orders', icon: PackageCheck },
    { to: '/profile', label: 'Account', icon: User },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#DDE8E0] bg-white/95 text-[#152218] backdrop-blur-md dark:border-[#233A2B] dark:bg-[#101D14]/95 dark:text-[#ECF5EE] transition-colors duration-200">
      <div className="flex w-full items-center justify-between px-4 py-3 sm:px-6 lg:px-10 xl:px-12">
        <Link to="/" className="group flex items-center gap-3">
          <TwiggyLogo size={36} />
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-[#152218] dark:text-[#ECF5EE]">
              Twiggy Genie
            </span>
            <p className="hidden text-[11px] text-[#55685B] dark:text-[#9BB5A4] sm:block">
              One conversation. Every craving. Safely delivered.
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onMouseEnter={() => preloadRoute(item.to)}
                onFocus={() => preloadRoute(item.to)}
                onTouchStart={() => preloadRoute(item.to)}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition duration-100 active:scale-[0.98] ${
                  active
                    ? 'bg-[#1E6F3D] text-white shadow-xs dark:bg-[#238649]'
                    : 'text-[#44574A] hover:bg-[#EEF6F0] hover:text-[#152218] dark:text-[#A9C2B1] dark:hover:bg-[#182B1F] dark:hover:text-[#ECF5EE]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                {typeof item.badge === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      active
                        ? 'bg-white text-[#1E6F3D] dark:bg-[#0B150E] dark:text-[#6EE79D]'
                        : 'bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#DDE8E0] bg-white text-[#44574A] transition hover:border-[#1E6F3D] hover:bg-[#EEF6F0] hover:text-[#1E6F3D] dark:border-[#233A2B] dark:bg-[#182B1F] dark:text-[#B8D4C1] dark:hover:border-[#4ADE80]/50 dark:hover:text-[#6EE79D]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <>
              <div className="hidden items-center gap-1.5 rounded-full border border-[#D4E6D9] bg-[#EEF6F0] px-3 py-1.5 text-xs font-semibold text-[#1E6F3D] dark:border-[#264632] dark:bg-[#152B1E] dark:text-[#6EE79D] lg:flex">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1E6F3D] dark:text-[#6EE79D]" />
                <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="text-amber-700 dark:text-amber-300">
                    • No {user.allergens.join(', ')}
                  </span>
                )}
              </div>

              <button
                onClick={handleLogout}
                title="Sign out"
                className="flex items-center gap-1.5 rounded-full border border-[#DDE8E0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#44574A] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-[#233A2B] dark:bg-[#182B1F] dark:text-[#A9C2B1] dark:hover:border-red-500/40 dark:hover:bg-red-950/50 dark:hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              onMouseEnter={() => preloadRoute('/auth')}
              onFocus={() => preloadRoute('/auth')}
              onTouchStart={() => preloadRoute('/auth')}
              className="rounded-full bg-[#1E6F3D] px-5 py-2 text-sm font-bold text-white shadow-xs transition duration-100 hover:bg-[#16572F] active:scale-[0.98] dark:bg-[#238649] dark:hover:bg-[#1E6F3D]"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Nav */}
      {user && (
        <div className="flex items-center justify-around border-t border-[#E6EFE9] bg-white px-2 py-1.5 dark:border-[#233A2B] dark:bg-[#101D14] md:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onTouchStart={() => preloadRoute(item.to)}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition duration-100 active:scale-95 ${
                  active
                    ? 'text-[#1E6F3D] dark:text-[#6EE79D]'
                    : 'text-[#55685B] dark:text-[#9BB5A4]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>
                  {item.label}
                  {typeof item.badge === 'number' && item.badge > 0 ? ` (${item.badge})` : ''}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
