import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchCurrentUser, fetchUsage } from '../services/api';
import { isSupabaseConfigured, supabase } from '../services/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [usage, setUsage] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [authError, setAuthError] = useState('');

  const accessToken = session?.access_token || null;

  const refreshUsage = useCallback(async (tokenOverride = undefined) => {
    const token = tokenOverride === undefined ? accessToken : tokenOverride;
    try {
      const snapshot = await fetchUsage(token);
      setUsage(snapshot);
      return snapshot;
    } catch {
      return null;
    }
  }, [accessToken]);

  const syncProfile = useCallback(async (nextSession) => {
    if (!nextSession?.access_token) {
      setUser(null);
      await refreshUsage(null);
      return;
    }
    try {
      const profile = await fetchCurrentUser(nextSession.access_token);
      setUser(profile);
      setAuthError('');
    } catch (err) {
      console.warn('Failed to sync profile:', err);
      setAuthError(err.message || 'Could not load user profile');
      setUser(null);
    } finally {
      await refreshUsage(nextSession.access_token);
    }
  }, [refreshUsage]);

  useEffect(() => {
    let active = true;

    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      refreshUsage(null);
      return () => {
        active = false;
      };
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const initialSession = data?.session || null;
      setSession(initialSession);
      await syncProfile(initialSession);
      if (active) setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      await syncProfile(nextSession);
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [syncProfile, refreshUsage]);

  const signInWithEmail = async (email, password) => {
    if (!supabase) throw new Error('Supabase Auth is not configured in frontend/.env.');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  const signUpWithEmail = async (email, password, displayName = '') => {
    if (!supabase) throw new Error('Supabase Auth is not configured in frontend/.env.');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: displayName ? { full_name: displayName } : undefined,
        emailRedirectTo: `${window.location.origin}/`,
      },
    });
    if (error) throw error;
    return data;
  };

  const signInWithOAuth = async (provider) => {
    if (!supabase) throw new Error('Supabase Auth is not configured in frontend/.env.');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    await refreshUsage(null);
  };

  const value = {
    supabaseConfigured: isSupabaseConfigured,
    session,
    accessToken,
    user,
    usage,
    setUsage,
    authLoading,
    authError,
    isAuthenticated: Boolean(user && accessToken),
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuth,
    signOut,
    refreshUsage,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
