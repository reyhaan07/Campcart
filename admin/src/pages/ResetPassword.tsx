import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { Button, inputCls } from "../components/ui";

/** Landing page for the password-reset email link. Supabase puts a recovery session in the URL. */
export default function ResetPassword() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
    if (pw !== pw2) return setMsg({ ok: false, text: "Passwords do not match." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    await supabase.auth.signOut();
    setMsg({ ok: true, text: "Password updated. Sign in with your new password." });
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-900 px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <h1 className="mb-4 text-lg font-semibold">Set a new password</h1>
        <label className="block text-sm font-medium text-slate-700">New password
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">Confirm password
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
        <Button type="submit" busy={busy} className="mt-6 w-full">Update password</Button>
        <Link to="/login" className="mt-3 block text-center text-sm text-brand-700 hover:underline">Back to sign in</Link>
      </form>
    </div>
  );
}
