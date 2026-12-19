// The Earth background video is removed whenever a screen changes. The browser then rejects the
// video's pending play() with an AbortError ("interrupted because the media was removed"). That is
// expected, harmless, and happens inside expo-video, so stop it surfacing as an uncaught error.
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { name?: string; message?: string } | undefined;
    if (r?.name === "AbortError" && /play\(\)/.test(r.message ?? "")) e.preventDefault();
  });
}
export {};
