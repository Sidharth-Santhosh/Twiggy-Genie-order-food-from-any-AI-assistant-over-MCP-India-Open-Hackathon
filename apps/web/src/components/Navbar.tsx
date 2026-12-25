import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Compass,
  LogOut,
  MessageSquareText,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TwiggyLogo } from './TwiggyLogo';

export function Navbar() {
  const { user, cart, logout } = useAuth();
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
    <header className="sticky top-0 z-40 border-b border-[#DDE8E0] bg-white/95 text-[#152218] backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="group flex items-center gap-3">
          <TwiggyLogo size={36} />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold tracking-tight text-[#152218]">
                Twiggy Genie
              </span>
              <span className="rounded-full bg-[#E7F3EA] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#1E6F3D]">
                MCP v1
              </span>
            </div>
            <p className="hidden text-[11px] text-[#55685B] sm:block">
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
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? 'bg-[#1E6F3D] text-white shadow-xs'
                    : 'text-[#44574A] hover:bg-[#EEF6F0] hover:text-[#152218]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                {typeof item.badge === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      active ? 'bg-white text-[#1E6F3D]' : 'bg-[#E7F3EA] text-[#1E6F3D]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <div className="hidden items-center gap-1.5 rounded-full border border-[#D4E6D9] bg-[#EEF6F0] px-3 py-1.5 text-xs font-semibold text-[#1E6F3D] lg:flex">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1E6F3D]" />
                <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="text-amber-700">• No {user.allergens.join(', ')}</span>
                )}
              </div>

              <button
                onClick={handleLogout}
                title="Sign out"
                className="flex items-center gap-1.5 rounded-full border border-[#DDE8E0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#44574A] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="rounded-full bg-[#1E6F3D] px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-[#16572F]"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Nav */}
      {user && (
        <div className="flex items-center justify-around border-t border-[#E6EFE9] bg-white px-2 py-1.5 md:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  active ? 'text-[#1E6F3D]' : 'text-[#55685B]'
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
