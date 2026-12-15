import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/config";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";

const url = SUPABASE_URL;
const key = SUPABASE_PUBLISHABLE_KEY;
export const configError = !url || !key ? "Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" : null;

/** Session tokens live in the OS keychain/keystore, never in plain AsyncStorage.
 *  SecureStore values are limited to ~2 KB, so long values are split across numbered keys. */
const CHUNK = 1800;
const safe = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, "_");

const secureStorage = {
  async getItem(k: string): Promise<string | null> {
    const n = await SecureStore.getItemAsync(`${safe(k)}__n`);
    if (n == null) return null;
    const parts: string[] = [];
    for (let i = 0; i < Number(n); i++) {
      const p = await SecureStore.getItemAsync(`${safe(k)}__${i}`);
      if (p == null) return null;
      parts.push(p);
    }
    return parts.join("");
  },
  async setItem(k: string, value: string): Promise<void> {
    await secureStorage.removeItem(k);
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${safe(k)}__${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${safe(k)}__n`, String(count));
  },
  async removeItem(k: string): Promise<void> {
    const n = await SecureStore.getItemAsync(`${safe(k)}__n`);
    for (let i = 0; i < Number(n ?? 0); i++) await SecureStore.deleteItemAsync(`${safe(k)}__${i}`);
    await SecureStore.deleteItemAsync(`${safe(k)}__n`);
  },
};

export const supabase = createClient(url ?? "http://invalid.local", key ?? "missing", {
  auth: {
    storage: Platform.OS === "web" ? undefined : secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // PKCE: redirects (Google, password reset, email confirmation) carry a one-time code that only
    // this device can exchange, instead of putting tokens in the URL.
    flowType: "pkce",
  },
});

// Refresh tokens only while the app is in the foreground (Supabase's React Native guidance).
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (s) => (s === "active" ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh()));
}

export const publicImage = (bucket: string, path: string) => supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
