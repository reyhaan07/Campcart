import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { completeAuthFromUrl } from "@/lib/oauth";
import { useAuth } from "@/contexts/AuthContext";
import { Button, InlineError, Loading, Screen } from "@/components/ui";

const GIVE_UP_MS = 20000;

/** Landing route for campcart://auth/callback: email-confirmation links and Google redirects that
 *  Android also delivers to the app as a deep link. Leaves as soon as a session exists, whichever
 *  path (this screen or the in-app browser result) finished the sign-in. */
export default function AuthCallback() {
  const url = Linking.useURL();
  const { session, ready } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  // Signed in (by this screen or by the browser-session path): go to the app.
  useEffect(() => {
    if (ready && session) router.replace("/");
  }, [ready, session]);

  useEffect(() => {
    if (!url || handled.current) return;
    handled.current = true;
    completeAuthFromUrl(url).catch((e) => setError(e instanceof Error ? e.message : "Sign-in failed"));
  }, [url]);

  // Never spin forever: if no session arrives, offer a way back.
  useEffect(() => {
    const t = setTimeout(() => setError((cur) => cur ?? "Sign-in didn't finish. Please try again."), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, []);

  if (session || !error) return <Loading full />;
  return (
    <Screen>
      <InlineError message={error} />
      <Button title="Back to login" onPress={() => router.replace("/login")} />
    </Screen>
  );
}
