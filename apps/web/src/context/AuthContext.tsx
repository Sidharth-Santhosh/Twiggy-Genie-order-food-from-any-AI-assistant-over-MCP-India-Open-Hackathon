import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError, getStoredToken, setStoredToken } from '../lib/api';
import {
  clearAllUserCaches,
  clearSafetyDependentCaches,
  prefetchAuthenticatedTabs,
  resetPrefetchedUsers,
} from '../lib/cache';
import { supabase } from '../lib/supabase';
import type { CartView, DietType, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  cart: CartView | null;
  loading: boolean;
  exchangingOAuth: boolean;
  refreshProfile: () => Promise<void>;
  refreshCart: () => Promise<void>;
  setCartDirect: (cart: CartView | null) => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (data: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: DietType;
    allergens: string[];
    default_budget: number | null;
  }) => Promise<void>;
  logout: () => Promise<void>;
  loginDemoUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const USER_CACHE_KEY = 'twiggy_cached_user_v1';
const CART_CACHE_KEY = 'twiggy_cached_cart_v1';

function hasOAuthCallbackInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash;
  const search = window.location.search;
  return (
    hash.includes('access_token=') ||
    hash.includes('refresh_token=') ||
    search.includes('code=')
  );
}

let inFlightSupabaseExchange: Promise<Awaited<ReturnType<typeof api.exchangeSupabaseToken>>> | null = null;

function exchangeSupabaseOnce(accessToken: string) {
  if (!inFlightSupabaseExchange) {
    inFlightSupabaseExchange = api.exchangeSupabaseToken(accessToken).finally(() => {
      inFlightSupabaseExchange = null;
    });
  }
  return inFlightSupabaseExchange;
}

function readCachedJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCachedJson(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const hasToken = Boolean(getStoredToken());
  const cachedUser = hasToken ? readCachedJson<UserProfile>(USER_CACHE_KEY) : null;
  const cachedCart = hasToken ? readCachedJson<CartView>(CART_CACHE_KEY) : null;

  const [user, setUser] = useState<UserProfile | null>(cachedUser);
  const [cart, setCart] = useState<CartView | null>(cachedCart);
  const [loading, setLoading] = useState(hasToken && !cachedUser);
  const [exchangingOAuth, setExchangingOAuth] = useState(
    !hasToken && Boolean(supabase) && hasOAuthCallbackInUrl()
  );

  useEffect(() => {
    if (!loading) {
      writeCachedJson(USER_CACHE_KEY, user);
    }
  }, [user, loading]);

  useEffect(() => {
    if (!loading) {
      writeCachedJson(CART_CACHE_KEY, cart);
    }
  }, [cart, loading]);

  useEffect(() => {
    if (!user || !getStoredToken()) return;
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => prefetchAuthenticatedTabs(user), { timeout: 600 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => prefetchAuthenticatedTabs(user), 300);
    return () => window.clearTimeout(timer);
  }, [user]);

  const refreshCart = useCallback(async () => {
    if (!getStoredToken()) {
      setCart(null);
      writeCachedJson(CART_CACHE_KEY, null);
      return;
    }
    try {
      const res = await api.getCart();
      setCart(res.cart);
    } catch {
      // ignore if logged out
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setCart(null);
      writeCachedJson(USER_CACHE_KEY, null);
      writeCachedJson(CART_CACHE_KEY, null);
      setLoading(false);
      return;
    }
    try {
      const [profileRes, cartRes] = await Promise.all([
        api.getProfile(),
        api.getCart().catch(() => null),
      ]);
      setUser(profileRes.user);
      clearSafetyDependentCaches(profileRes.user.id);
      if (cartRes) {
        setCart(cartRes.cart);
      }
    } catch (err) {
      // Only wipe cached credentials if the server explicitly rejects auth (401/403)
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setStoredToken(null);
        setUser(null);
        setCart(null);
        writeCachedJson(USER_CACHE_KEY, null);
        writeCachedJson(CART_CACHE_KEY, null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function completeSupabaseLogin(sbAccessToken: string) {
      setExchangingOAuth(true);
      try {
        const res = await exchangeSupabaseOnce(sbAccessToken);
        if (!active) return;
        setStoredToken(res.token);
        setUser(res.user);
        setLoading(false);
        void refreshCart();
      } finally {
        if (active) setExchangingOAuth(false);
      }
    }

    async function initSession() {
      // Check if returning from Google OAuth via Supabase
      if (supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          const sbAccessToken = data.session?.access_token;
          if (sbAccessToken && !getStoredToken()) {
            await completeSupabaseLogin(sbAccessToken);
            return;
          }
        } catch {
          if (active) setExchangingOAuth(false);
        }
      }
      if (active && !hasOAuthCallbackInUrl()) {
        setExchangingOAuth(false);
      }
      await refreshProfile();
    }

    void initSession();

    const sub = supabase?.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session?.access_token && !getStoredToken()) {
        try {
          await completeSupabaseLogin(session.access_token);
        } catch {
          // Handled on AuthPage
        }
      }
    });

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [refreshCart, refreshProfile]);

  const login = async (email: string, password: string) => {
    clearAllUserCaches();
    resetPrefetchedUsers();
    const res = await api.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
    void refreshCart();
  };

  const signup = async (data: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: DietType;
    allergens: string[];
    default_budget: number | null;
  }) => {
    clearAllUserCaches();
    resetPrefetchedUsers();
    const res = await api.signup(data);
    setStoredToken(res.token);
    setUser(res.user);
    void refreshCart();
  };

  const loginDemoUser = async () => {
    clearAllUserCaches();
    resetPrefetchedUsers();
    const res = await api.createEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300,
    });
    setStoredToken(res.token);
    setUser(res.profile);
    void refreshCart();
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    clearAllUserCaches();
    resetPrefetchedUsers();
    setStoredToken(null);
    setUser(null);
    setCart(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        cart,
        loading,
        exchangingOAuth,
        refreshProfile,
        refreshCart,
        setCartDirect: setCart,
        login,
        signup,
        logout,
        loginDemoUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
