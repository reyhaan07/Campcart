import { useState } from "react";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { Button, InlineError, Input, Muted, Notice, Screen } from "@/components/ui";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    if (!email.includes("@")) return setError("Enter the email you registered with.");
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: Linking.createURL("/reset-password") });
    setBusy(false);
    if (e) setError(e.message); else setSent(true);
  };

  return (
    <Screen>
      {sent ? <Notice tone="good">If an account exists for {email}, a reset link is on its way. Open it on this phone.</Notice> : (
        <>
          <Muted style={{ marginBottom: 16 }}>We'll email you a link to set a new password.</Muted>
          <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <InlineError message={error} />
          <Button title="Send reset link" onPress={submit} busy={busy} />
        </>
      )}
    </Screen>
  );
}
