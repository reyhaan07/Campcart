import { useEffect, useState } from "react";
import { router } from "expo-router";
import { api } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { Body, Button, Checkbox, H1, InlineError, Input, Loading, Muted, Screen } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import type { Me } from "@/types";

/** Accounts created with Google have no phone number or terms acceptance yet; collect them once. */
export default function CompleteProfile() {
  const { me, refreshMe, signOut } = useAuth();
  const act = useAction();
  const [name, setName] = useState(me?.full_name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [terms, setTerms] = useState(!!me?.accepted_terms_at);
  // Accounts first created by email and later linked to Google have no saved name; offer the Google name.
  useEffect(() => {
    if (me?.full_name) return;
    let live = true;
    void supabase.auth.getUser().then(({ data }) => {
      const meta = data.user?.user_metadata as { full_name?: string; name?: string } | undefined;
      const suggested = (meta?.full_name ?? meta?.name ?? "").trim();
      if (live && suggested) setName((cur) => cur || suggested.slice(0, 120));
    });
    return () => { live = false; };
  }, [me?.full_name]);
  if (!me) return <Loading />;

  const save = async () => {
    if (name.trim().length < 2) return act.setError("Enter your full name.");
    if (!/^\+?[0-9]{10,15}$/.test(phone.replace(/\s/g, ""))) return act.setError("Enter a 10-digit mobile number so sellers can reach you at pickup.");
    if (!terms) return act.setError("Accept the terms to continue.");
    const ok = await act.run(() => api.patch<Me>("/me", { full_name: name.trim(), phone: phone.replace(/\s/g, ""), accept_terms: true }));
    if (ok) { await refreshMe(); router.replace("/"); }
  };

  return (
    <Screen>
      <H1>Almost there</H1>
      <Muted style={{ marginBottom: 16 }}>Signed in as {me.email}. Add these once and you’re done.</Muted>
      <Input label="Full name" value={name} onChangeText={setName} autoComplete="name" />
      <Input label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" hint="Shared with a seller only for your orders" />
      <Checkbox checked={terms} onChange={setTerms}>
        <Body>I agree to the CampCart terms of use and privacy policy, and confirm I am a student or staff member of the campus.</Body>
      </Checkbox>
      <InlineError message={act.error} />
      <Button title="Continue" busy={act.busy} onPress={save} />
      <Button title="Use a different account" variant="ghost" onPress={() => void signOut()} style={{ marginTop: 8 }} />
    </Screen>
  );
}
