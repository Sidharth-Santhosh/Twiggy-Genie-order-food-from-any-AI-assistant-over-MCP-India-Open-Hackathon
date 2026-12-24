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
    { to: '/workspace', label: 'Genie Workspace', icon: MessageSquareText },
    { to: '/restaurants', label: 'Discover', icon: Compass },
    { to: '/orders', label: 'Orders', icon: PackageCheck },
    { to: '/profile', label: 'Safety Profile', icon: User },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070B19]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-3 group">
          <TwiggyLogo size={36} />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold tracking-tight text-[#FAF8F3]">
                TWIGGY GENIE
              </span>
              <span className="rounded-full border border-[#B9FF3B]/30 bg-[#B9FF3B]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#B9FF3B]">
                MCP v1
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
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
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#B9FF3B] text-[#070B19]'
                    : 'text-slate-300 hover:bg-white/5 hover:text-[#FAF8F3]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs lg:flex">
                <ShieldCheck className="h-3.5 w-3.5 text-[#B9FF3B]" />
                <span className="font-medium capitalize text-[#FAF8F3]">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="text-amber-300">
                    • No {user.allergens.join(', ')}
                  </span>
                )}
              </div>

              <Link
                to="/workspace"
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#FAF8F3] hover:border-[#B9FF3B]/50"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-[#B9FF3B]" />
                <span>{cart?.item_count ?? 0}</span>
                {cart && cart.pricing.total > 0 && (
                  <span className="font-mono text-[#B9FF3B]">₹{cart.pricing.total}</span>
                )}
              </Link>

              <button
                onClick={handleLogout}
                title="Sign out"
                className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-red-400/40 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="rounded-xl bg-[#B9FF3B] px-4 py-2 text-sm font-semibold text-[#070B19] transition hover:bg-[#c8ff66]"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Nav */}
      {user && (
        <div className="flex items-center justify-around border-t border-white/10 px-2 py-1.5 md:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                  active ? 'text-[#B9FF3B]' : 'text-slate-400'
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
