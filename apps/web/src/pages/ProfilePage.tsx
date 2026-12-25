import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  History,
  KeyRound,
  PackageCheck,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, API_BASE, getStoredToken } from '../lib/api';
import type { DietType, OrderView } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const DIET_OPTIONS: Array<{ value: DietType; label: string }> = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.address ?? '');
  const [diet, setDiet] = useState<DietType>(user?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState(user?.default_budget ? String(user.default_budget) : '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [prefs, setPrefs] = useState<{
    favorite_restaurants: Array<{ restaurant_id: string; name: string; order_count: number }>;
    frequent_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; count: number }>;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCity(user.city);
      setAddress(user.address);
      setDiet(user.diet);
      setAllergens(user.allergens);
      setBudget(user.default_budget ? String(user.default_budget) : '');
      api.getPreferences().then(setPrefs).catch(() => {});
      api.listOrders().then((r) => setOrders(r.orders)).catch(() => {});
    }
  }, [user]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: budget.trim() ? Number(budget) : null,
      });
      await refreshProfile();
      setSavedMsg('Preferences saved. Your dietary and allergy settings are now active.');
    } finally {
      setSaving(false);
    }
  };

  const token = getStoredToken() ?? '';
  const mcpEndpoint = `${API_BASE || 'http://localhost:4000'}/mcp`;

  const copyToken = () => {
    if (!token) return;
    navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-[#16181D] shadow-xs sm:p-8">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 text-[#1BA672]" />
              <h1 className="font-display text-2xl font-bold">Profile & Dietary Preferences</h1>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Your dietary rules, allergies, and budget cap apply automatically to every search,
              cart item, and AI assistant session.
            </p>

            {savedMsg && (
              <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
                {savedMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Delivery Address</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Default Budget Cap (₹)</label>
                  <input
                    type="number"
                    min={50}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Dietary Preference</label>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDiet(opt.value)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        diet === opt.value
                          ? 'border-[#FF5200] bg-[#FF5200] text-white'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  Allergies (Automatically Blocked)
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ALLERGEN_OPTIONS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
                          active
                            ? 'border-amber-600 bg-amber-100 text-amber-900'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FF5200] px-5 py-3 text-sm font-bold text-white hover:bg-[#E04800] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Preferences'}
              </button>
            </form>
          </div>

          {/* Order History Summary */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#16181D]">
                <PackageCheck className="h-4 w-4 text-[#FF5200]" />
                Recent Order History
              </div>
              <Link to="/orders" className="text-xs font-semibold text-[#FF5200] hover:underline">
                View All Orders
              </Link>
            </div>
            {orders.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No orders placed yet.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {orders.slice(0, 4).map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F7F7F9] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#16181D]">{o.restaurant_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-[#FF5200]">₹{o.pricing.total}</div>
                      <div className="font-mono text-[10px] text-slate-500">{o.status}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* External AI / MCP Client Integration */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-[#FF5200]">
              <KeyRound className="h-4 w-4" />
              Order From Any AI Assistant (MCP)
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Connect Claude Desktop, Cursor, or MCP Inspector using this Streamable HTTP endpoint
              and your personal access token:
            </p>
            <div className="mt-3 rounded-xl border border-slate-200 bg-[#F7F7F9] p-3 font-mono text-xs text-[#16181D]">
              {mcpEndpoint}
            </div>
            <button
              type="button"
              onClick={copyToken}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF5200]/40 bg-[#FFF1EB] px-4 py-2.5 text-xs font-bold text-[#FF5200] hover:bg-[#FFE3D6]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied Access Token' : 'Copy MCP Access Token'}
            </button>
          </div>

          {/* Preference Memory */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-[#16181D]">
              <History className="h-4 w-4 text-[#FF5200]" />
              Taste Memory
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Favorites learned from your past orders. Never overrides active diet or allergen rules.
            </p>

            {prefs && prefs.favorite_restaurants.length > 0 ? (
              <div className="mt-4 space-y-2">
                {prefs.favorite_restaurants.map((r) => (
                  <div
                    key={r.restaurant_id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F7F7F9] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[#16181D]">{r.name}</span>
                    <span className="font-mono font-bold text-[#FF5200]">{r.order_count} order(s)</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                Your favorite spots will appear here after your first order.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
