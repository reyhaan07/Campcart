import { useEffect } from "react";
import { router, useSegments } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";

// Screens a signed-in user may see before their profile is complete.
const OPEN = new Set(["(auth)", "complete-profile", "legal", "auth", "reset-password"]);

/** A mobile number (and accepting the terms) is compulsory: any signed-in screen sends an incomplete
 * profile to "Your details" first, including screens opened from a link or notification. */
export function ProfileGate() {
  const { ready, session, me } = useAuth();
  const segments = useSegments();
  const first = segments[0] ?? "";
  const incomplete = !!me && (!(me.phone ?? "").trim() || !me.accepted_terms_at);
  useEffect(() => {
    if (ready && session && incomplete && !OPEN.has(first)) router.replace("/complete-profile");
  }, [ready, session, incomplete, first]);
  return null;
}
