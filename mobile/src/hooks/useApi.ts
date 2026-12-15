import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/services/api";

/** Loads data when the screen gains focus (so lists are fresh after navigating back). */
export function useApi<T>(load: () => Promise<T>, deps: unknown[], { refetchOnFocus = true } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const loaded = useRef(false);

  const run = useCallback(async (mode: "load" | "refresh" | "silent") => {
    const mine = ++seq.current;
    if (mode === "load") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    setError(null);
    try {
      const d = await load();
      if (mine === seq.current) { setData(d); loaded.current = true; }
    } catch (e) {
      if (mine === seq.current) setError(errorMessage(e));
    } finally {
      if (mine === seq.current) { setLoading(false); setRefreshing(false); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { void run("load"); }, [run]);
  useFocusEffect(useCallback(() => {
    if (refetchOnFocus && loaded.current) void run("silent");
  }, [run, refetchOnFocus]));

  return { data, setData, error, loading, refreshing, reload: () => run("load"), refresh: () => run("refresh") };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try { return await fn(); }
    catch (e) { setError(errorMessage(e)); return undefined; }
    finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}
