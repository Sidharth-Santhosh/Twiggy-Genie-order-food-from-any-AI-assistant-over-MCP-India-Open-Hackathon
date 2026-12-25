import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshCart = useCallback(async () => {
    if (!getStoredToken()) {
      setCart(null);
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
      setLoading(false);
      return;
    }
    try {
      const res = await api.getProfile();
      setUser(res.user);
      await refreshCart();
    } catch {
      setStoredToken(null);
      setUser(null);
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, [refreshCart]);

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
    const res = await api.signup(data);
    setStoredToken(res.token);
    setUser(res.user);
    await refreshCart();
  };

  const loginDemoUser = async () => {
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
