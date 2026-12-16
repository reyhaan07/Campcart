import { useEffect, useState } from "react";
import { alert } from "@/lib/alert";
import { Pressable, ScrollView, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api, errorMessage } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { pickImages, uploadToBucket } from "@/lib/upload";
import { fromPaise, toPaise, when, label } from "@/lib/format";
import { Badge, Button, Card, Celebrate, Chip, ErrorView, H2, InlineError, Input, Loading, Muted, Notice, Screen } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import type { Category, SellerProduct } from "@/types";

interface Img { path: string; uri: string }

const EDITABLE = ["draft", "rejected", "approved", "inactive"];

/** Create or edit a listing. Drafts are saved first, then submitted for admin approval. */
export default function ProductForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { me } = useAuth();
  const act = useAction();
  const [product, setProduct] = useState<SellerProduct | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [discount, setDiscount] = useState("");
  const [stock, setStock] = useState("1");
  const [attrs, setAttrs] = useState<{ name: string; value: string }[]>([]);
  const [images, setImages] = useState<Img[]>([]);
  const [uploading, setUploading] = useState(false);

  const fill = (p: SellerProduct) => {
    setProduct(p); setName(p.name); setDescription(p.description); setCategory(p.category_id);
    setPrice(fromPaise(p.price_paise)); setDiscount(fromPaise(p.discount_price_paise)); setStock(String(p.stock));
    setAttrs(p.attributes); setImages(p.images.map((i) => ({ path: i.path, uri: i.url ?? "" })));
  };

  useEffect(() => {
    api.get<Category[]>("/catalog/categories").then(setCats).catch((e) => setLoadError(errorMessage(e)));
    if (id) api.get<SellerProduct>(`/seller/products/${id}`).then(fill).catch((e) => setLoadError(errorMessage(e)));
  }, [id]);

  if (loadError) return <ErrorView message={loadError} onRetry={() => router.replace({ pathname: "/seller/product-form", params: id ? { id } : {} })} />;
  if (id && !product) return <Loading />;

  const status = product?.status ?? "draft";
  const editable = !product || EDITABLE.includes(status);

  const addPhotos = async () => {
    if (!me) return;
    setUploading(true);
    act.setError(null);
    try {
      const picked = await pickImages(6 - images.length);
      for (const f of picked) {
        const path = await uploadToBucket("product-images", me.id, f);
        setImages((cur) => [...cur, { path, uri: f.uri }]);
      }
    } catch (e) { act.setError(errorMessage(e)); }
    finally { setUploading(false); }
  };

  const body = () => {
    const p = toPaise(price);
    const d = discount.trim() ? toPaise(discount) : null;
    const s = Number(stock);
    if (name.trim().length < 2) throw new Error("Enter a product name.");
    if (!category) throw new Error("Choose a category.");
    if (!p) throw new Error("Enter a valid price, e.g. 250 or 249.50.");
    if (discount.trim() && (!d || d >= p)) throw new Error("Offer price must be lower than the price.");
    if (!Number.isInteger(s) || s < 0) throw new Error("Stock must be a whole number.");
    const a = attrs.filter((x) => x.name.trim() && x.value.trim()).map((x) => ({ name: x.name.trim(), value: x.value.trim() }));
    return { name: name.trim(), description: description.trim(), category_id: category, price_paise: p, stock: s, attributes: a,
      image_paths: images.map((i) => i.path), discount: d };
  };

  const save = async (submitAfter: boolean) => {
    let b;
    try { b = body(); } catch (e) { return act.setError(errorMessage(e)); }
    const { discount: d, ...rest } = b;
    const saved = await act.run(async () => {
      const p = product
        ? await api.patch<SellerProduct>(`/seller/products/${product.id}`, { ...rest, ...(d ? { discount_price_paise: d } : { clear_discount: true }) })
        : await api.post<SellerProduct>("/seller/products", { ...rest, discount_price_paise: d });
      return submitAfter && (p.status === "draft" || p.status === "rejected") ? api.post<SellerProduct>(`/seller/products/${p.id}/submit`) : p;
    });
    if (!saved) return;
    fill(saved);
    if (!product) router.setParams({ id: saved.id });
    alert(saved.status === "submitted" ? "Sent for approval" : "Saved",
      saved.status === "submitted" ? "An admin will review it. You'll be notified." : saved.status === "draft" && product?.status === "approved" ? "Your edits need re-approval before the product is live again. Submit it when ready." : "");
  };

  const simple = (path: string, msg: string) => act.run(async () => { fill(await api.post<SellerProduct>(`/seller/products/${product!.id}/${path}`)); alert(msg); });

  return (
    <Screen footer={editable ? (
      <View style={{ flexDirection: "row", gap: S.md }}>
        <Button style={{ flex: 1 }} variant="secondary" title="Save" busy={act.busy && !uploading} disabled={uploading} onPress={() => save(false)} />
        {(status === "draft" || status === "rejected") && <Button style={{ flex: 1 }} title="Submit for approval" disabled={act.busy || uploading} onPress={() => save(true)} />}
      </View>) : undefined}>
      <Stack.Screen options={{ title: product ? "Edit product" : "New product" }} />
      {product && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm, marginBottom: S.md }}>
          <Badge status={status} /><Muted>{product.reviewed_at ? `Reviewed ${when(product.reviewed_at)}` : product.submitted_at ? `Submitted ${when(product.submitted_at)}` : "Not submitted yet"}</Muted>
        </View>
      )}
      {status === "rejected" && <Notice tone="danger">Rejected: {product?.rejection_reason}{product?.required_corrections ? `\nWhat to fix: ${product.required_corrections}` : ""}</Notice>}
      {(status === "submitted" || status === "under_review") && <Celebrate anim="upload-done" title="Sent for approval">An admin is reviewing this product. You can edit it after the decision.</Celebrate>}
      {status === "suspended" && <Notice tone="danger">An admin suspended this listing: {product?.rejection_reason}. Contact support if you think this is wrong.</Notice>}
      {status === "approved" && <Notice tone="good">Live. Price and stock changes apply immediately; changing photos, name, description or category sends it for re-approval.</Notice>}

      <H2>Photos ({images.length}/6)</H2>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm }}>
        {images.map((img, i) => (
          <View key={img.path}>
            <Image source={{ uri: img.uri }} style={{ width: 92, height: 92, borderRadius: R.md, backgroundColor: C.surface }} />
            {i === 0 && <View style={{ position: "absolute", left: 4, bottom: 4, backgroundColor: "rgba(0,0,0,.6)", borderRadius: 4, paddingHorizontal: 4 }}><Text style={{ color: "#fff", fontSize: 10 }}>Cover</Text></View>}
            {editable && <Pressable accessibilityLabel="Remove photo" onPress={() => setImages(images.filter((x) => x.path !== img.path))}
              style={{ position: "absolute", right: -6, top: -6, backgroundColor: C.card, borderRadius: 12 }}><Ionicons name="close-circle" size={24} color={C.danger} /></Pressable>}
          </View>
        ))}
        {editable && images.length < 6 && (
          <Pressable onPress={addPhotos} disabled={uploading} accessibilityLabel="Add photos"
            style={{ width: 92, height: 92, borderRadius: R.md, borderWidth: 1, borderStyle: "dashed", borderColor: C.border, alignItems: "center", justifyContent: "center", backgroundColor: C.card }}>
            <Ionicons name={uploading ? "cloud-upload-outline" : "camera-outline"} size={26} color={C.muted} />
            <Text style={{ fontSize: 12, color: C.muted }}>{uploading ? "Uploading…" : "Add"}</Text>
          </Pressable>
        )}
      </ScrollView>

      <H2>Details</H2>
      <Input label="Name" value={name} onChangeText={setName} editable={editable} maxLength={120} />
      <Input label="Description" value={description} onChangeText={setDescription} editable={editable} multiline maxLength={4000} hint="Condition, edition, what's included…" />
      <Text style={{ color: C.text, fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Category</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm, marginBottom: S.md }}>
        {cats.map((c) => <Chip key={c.id} label={c.name} active={category === c.id} onPress={() => editable && setCategory(c.id)} />)}
        {!cats.length && <Muted>No categories yet. An admin needs to create them first.</Muted>}
      </View>
      <View style={{ flexDirection: "row", gap: S.md }}>
        <View style={{ flex: 1 }}><Input label="Price (₹)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" editable={editable} /></View>
        <View style={{ flex: 1 }}><Input label="Offer price (₹)" value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" editable={editable} hint="Optional" /></View>
      </View>
      <Input label="Stock" value={stock} onChangeText={setStock} keyboardType="number-pad" editable={editable} />

      <H2 right={editable && attrs.length < 15 ? <Pressable onPress={() => setAttrs([...attrs, { name: "", value: "" }])}><Text style={{ color: C.brand, fontWeight: "600" }}>+ Add</Text></Pressable> : undefined}>Attributes</H2>
      {!attrs.length && <Muted>Optional, e.g. Condition: Like new, Author: H.C. Verma.</Muted>}
      {attrs.map((a, i) => (
        <View key={i} style={{ flexDirection: "row", gap: S.sm, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}><Input label="Name" value={a.name} editable={editable} onChangeText={(v) => setAttrs(attrs.map((x, j) => (j === i ? { ...x, name: v } : x)))} maxLength={40} /></View>
          <View style={{ flex: 1.4 }}><Input label="Value" value={a.value} editable={editable} onChangeText={(v) => setAttrs(attrs.map((x, j) => (j === i ? { ...x, value: v } : x)))} maxLength={200} /></View>
          {editable && <Pressable accessibilityLabel="Remove attribute" onPress={() => setAttrs(attrs.filter((_, j) => j !== i))} style={{ paddingTop: 34 }}><Ionicons name="trash-outline" size={20} color={C.muted} /></Pressable>}
        </View>
      ))}

      <InlineError message={act.error} />

      {product && (
        <>
          {status === "approved" && <Button variant="secondary" title="Hide from buyers (deactivate)" busy={act.busy} onPress={() => simple("deactivate", "Product hidden")} style={{ marginTop: S.md }} />}
          {status === "inactive" && <Button variant="secondary" title="Show to buyers again" busy={act.busy} onPress={() => simple("activate", "Product is live again")} style={{ marginTop: S.md }} />}
          {status === "draft" && !product.reviewed_at && (
            <Button variant="danger" title="Delete draft" style={{ marginTop: S.md }} onPress={() => alert("Delete this draft?", "", [{ text: "Cancel" }, { text: "Delete", style: "destructive",
              onPress: () => act.run(async () => { await api.del(`/seller/products/${product.id}`); router.back(); }) }])} />
          )}
          <H2>History</H2>
          <Card>
            {product.history.map((h, i) => (
              <View key={i} style={{ paddingVertical: 4 }}>
                <Text style={{ color: C.text }}>{label(h.to_status)}{h.reason ? ` — ${h.reason}` : ""}</Text>
                <Muted>{when(h.created_at)}</Muted>
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
