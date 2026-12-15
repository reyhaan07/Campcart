import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const configError = !url || !key ? "Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY" : null;

// Only the publishable key ever reaches the browser. The service-role key is never used in this app.
export const supabase = createClient(url ?? "http://invalid.local", key ?? "missing", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Private files (seller ID documents, complaint evidence) are opened through short-lived signed URLs
 *  created with the admin's own session; storage RLS lets only admins (and the owner) do this. */
export async function signedUrl(bucket: string, path: string, seconds = 120): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds);
  if (error || !data) throw new Error(error?.message ?? "Could not open file");
  return data.signedUrl;
}
