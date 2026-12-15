/**
 * Runtime configuration. Every value here is public (it ships inside the app bundle anyway):
 * the Supabase project URL, its *publishable* key, and the API base URL. Defaults point at the
 * live CampCart project so the app runs with no .env file; set EXPO_PUBLIC_* in `.env` to
 * override (e.g. a local backend at http://<your-LAN-IP>:8000).
 * Never put the Supabase service-role / secret key here or in any EXPO_PUBLIC_ variable.
 */
const env = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

export const SUPABASE_URL = env(process.env.EXPO_PUBLIC_SUPABASE_URL) ?? "https://ptzjfymlhixeizixruvn.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  env(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ?? "sb_publishable_erQE9iT7okw9EgBXWD6eiw_jiyRLxZ1";
export const API_URL = (env(process.env.EXPO_PUBLIC_API_URL) ?? "https://campcart-api.onrender.com").replace(/\/$/, "");
