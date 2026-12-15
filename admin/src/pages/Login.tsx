import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
import { Button, inputCls } from "../components/ui";

export default function Login() {
  const { admin, loading, signIn, signInWithGoogle, notice } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  if (admin) return <Navigate to="/" replace />;
  // While an existing or just-returned (Google) session is being checked with the backend. On Render's
  // free plan the first request after idling can take up to a minute while the server wakes up.
  if (loading) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-900 px-4">
        <div role="status" className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center shadow-2xl">
          <Loader2 className="size-6 animate-spin text-brand-700" />
          <p className="font-medium text-slate-900">Signing you in…</p>
          <p className="text-xs text-slate-500">If the server was idle this can take up to a minute.</p>
        </div>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      nav((loc.state as { from?: string } | null)?.from ?? "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setGoogleBusy(true);
    setError(null);
    try {
      await signInWithGoogle(); // navigates away on success
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed");
      setGoogleBusy(false);
    }
  };

  const forgot = async () => {
    if (!email.trim()) return setError("Enter your email first, then click “Forgot password”.");
    setError(null);
    const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    if (e) setError(e.message);
    else setInfo("If that email belongs to an account, a reset link is on its way.");
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-900 px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-10" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">CampCart Admin</h1>
            <p className="flex items-center gap-1 text-xs text-slate-500"><ShieldCheck className="size-3" /> Authorised staff only</p>
          </div>
        </div>
        <button type="button" onClick={google} disabled={googleBusy}
          className="flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
          <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
            <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
          </svg>
          {googleBusy ? "Redirecting to Google…" : "Continue with Google"}
        </button>
        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" /> or sign in with email <span className="h-px flex-1 bg-slate-200" />
        </div>
        <label className="block text-sm font-medium text-slate-700">Email
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">Password
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        {(error ?? notice) && <p role="alert" className="mt-3 text-sm text-red-600">{error ?? notice}</p>}
        {info && <p className="mt-3 text-sm text-emerald-700">{info}</p>}
        <Button type="submit" busy={busy} className="mt-6 w-full">Sign in</Button>
        <button type="button" onClick={forgot} className="mt-3 w-full text-center text-sm text-brand-700 hover:underline">Forgot password?</button>
      </form>
    </div>
  );
}
