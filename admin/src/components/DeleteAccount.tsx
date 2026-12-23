import { useEffect, useState } from "react";
import { api } from "../services/api";
import { supabase } from "../lib/supabase";
import { Button, Modal, inputCls } from "./ui";

type Files = Record<string, string[]>;

/** Removes a deleted account's files with the admin's own session. Storage lets admins delete only the
 *  files of accounts that are already deleted, so this runs after the server has deleted the account.
 *  Returns how many files could not be removed (a file that was never uploaded counts as removed). */
export async function removeAccountFiles(files: Files): Promise<number> {
  let failed = 0;
  for (const [bucket, paths] of Object.entries(files)) {
    if (!paths.length) continue;
    const { error } = await supabase.storage.from(bucket).remove(paths);
    if (error) failed += paths.length;
  }
  return failed;
}

/** Deletes an account at the person's request (Privacy Policy: "Delete your account"). */
export function DeleteAccountDialog({ open, userId, name, onClose, onDeleted }: {
  open: boolean; userId: string; name: string; onClose: () => void; onDeleted: () => void;
}) {
  const [blockers, setBlockers] = useState<string[] | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [leftover, setLeftover] = useState<Files | null>(null);   // files still to remove after the account is deleted

  useEffect(() => {
    if (!open) return;
    setBlockers(null); setTyped(""); setErr(null); setLeftover(null);
    api.get<{ blockers: string[] }>(`/admin/users/${userId}/deletion-check`)
      .then((r) => setBlockers(r.blockers))
      .catch((e) => setErr(e instanceof Error ? e.message : "Couldn't check this account"));
  }, [open, userId]);

  const finishFiles = async (files: Files) => {
    const failed = await removeAccountFiles(files);
    if (failed) { setLeftover(files); setErr(`The account is deleted, but ${failed} file${failed === 1 ? "" : "s"} couldn't be removed from storage. Try again.`); }
    else { onClose(); onDeleted(); }
  };

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      if (leftover) await finishFiles(leftover);
      else await finishFiles((await api.post<{ deleted: boolean; files: Files }>(`/admin/users/${userId}/delete-account`)).files);
    } catch (e) { setErr(e instanceof Error ? e.message : "Delete failed"); }
    setBusy(false);
  };

  const ready = blockers !== null && blockers.length === 0 && (leftover !== null || typed.trim().toUpperCase() === "DELETE");
  return (
    <Modal open={open} title="Delete this account?" onClose={() => { if (leftover) onDeleted(); onClose(); }} footer={<>
      <Button variant="secondary" onClick={() => { if (leftover) onDeleted(); onClose(); }}>{leftover ? "Close" : "Cancel"}</Button>
      <Button variant="danger" busy={busy} disabled={!ready} onClick={submit}>{leftover ? "Retry removing files" : "Delete account"}</Button>
    </>}>
      <p className="text-sm text-slate-600">
        Use this when <strong>{name}</strong> asks for their account to be deleted. It can't be undone.
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
        <li>Deleted: name, email, mobile number, profile photo, cart, wishlist, notifications and sign-in.</li>
        <li>For sellers: the store details, payout UPI ID, college ID photo and product photos; products leave the shop.</li>
        <li>Kept, without their name or contact details: orders, payments, settlements and complaints.</li>
      </ul>
      {blockers === null && !err && <p className="mt-4 text-sm text-slate-500">Checking the account…</p>}
      {blockers && blockers.length > 0 && (
        <div role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-600/20">
          <div className="font-medium">Not yet:</div>
          <ul className="mt-1 list-disc pl-5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      {blockers && blockers.length === 0 && !leftover && (
        <label className="mt-4 block text-sm font-medium text-slate-700">Type DELETE to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} className={inputCls + " mt-1 w-full"} autoFocus aria-label="Type DELETE to confirm" />
        </label>
      )}
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
    </Modal>
  );
}
