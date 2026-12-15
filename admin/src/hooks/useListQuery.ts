import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Paged } from "../services/api";
import { useApi } from "./useApi";

/** A paginated, filterable list whose filters live in the URL (so links and the back button work). */
export function useListQuery<T>(path: string, filterKeys: string[]) {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1) || 1;
  const filters = Object.fromEntries(filterKeys.map((k) => [k, params.get(k) ?? ""]));
  const key = params.toString();

  const state = useApi(() => api.get<Paged<T>>(path, { ...filters, page, page_size: 20 }), [path, key]);

  const setFilter = useCallback((k: string, v: string) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (v) n.set(k, v); else n.delete(k);
      n.delete("page");
      return n;
    });
  }, [setParams]);

  const setPage = useCallback((pg: number) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set("page", String(pg));
      return n;
    });
  }, [setParams]);

  return { ...state, filters, setFilter, page, setPage };
}
