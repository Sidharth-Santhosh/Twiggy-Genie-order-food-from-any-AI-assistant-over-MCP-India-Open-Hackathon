import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import type { DietType } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const DIET_OPTIONS: Array<{ value: DietType; label: string }> = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

export function AuthPage() {
  const { login, signup, loginDemoUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/workspace';

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState('300');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await signup({
          email,
          password,
          name,
          city,
          address: address.trim() || undefined,
          diet,
          allergens,
          default_budget: budget.trim() ? Number(budget) : null,
        });
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await loginDemoUser();
      navigate('/workspace', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start demo session.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-5xl items-center px-4 py-12 sm:px-6">
      <div className="grid w-full gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-center lg:col-span-5">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#B9FF3B]/30 bg-[#B9FF3B]/10 px-3 py-1 text-xs font-medium text-[#B9FF3B]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Per-User Safety Isolation
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold text-[#FAF8F3]">
            Your Safety Profile Powers Every Tool Call
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Your dietary classification, allergen exclusions, city coordinates, and budget cap are
            bound directly to your Bearer token across both the Web Workspace and Remote MCP.
          </p>

          <div className="mt-6 rounded-2xl border border-[#B9FF3B]/30 bg-[#0E162E] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#B9FF3B]">
              <Sparkles className="h-4 w-4" />
              Hackathon Live Judge Session
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Creates a fresh isolated user via <code className="text-[#B9FF3B]">POST /api/eval/token</code>{' '}
              with Vegetarian diet, Peanut allergy, Bengaluru location, and ₹300 budget.
            </p>
            <button
              type="button"
              onClick={handleQuickDemo}
              disabled={submitting}
              className="mt-4 w-full rounded-xl bg-[#B9FF3B] px-4 py-2.5 text-sm font-bold text-[#070B19] transition hover:bg-[#c8ff66] disabled:opacity-60"
            >
              Launch Instant Demo Session
            </button>
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-[#FAF8F3] p-6 text-[#0B1224] shadow-2xl sm:p-8 lg:col-span-7">
          <div className="flex rounded-xl bg-slate-200/80 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'login' ? 'bg-[#070B19] text-[#FAF8F3]' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'signup' ? 'bg-[#070B19] text-[#FAF8F3]' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ananya Rao"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#070B19]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#070B19]"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#070B19]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#070B19]"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Delivery Address</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="12th Main, Indiranagar"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#070B19]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Default Budget (₹)</label>
                    <input
                      type="number"
                      min={50}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#070B19]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Dietary Preference</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                  <label className="text-xs font-semibold text-slate-700">
                    Declared Allergens (Enforced Server-Side)
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {ALLERGEN_OPTIONS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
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
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#070B19] px-4 py-3 text-sm font-bold text-[#B9FF3B] transition hover:bg-[#101836] disabled:opacity-60"
            >
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign In to Twiggy Genie'
                  : 'Create Safety Profile & Continue'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
