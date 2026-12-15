import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/services/api";

/** Loads data whenever `deps` change, and again (silently) when the screen regains focus so lists
 *  are fresh after navigating back.
 *
 *  `loading` is derived (no result yet for the current deps) rather than set at the start of a
 *  fetch, so effects never call setState synchronously; state only changes when a request settles. */
export function useApi<T>(load: () => Promise<T>, deps: unknown[], { refetchOnFocus = true } = {}) {
  const depsKey = JSON.stringify(deps);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });

  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [nonce, setNonce] = useState(0); // bumped by reload/refresh to fetch again with the same deps
  const seq = useRef(0);
  const loaded = useRef(false);
  const requestKey = `${depsKey}#${nonce}`;

  const fetchFor = useCallback(async (key: string) => {
    const mine = ++seq.current;
    try {
      const d = await loadRef.current();
      if (mine === seq.current) { setData(d); setError(null); loaded.current = true; }
    } catch (e) {
      if (mine === seq.current) setError(errorMessage(e));
    } finally {
      if (mine === seq.current) { setSettledKey(key); setRefreshing(false); }
    }
  }, []);

  useEffect(() => { void fetchFor(requestKey); }, [fetchFor, requestKey]);

  useFocusEffect(useCallback(() => {
    if (refetchOnFocus && loaded.current) void fetchFor(requestKey);
  }, [fetchFor, requestKey, refetchOnFocus]));

  return {
    data, setData, error, refreshing,
    loading: settledKey !== requestKey,
    reload: () => { setError(null); setNonce((n) => n + 1); },
    refresh: () => { setRefreshing(true); setNonce((n) => n + 1); },
  };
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
