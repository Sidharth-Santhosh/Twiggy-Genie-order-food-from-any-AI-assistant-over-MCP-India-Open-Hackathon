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
  const isLanding = location.pathname === '/';

  const navItems = [
    { to: '/workspace', label: 'Order Concierge', icon: MessageSquareText },
    { to: '/restaurants', label: 'Restaurants', icon: Compass },
    { to: '/orders', label: 'Orders', icon: PackageCheck },
    { to: '/profile', label: 'Account', icon: User },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-colors ${
        isLanding
          ? 'bg-[#FF5200] text-white'
          : 'border-b border-slate-200 bg-white/95 text-[#16181D] backdrop-blur-md'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link to="/" className="flex items-center gap-3 group">
          <TwiggyLogo size={36} inverted={isLanding} />
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`font-display text-lg font-bold tracking-tight ${
                  isLanding ? 'text-white' : 'text-[#16181D]'
                }`}
              >
                Twiggy Genie
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  isLanding
                    ? 'bg-white/20 text-white'
                    : 'bg-[#FFF1EB] text-[#FF5200]'
                }`}
              >
                MCP v1
              </span>
            </div>
            <p
              className={`hidden text-[11px] sm:block ${
                isLanding ? 'text-white/85' : 'text-slate-500'
              }`}
            >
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
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                  isLanding
                    ? active
                      ? 'bg-white text-[#FF5200]'
                      : 'text-white/95 hover:bg-white/15'
                    : active
                      ? 'bg-[#FF5200] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#16181D]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <div
                className={`hidden items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium lg:flex ${
                  isLanding
                    ? 'bg-white/15 text-white'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${isLanding ? 'text-white' : 'text-emerald-600'}`}
                />
                <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className={isLanding ? 'text-white/90' : 'text-amber-700'}>
                    • No {user.allergens.join(', ')}
                  </span>
                )}
              </div>

              <Link
                to="/workspace"
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  isLanding
                    ? 'bg-white/15 text-white hover:bg-white/25'
                    : 'border border-slate-200 bg-slate-50 text-[#16181D] hover:border-[#FF5200]/50'
                }`}
              >
                <ShoppingBag
                  className={`h-3.5 w-3.5 ${isLanding ? 'text-white' : 'text-[#FF5200]'}`}
                />
                <span>{cart?.item_count ?? 0}</span>
                {cart && cart.pricing.total > 0 && (
                  <span
                    className={`font-mono font-bold ${
                      isLanding ? 'text-white' : 'text-[#FF5200]'
                    }`}
                  >
                    ₹{cart.pricing.total}
                  </span>
                )}
              </Link>

              <button
                onClick={handleLogout}
                title="Sign out"
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  isLanding
                    ? 'bg-black/20 text-white hover:bg-black/30'
                    : 'border border-slate-200 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600'
                }`}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className={`rounded-xl px-5 py-2 text-sm font-bold transition ${
                isLanding
                  ? 'bg-[#16181D] text-white hover:bg-black'
                  : 'bg-[#FF5200] text-white hover:bg-[#E04800]'
              }`}
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Nav */}
      {user && (
        <div
          className={`flex items-center justify-around border-t px-2 py-1.5 md:hidden ${
            isLanding
              ? 'border-white/20 bg-[#E64900] text-white'
              : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  isLanding
                    ? active
                      ? 'text-white underline underline-offset-4'
                      : 'text-white/80'
                    : active
                      ? 'text-[#FF5200]'
                      : 'text-slate-500'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
