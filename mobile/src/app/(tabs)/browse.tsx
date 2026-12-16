import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, errorMessage } from "@/services/api";
import { ProductCard } from "@/components/ProductCard";
import { AnimatedIcon } from "@/components/AnimatedIcon";
import { Button, Chip, Empty, ErrorView, H2, Input, Muted, Backdrop } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import { toPaise } from "@/lib/format";
import type { Category, Paged, ProductCard as P } from "@/types";

const SORTS = [["newest", "Newest"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["popular", "Popular"], ["rating", "Top rated"]] as const;

export default function Browse() {
  const params = useLocalSearchParams<{ category_id?: string; sort?: string; on_offer?: string }>();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(params.category_id ?? "");
  const [sort, setSort] = useState<string>(params.sort ?? "newest");
  const [onOffer, setOnOffer] = useState(!!params.on_offer);
  const [inStock, setInStock] = useState(false);
  const [minP, setMinP] = useState("");
  const [maxP, setMaxP] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cats, setCats] = useState<Category[]>([]);
  const [items, setItems] = useState<P[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);
  const { width } = useWindowDimensions();
  const cardW = (width - S.lg * 2 - S.md) / 2;

  // Links such as "See all offers" open this tab with filters in the URL. Apply them when they change,
  // during render (React's pattern for adjusting state to new props) rather than in an effect.
  const paramKey = `${params.category_id ?? ""}|${params.sort ?? ""}|${params.on_offer ?? ""}`;
  const [seenParamKey, setSeenParamKey] = useState(paramKey);
  if (paramKey !== seenParamKey) {
    setSeenParamKey(paramKey);
    if (params.category_id) setCategory(params.category_id);
    if (params.sort) setSort(params.sort);
    if (params.on_offer) setOnOffer(true);
  }
  useEffect(() => { api.get<Category[]>("/catalog/categories").then(setCats).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 350); return () => clearTimeout(t); }, [q]);

  // Pure request (no state changes); callers apply the result in promise callbacks.
  const fetchPage = useCallback((pg: number) => api.get<Paged<P>>("/catalog/products", {
    q: query || undefined, category_id: category || undefined, sort: query && sort === "newest" ? "relevance" : sort,
    on_offer: onOffer || undefined, in_stock: inStock || undefined,
    min_price_paise: toPaise(minP) ?? undefined, max_price_paise: toPaise(maxP) ?? undefined, page: pg, page_size: 20,
  }), [query, category, sort, onOffer, inStock, minP, maxP]);

  const requestKey = JSON.stringify([query, category, sort, onOffer, inStock, minP, maxP, retry]);
  useEffect(() => {
    const mine = ++seq.current;
    fetchPage(1)
      .then((r) => {
        if (mine !== seq.current) return;
        setItems(r.items); setPage(r.page); setPages(r.pages); setTotal(r.total); setError(null);
      })
      .catch((e) => { if (mine === seq.current) setError(errorMessage(e)); })
      .finally(() => { if (mine === seq.current) setLoadedKey(requestKey); });
  }, [fetchPage, requestKey]);
  const loading = loadedKey !== requestKey; // first page for the current filters not back yet
  const loadMore = () => {
    if (loading || loadingMore || page >= pages) return;
    setLoadingMore(true);
    const mine = seq.current; // a filter change while this loads makes the result stale
    fetchPage(page + 1)
      .then((r) => {
        if (mine !== seq.current) return;
        setItems((prev) => [...prev, ...r.items]); setPage(r.page); setPages(r.pages); setTotal(r.total);
      })
      .catch((e) => { if (mine === seq.current) setError(errorMessage(e)); })
      .finally(() => setLoadingMore(false));
  };

  const activeFilters = [onOffer, inStock, !!minP, !!maxP, sort !== "newest"].filter(Boolean).length;

  return (
    <Backdrop>
      <View style={{ padding: S.lg, paddingBottom: S.sm, gap: S.sm }}>
        <View style={{ flexDirection: "row", gap: S.sm }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: C.card, borderRadius: R.md, borderWidth: 1, borderColor: C.border, paddingHorizontal: S.md }}>
            <Ionicons name="search" size={18} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search products" placeholderTextColor={C.faint} returnKeyType="search"
              accessibilityLabel="Search products" style={{ flex: 1, paddingVertical: 11, paddingHorizontal: S.sm, fontSize: 15, color: C.text }} />
            {q ? <Pressable onPress={() => setQ("")} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}
          </View>
          <Pressable onPress={() => setFiltersOpen(true)} accessibilityLabel="Filters and sort"
            style={{ backgroundColor: activeFilters ? C.brand : C.card, borderRadius: R.md, borderWidth: 1, borderColor: activeFilters ? C.brand : C.border, paddingHorizontal: S.md, justifyContent: "center" }}>
            <Ionicons name="options-outline" size={20} color={activeFilters ? C.onBrand : C.text} />
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm }}>
          <Chip label="All" active={!category} onPress={() => setCategory("")} />
          {cats.map((c) => <Chip key={c.id} label={c.name} active={category === c.id} onPress={() => setCategory(c.id)} />)}
        </ScrollView>
        {!error && <Muted>{loading ? "Searching…" : `${total} product${total === 1 ? "" : "s"}`}</Muted>}
      </View>
      {error ? <ErrorView message={error} onRetry={() => setRetry((n) => n + 1)} /> : (
        <FlatList data={items} keyExtractor={(p) => p.id} numColumns={2}
          columnWrapperStyle={{ gap: S.md }} contentContainerStyle={{ paddingHorizontal: S.lg, gap: S.md, paddingBottom: 40 }}
          renderItem={({ item }) => <ProductCard p={item} width={cardW} />}
          onEndReachedThreshold={0.4} onEndReached={loadMore}
          ListFooterComponent={loadingMore ? <AnimatedIcon name="loading" size={32} style={{ margin: S.lg, alignSelf: "center" }} label="Loading more" /> : undefined}
          ListEmptyComponent={loading ? <AnimatedIcon name="loading" size={48} style={{ marginTop: 40, alignSelf: "center" }} label="Loading" /> : <Empty icon="search-outline" title="Nothing found" text="Try another word or remove some filters." />}
          refreshing={false} onRefresh={() => setRetry((n) => n + 1)} />
      )}

      <Modal visible={filtersOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFiltersOpen(false)}>
        <ScrollView contentContainerStyle={{ padding: S.lg }}>
          <H2>Sort by</H2>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm }}>
            {SORTS.map(([k, l]) => <Chip key={k} label={l} active={sort === k} onPress={() => setSort(k)} />)}
          </View>
          <H2>Price (₹)</H2>
          <View style={{ flexDirection: "row", gap: S.md }}>
            <View style={{ flex: 1 }}><Input label="Min" value={minP} onChangeText={setMinP} keyboardType="decimal-pad" /></View>
            <View style={{ flex: 1 }}><Input label="Max" value={maxP} onChangeText={setMaxP} keyboardType="decimal-pad" /></View>
          </View>
          <H2>Show</H2>
          <View style={{ flexDirection: "row", gap: S.sm }}>
            <Chip label="On offer" active={onOffer} onPress={() => setOnOffer(!onOffer)} />
            <Chip label="In stock only" active={inStock} onPress={() => setInStock(!inStock)} />
          </View>
          <View style={{ flexDirection: "row", gap: S.md, marginTop: S.xl }}>
            <Button style={{ flex: 1 }} variant="secondary" title="Clear" onPress={() => { setSort("newest"); setMinP(""); setMaxP(""); setOnOffer(false); setInStock(false); }} />
            <Button style={{ flex: 1 }} title="Show results" onPress={() => setFiltersOpen(false)} />
          </View>
          <Text style={{ height: 40 }} />
        </ScrollView>
      </Modal>
    </Backdrop>
  );
}
