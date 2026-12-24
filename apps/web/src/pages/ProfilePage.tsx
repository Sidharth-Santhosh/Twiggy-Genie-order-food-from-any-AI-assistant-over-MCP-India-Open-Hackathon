import { useEffect, useState } from 'react';
import { Check, Copy, History, KeyRound, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, API_BASE, getStoredToken } from '../lib/api';
import type { DietType } from '../types';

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
      setSavedMsg('Safety profile & delivery preferences saved to PostgreSQL.');
    } finally {
      setSaving(false);
    }
  };

  const token = getStoredToken() ?? '';
  const mcpEndpoint = `${API_BASE || window.location.origin}/mcp`;

  const copyToken = () => {
    if (!token) return;
    navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="rounded-3xl border border-white/10 bg-[#FAF8F3] p-6 text-[#0B1224] sm:p-8 lg:col-span-7">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-emerald-700" />
            <h1 className="font-display text-2xl font-bold">User Profile & Safety Rules</h1>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Changes immediately govern REST API, Genie AI Agent, and Remote MCP tools.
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
                        ? 'border-[#070B19] bg-[#070B19] text-[#B9FF3B]'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Allergies (Hard Block)</label>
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
              className="inline-flex items-center gap-2 rounded-xl bg-[#070B19] px-5 py-3 text-sm font-bold text-[#B9FF3B] hover:bg-[#111936] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Safety Profile'}
            </button>
          </form>
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* External MCP Client Integration Card */}
          <div className="rounded-3xl border border-white/10 bg-[#0E162E] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#B9FF3B]">
              <KeyRound className="h-4 w-4" />
              Connect External MCP Client
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Use this Streamable HTTP endpoint and your personal Bearer token in Claude Desktop,
              Cursor, or MCP Inspector:
            </p>
            <div className="mt-3 rounded-xl border border-white/10 bg-[#070B19] p-3 font-mono text-xs text-slate-200">
              {mcpEndpoint}
            </div>
            <button
              type="button"
              onClick={copyToken}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#B9FF3B]/40 bg-[#B9FF3B]/10 px-4 py-2.5 text-xs font-semibold text-[#B9FF3B] hover:bg-[#B9FF3B]/20"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied Bearer Token' : 'Copy Session Bearer Token'}
            </button>
          </div>

          {/* Preference Memory */}
          <div className="rounded-3xl border border-white/10 bg-[#0E162E] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#FAF8F3]">
              <History className="h-4 w-4 text-[#B9FF3B]" />
              Preference Memory (Advisory Only)
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Learned from your past non-cancelled orders. Never overrides active diet or allergen restrictions.
            </p>

            {prefs && prefs.favorite_restaurants.length > 0 ? (
              <div className="mt-4 space-y-2">
                {prefs.favorite_restaurants.map((r) => (
                  <div
                    key={r.restaurant_id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#070B19] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[#FAF8F3]">{r.name}</span>
                    <span className="font-mono text-[#B9FF3B]">{r.order_count} order(s)</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-400">
                Place your first order to build preference memory.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
