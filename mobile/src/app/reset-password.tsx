import { useEffect, useState } from "react";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { completeAuthFromUrl } from "@/lib/oauth";
import { Button, InlineError, Input, Notice, Screen } from "@/components/ui";

/** Opened from the password-reset email (campcart://reset-password?code=… with PKCE). */
export default function ResetPassword() {
  const url = Linking.useURL();
  const [ready, setReady] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    if (/[?#&](code|access_token|error)=/.test(url)) {
      completeAuthFromUrl(url).then(() => setReady(true))
        .catch(() => setError("This reset link has expired or was opened on another device. Request a new one on this phone."));
    } else {
      supabase.auth.getSession().then(({ data }) => (data.session ? setReady(true) : setError("Open the reset link from your email on this phone.")));
    }
  }, [url]);

  const submit = async () => {
    if (pw.length < 8) return setError("Use at least 8 characters.");
    if (pw !== pw2) return setError("Passwords do not match.");
    setBusy(true);
    const { error: e } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (e) return setError(e.message);
    router.replace("/");
  };

  return (
    <Screen>
      {!ready && !error && <Notice tone="info">Checking your reset link…</Notice>}
      <InlineError message={error} />
      {ready && (
        <>
          <Input label="New password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" />
          <Input label="Confirm new password" value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" />
          <Button title="Save password" onPress={submit} busy={busy} />
        </>
      )}
    </Screen>
  );
}
