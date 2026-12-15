import { useState } from "react";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Button, InlineError, Input, Screen } from "@/components/ui";

export default function ChangePassword() {
  const { me } = useAuth();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (pw.length < 8 || !/\d/.test(pw)) return setError("Use at least 8 characters including a number.");
    if (pw !== pw2) return setError("New passwords do not match.");
    if (!me) return;
    setBusy(true);
    // Re-check the current password before changing it, so an unlocked phone isn't enough.
    const check = await supabase.auth.signInWithPassword({ email: me.email, password: current });
    if (check.error) { setBusy(false); return setError("Your current password is wrong."); }
    const { error: e } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (e) return setError(e.message);
    router.back();
  };

  return (
    <Screen>
      <Input label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Input label="New password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" />
      <Input label="Confirm new password" value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" />
      <InlineError message={error} />
      <Button title="Change password" busy={busy} onPress={save} />
    </Screen>
  );
}
