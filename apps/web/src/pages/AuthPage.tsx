import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { TwiggyLogo } from '../components/TwiggyLogo';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { preloadRoute } from '../lib/routePreload';
import { isGoogleAuthConfigured, supabase } from '../lib/supabase';
import type { DietType } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const DIET_OPTIONS: Array<{ value: DietType; label: string }> = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

interface PasswordRuleCheck {
  id: string;
  label: string;
  met: boolean;
}

function evaluatePasswordRules(pw: string): PasswordRuleCheck[] {
  return [
    { id: 'length', label: '6+ characters', met: pw.length >= 6 },
    { id: 'upper', label: '1 uppercase (A-Z)', met: /[A-Z]/.test(pw) },
    { id: 'number', label: '1 number (0-9)', met: /[0-9]/.test(pw) },
    { id: 'special', label: '1 special char (!@#$...)', met: /[^A-Za-z0-9\s]/.test(pw) },
  ];
}

export function AuthPage() {
  const { user, exchangingOAuth, login, signup, loginDemoUser } = useAuth();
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
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const passwordRules = evaluatePasswordRules(password);

  useEffect(() => {
    preloadRoute('/workspace');
    if (user) {
      navigate(redirectTo, { replace: true });
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const errDesc = params.get('error_description') || params.get('error');
    if (errDesc) {
      setError(errDesc);
    }
  }, [user, navigate, redirectTo]);

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!isGoogleAuthConfigured || !supabase) {
      setError(
        'Google Sign-In needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY configured, with the Google provider enabled in your Supabase Auth dashboard.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth`,
        },
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setSubmitting(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setSubmitting(false);
    }
  };

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup') {
      const unmet = passwordRules.filter((r) => !r.met);
      if (unmet.length > 0) {
        setError(
          `Password must have at least 6 characters, 1 uppercase letter, 1 number, and 1 special character (missing: ${unmet.map((r) => r.label).join(', ')}).`
        );
        return;
      }
    }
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
    <div className="flex min-h-[calc(100vh-72px)] w-full items-center px-4 py-12 sm:px-6 lg:px-10 xl:px-12">
      <div className="grid w-full gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-center lg:col-span-5">
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#E7F3EA] dark:bg-[#183824] px-3 py-1 text-xs font-semibold text-[#1E6F3D] dark:text-[#6EE79D]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Personalized Food Safety
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold text-[#152218] dark:text-[#ECF5EE]">
            Your Taste & Safety Profile
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#9BB5A4]">
            Save your dietary preference, allergies, delivery neighborhood, and budget once—Genie
            enforces them automatically on every recommendation and order.
          </p>

          <div className="mt-6 rounded-3xl bg-gradient-to-br from-[#1B5E34] via-[#216F3F] to-[#2C884E] p-6 text-white shadow-md">
            <div className="flex items-center gap-2 text-sm font-bold text-[#D8EFE0]">
              <Sparkles className="h-4 w-4" />
              Try Instant Demo Account
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#E7F3EA]">
              Jump straight in with a preconfigured Vegetarian, Peanut-Free profile in Bengaluru
              with a ₹300 meal budget.
            </p>
            <button
              type="button"
              onClick={handleQuickDemo}
              disabled={submitting}
              className="mt-4 w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#1E6F3D] transition hover:bg-[#E7F3EA] disabled:opacity-60"
            >
              Start Instant Demo
            </button>
          </div>
        </div>

        <div className="rounded-3xl border border-[#DDE8E0] bg-white p-6 text-[#152218] shadow-lg dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE] sm:p-8 lg:col-span-7">
          <div className="mb-5 flex items-center gap-3">
            <TwiggyLogo size={40} />
            <div>
              <h2 className="font-display text-2xl font-bold text-[#152218] dark:text-[#ECF5EE]">
                {mode === 'login' ? 'Welcome Back 👋' : 'Create Account'}
              </h2>
              <p className="mt-0.5 text-xs text-[#55685B] dark:text-[#9BB5A4]">
                {mode === 'login'
                  ? 'Sign in to your Twiggy Genie account'
                  : 'Create an account to start safe MCP food ordering'}
              </p>
            </div>
          </div>

          <div className="flex rounded-full bg-[#EEF6F0] dark:bg-[#0E1A12] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-[#1E6F3D] text-white shadow-xs dark:bg-[#238649]'
                  : 'text-slate-600 dark:text-[#9BB5A4]'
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
              className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
                mode === 'signup'
                  ? 'bg-[#1E6F3D] text-white shadow-xs dark:bg-[#238649]'
                  : 'text-slate-600 dark:text-[#9BB5A4]'
              }`}
            >
              Create Account
            </button>
          </div>

          {exchangingOAuth && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#C8E1CF] bg-[#EEF6F0] px-4 py-3 text-sm font-medium text-[#1E6F3D] dark:border-[#284231] dark:bg-[#183824] dark:text-[#6EE79D]">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>Completing Google Sign-In and opening your concierge dashboard...</span>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ananya Rao"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:focus:border-[#4ADE80]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:focus:border-[#4ADE80]"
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
                <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:focus:border-[#4ADE80]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">Password</label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'signup' ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'signup' ? '6+ chars, 1 A-Z, 1 0-9, 1 symbol' : 'Enter your password'
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:focus:border-[#4ADE80]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:text-[#7A9684] dark:hover:text-[#C8DDD0]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {mode === 'signup' && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {passwordRules.map((rule) => (
                      <div
                        key={rule.id}
                        className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                          rule.met
                            ? 'bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]'
                            : 'bg-slate-100 text-slate-600 dark:bg-[#182B1F] dark:text-[#9BB5A4]'
                        }`}
                      >
                        <Check
                          className={`h-3 w-3 shrink-0 ${
                            rule.met ? 'opacity-100' : 'opacity-30'
                          }`}
                        />
                        <span>{rule.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">Delivery Address</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="12th Main, Indiranagar"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:focus:border-[#4ADE80]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">Default Budget (₹)</label>
                    <input
                      type="number"
                      min={50}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:focus:border-[#4ADE80]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C8DDD0]">Dietary Preference</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#1E6F3D] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#16572F] disabled:opacity-60"
            >
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign In to Twiggy Genie'
                  : 'Create Safety Profile & Continue'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400 dark:text-[#7A9684]">
            <div className="h-px flex-1 bg-slate-200 dark:bg-[#233A2B]" />
            <span>or continue with Google</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-[#233A2B]" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#152218] shadow-xs transition hover:bg-slate-50 disabled:opacity-60 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </button>
        </div>
      </div>
    </div>
  );
}
