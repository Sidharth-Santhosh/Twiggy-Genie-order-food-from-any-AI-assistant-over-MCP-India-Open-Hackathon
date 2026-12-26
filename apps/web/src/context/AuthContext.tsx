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
    if (user && getStoredToken()) {
      prefetchAuthenticatedTabs(user);
    }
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

    async function initSession() {
      // Check if returning from Google OAuth via Supabase
      if (supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          const sbAccessToken = data.session?.access_token;
          if (sbAccessToken && !getStoredToken()) {
            const res = await api.exchangeSupabaseToken(sbAccessToken);
            if (!active) return;
            setStoredToken(res.token);
            setUser(res.user);
            await refreshCart();
            setLoading(false);
            return;
          }
        } catch {
          // Fall back to standard token check
        }
      }
      await refreshProfile();
    }

    void initSession();

    const sub = supabase?.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session?.access_token && !getStoredToken()) {
        try {
          const res = await api.exchangeSupabaseToken(session.access_token);
          if (!active) return;
          setStoredToken(res.token);
          setUser(res.user);
          await refreshCart();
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
    await refreshCart();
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
    await refreshCart();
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
    await refreshCart();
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
