import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  History,
  KeyRound,
  MailCheck,
  PackageCheck,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, API_BASE, getStoredToken } from '../lib/api';
import {
  clearSafetyDependentCaches,
  dedupeFetch,
  fetchOrdersCached,
  getCached,
  getCachedOrders,
  scopeForUser,
  type EmailLogSnapshot,
  type PreferencesSnapshot,
} from '../lib/cache';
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
  const scope = scopeForUser(user?.id);
  const [orders, setOrders] = useState<OrderView[]>(() => getCachedOrders(user?.id) ?? []);
  const [prefs, setPrefs] = useState<PreferencesSnapshot | null>(() =>
    getCached<PreferencesSnapshot>(scope, 'preferences')
  );
  const [emailLogs, setEmailLogs] = useState<EmailLogSnapshot[]>(
    () => getCached<EmailLogSnapshot[]>(scope, 'emails') ?? []
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (user) {
      const userScope = scopeForUser(user.id);
      setName(user.name);
      setCity(user.city);
      setAddress(user.address);
      setDiet(user.diet);
      setAllergens(user.allergens);
      setBudget(user.default_budget ? String(user.default_budget) : '');

      const cachedPrefs = getCached<PreferencesSnapshot>(userScope, 'preferences');
      const cachedEmails = getCached<EmailLogSnapshot[]>(userScope, 'emails');
      const cachedOrders = getCachedOrders(user.id);
      if (cachedPrefs) setPrefs(cachedPrefs);
      if (cachedEmails) setEmailLogs(cachedEmails);
      if (cachedOrders) setOrders(cachedOrders);

      void Promise.allSettled([
        dedupeFetch<PreferencesSnapshot>(userScope, 'preferences', () => api.getPreferences()).then(
          setPrefs
        ),
        dedupeFetch<EmailLogSnapshot[]>(
          userScope,
          'emails',
          async () => (await api.getEmailLogs()).emails
        ).then(setEmailLogs),
        fetchOrdersCached(user.id).then(setOrders),
      ]);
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
      clearSafetyDependentCaches(user?.id);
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
    <div className="w-full px-4 py-10 sm:px-6 lg:px-10 xl:px-12">
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-[#152218] shadow-xs dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE] sm:p-8">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 text-[#1BA672] dark:text-[#6EE79D]" />
              <h1 className="font-display text-2xl font-bold">Profile & Dietary Preferences</h1>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#9BB5A4]">
              Your dietary rules, allergies, and budget cap apply automatically to every search,
              cart item, and AI assistant session.
            </p>

            {savedMsg && (
              <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200">
                {savedMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">
                    Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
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
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">
                    Delivery Address
                  </label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">
                    Default Budget Cap (₹)
                  </label>
                  <input
                    type="number"
                    min={50}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">
                  Dietary Preference
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDiet(opt.value)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        diet === opt.value
                          ? 'border-[#1E6F3D] bg-[#1E6F3D] text-white dark:border-[#238649] dark:bg-[#238649]'
                          : 'border-slate-300 bg-white text-slate-700 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#C8DDD0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">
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
                            ? 'border-amber-600 bg-amber-100 text-amber-900 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-200'
                            : 'border-slate-300 bg-white text-slate-600 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#9BB5A4]'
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
                className="inline-flex items-center gap-2 rounded-xl bg-[#1E6F3D] px-5 py-3 text-sm font-bold text-white hover:bg-[#16572F] dark:bg-[#238649] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Preferences'}
              </button>
            </form>
          </div>

          {/* Order History Summary */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                <PackageCheck className="h-4 w-4 text-[#1E6F3D] dark:text-[#6EE79D]" />
                Recent Order History
              </div>
              <Link
                to="/orders"
                className="text-xs font-semibold text-[#1E6F3D] dark:text-[#6EE79D] hover:underline"
              >
                View All Orders
              </Link>
            </div>
            {orders.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#9BB5A4]">No orders placed yet.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {orders.slice(0, 4).map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F2F7F3] px-3.5 py-2.5 text-xs dark:border-[#233A2B] dark:bg-[#0E1A12]"
                  >
                    <div>
                      <div className="font-semibold text-[#152218] dark:text-[#ECF5EE]">
                        {o.restaurant_name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9BB5A4]">
                        {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
                        ₹{o.pricing.total}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-[#7A9684]">
                        {o.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* External AI / MCP Client Integration */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
              <KeyRound className="h-4 w-4" />
              Order From Any AI Assistant (MCP)
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#9BB5A4]">
              Connect Claude Desktop, Cursor, or MCP Inspector using this Streamable HTTP endpoint
              and your personal access token:
            </p>
            <div className="mt-3 rounded-xl border border-slate-200 bg-[#F2F7F3] p-3 font-mono text-xs text-[#152218] dark:border-[#233A2B] dark:bg-[#0E1A12] dark:text-[#ECF5EE]">
              {mcpEndpoint}
            </div>
            <button
              type="button"
              onClick={copyToken}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#1E6F3D]/40 bg-[#E7F3EA] px-4 py-2.5 text-xs font-bold text-[#1E6F3D] hover:bg-[#D7EBDC] dark:border-[#2A5339] dark:bg-[#183824] dark:text-[#6EE79D] dark:hover:bg-[#1F472E]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied Access Token' : 'Copy MCP Access Token'}
            </button>
          </div>

          {/* Preference Memory */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
            <div className="flex items-center gap-2 text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
              <History className="h-4 w-4 text-[#1E6F3D] dark:text-[#6EE79D]" />
              Taste Memory
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9BB5A4]">
              Favorites learned from your past orders. Never overrides active diet or allergen rules.
            </p>

            {prefs && prefs.favorite_restaurants.length > 0 ? (
              <div className="mt-4 space-y-2">
                {prefs.favorite_restaurants.map((r) => (
                  <div
                    key={r.restaurant_id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-2 text-xs dark:border-[#233A2B] dark:bg-[#0E1A12]"
                  >
                    <span className="font-medium text-[#152218] dark:text-[#ECF5EE]">
                      {r.name}
                    </span>
                    <span className="font-mono font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
                      {r.order_count} order(s)
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-[#233A2B] dark:text-[#9BB5A4]">
                Your favorite spots will appear here after your first order.
              </div>
            )}
          </div>

          {/* Automated Account Emails */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
            <div className="flex items-center gap-2 text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
              <MailCheck className="h-4 w-4 text-[#1E6F3D] dark:text-[#6EE79D]" />
              Account Welcome Emails
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9BB5A4]">
              Automated onboarding emails sent to <span className="font-mono">{user?.email}</span>{' '}
              with your safety & delivery setup.
            </p>

            {emailLogs.length > 0 ? (
              <div className="mt-4 space-y-2">
                {emailLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-slate-200 bg-[#F2F7F3] px-3.5 py-2.5 text-xs dark:border-[#233A2B] dark:bg-[#0E1A12]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#152218] dark:text-[#ECF5EE] line-clamp-1">
                        {log.subject}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          log.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : log.status === 'logged'
                              ? 'bg-slate-200 text-slate-700 dark:bg-[#183824] dark:text-[#9BB5A4]'
                              : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                        }`}
                      >
                        {log.status} ({log.provider})
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-[#7A9684]">
                      To: {log.recipient_email} • {new Date(log.created_at).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-[#233A2B] dark:text-[#9BB5A4]">
                Welcome emails are triggered automatically on new account registration.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
