import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { api, ApiError, setUnauthorizedHandler } from "../services/api";

interface Admin {
  id: string;
  email: string | null;
  full_name: string;
}

interface AuthState {
  admin: Admin | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [loading, setLoading] = useState(true);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setAdmin(null);
  }, []);

  // The backend decides who is an admin. A valid Supabase login alone is not enough.
  const verify = useCallback(async (session: Session | null) => {
    if (!session) {
      setAdmin(null);
      return;
    }
    try {
      setAdmin(await api.post<Admin>("/admin/session"));
    } catch (e) {
      await supabase.auth.signOut();
      setAdmin(null);
      throw e;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    supabase.auth.getSession().then(({ data }) => verify(data.session).catch(() => {}).finally(() => setLoading(false)));
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setAdmin(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [signOut, verify]);

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "Wrong email or password" : error.message);
    try {
      await verify(data.session);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) throw new Error("This account does not have administrator access.");
      throw e;
    }
  };

  return <AuthContext.Provider value={{ admin, loading, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
