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
  /** Why the last sign-in (e.g. returning from Google) was refused, shown on the login page. */
  notice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

function refusal(e: unknown, email?: string | null): string {
  if (e instanceof ApiError && e.status === 403) {
    return email ? `${email} does not have administrator access.` : "This account does not have administrator access.";
  }
  return e instanceof Error ? e.message : "Sign-in failed";
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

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
    // An OAuth provider reports a cancelled or failed sign-in in the URL it redirects back to.
    const params = new URLSearchParams(window.location.search + "&" + window.location.hash.slice(1));
    const oauthError = params.get("error_description") || params.get("error");
    if (oauthError) setNotice(oauthError.replace(/\+/g, " "));
    // getSession() also completes a Google sign-in when we land back here from the redirect.
    supabase.auth.getSession().then(({ data }) =>
      verify(data.session).catch((e) => setNotice(refusal(e, data.session?.user.email))).finally(() => setLoading(false)));
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setAdmin(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [signOut, verify]);

  const signIn = async (email: string, password: string) => {
    setNotice(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "Wrong email or password" : error.message);
    try {
      await verify(data.session);
    } catch (e) {
      throw new Error(refusal(e));
    }
  };

  /** Leaves the page for Google; Supabase redirects back to /login, where the session is verified above. */
  const signInWithGoogle = async () => {
    setNotice(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/login`, queryParams: { prompt: "select_account" } },
    });
    if (error) throw new Error(error.message);
  };

  return <AuthContext.Provider value={{ admin, loading, notice, signIn, signInWithGoogle, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
