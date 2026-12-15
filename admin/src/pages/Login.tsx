import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
import { Button, inputCls } from "../components/ui";

export default function Login() {
  const { admin, signIn } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (admin) return <Navigate to="/" replace />;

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
        <label className="block text-sm font-medium text-slate-700">Email
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">Password
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        {info && <p className="mt-3 text-sm text-emerald-700">{info}</p>}
        <Button type="submit" busy={busy} className="mt-6 w-full">Sign in</Button>
        <button type="button" onClick={forgot} className="mt-3 w-full text-center text-sm text-brand-700 hover:underline">Forgot password?</button>
      </form>
    </div>
  );
}
