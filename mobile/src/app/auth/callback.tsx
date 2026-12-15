import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { completeAuthFromUrl } from "@/lib/oauth";
import { Button, InlineError, Loading, Screen } from "@/components/ui";

/** Landing route for campcart://auth/callback: email-confirmation links and any Google redirect
 *  that the OS hands to the app directly instead of back to the in-app browser. */
export default function AuthCallback() {
  const url = Linking.useURL();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (!url || handled.current) return;
    handled.current = true;
    completeAuthFromUrl(url)
      .then(() => router.replace("/"))
      .catch((e) => setError(e instanceof Error ? e.message : "Sign-in failed"));
  }, [url]);

  if (!error) return <Loading />;
  return (
    <Screen>
      <InlineError message={error} />
      <Button title="Back to login" onPress={() => router.replace("/login")} />
    </Screen>
  );
}
