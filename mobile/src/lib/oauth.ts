import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { supabase } from "./supabase";

// Closes the in-app browser tab on web when the redirect comes back (no-op on iOS/Android).
WebBrowser.maybeCompleteAuthSession();

const codeExchanges = new Map<string, Promise<void>>();

/** Turns a redirect URL from Supabase into a session.
 *  PKCE flow: `?code=…` is exchanged for a session (tokens never travel in the URL).
 *  Older/implicit links: `#access_token=…&refresh_token=…` are set directly. */
export async function completeAuthFromUrl(url: string): Promise<void> {
  const parsed = new URL(url.replace(/^([a-z][a-z0-9+.-]*):\/\/\/?/i, "https://app/"));
  const query = parsed.searchParams;
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  const error = query.get("error_description") ?? hash.get("error_description") ?? query.get("error") ?? hash.get("error");
  if (error) throw new Error(error.replace(/\+/g, " "));

  const code = query.get("code");
  if (code) {
    // On Android the same redirect reaches us twice: as the result of the in-app browser session and
    // as a deep link that opens /auth/callback. A code can only be exchanged once, so share one exchange.
    let pending = codeExchanges.get(code);
    if (!pending) {
      pending = supabase.auth.exchangeCodeForSession(code).then(({ error: e }) => { if (e) throw new Error(e.message); });
      codeExchanges.set(code, pending);
    }
    return pending;
  }
  const access_token = hash.get("access_token");
  const refresh_token = hash.get("refresh_token");
  if (access_token && refresh_token) {
    const { error: e } = await supabase.auth.setSession({ access_token, refresh_token });
    if (e) throw new Error(e.message);
    return;
  }
  throw new Error("Sign-in link is incomplete or expired. Try again.");
}

/** Opens Google in a secure in-app browser and finishes sign-in when it redirects back.
 *  Returns false if the user closed the browser. */
export async function signInWithGoogle(): Promise<boolean> {
  if (Platform.OS === "web") {
    // Browser: a normal full-page redirect; Google comes back to /auth/callback, which exchanges the code.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) throw new Error(error.message);
    return true;
  }
  const redirectTo = Linking.createURL("auth/callback");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) throw new Error(error?.message ?? "Could not start Google sign-in");
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success") return false; // cancelled or dismissed
  await completeAuthFromUrl(result.url);
  return true;
}
