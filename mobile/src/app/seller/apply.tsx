import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { pickImages, uploadToBucket } from "@/lib/upload";
import { Body, Button, Checkbox, H2, InlineError, Input, Muted, Notice, Screen } from "@/components/ui";
import { C, R, S } from "@/components/theme";

interface Application { status: string; store_name?: string; description?: string; college_id_number?: string; department?: string; pickup_location?: string; payout_upi_id?: string | null; rejection_reason?: string }

export default function Apply() {
  const { me, refreshMe } = useAuth();
  const act = useAction();
  const [f, setF] = useState({ store_name: "", description: "", college_id_number: "", department: "", pickup_location: "", payout_upi_id: "" });
  const [doc, setDoc] = useState<{ uri: string; path: string } | null>(null);
  const [terms, setTerms] = useState(false);
  const [prev, setPrev] = useState<Application | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  useEffect(() => {
    api.get<Application>("/seller/application").then((a) => {
      setPrev(a);
      if (a.status === "rejected") setF({ store_name: a.store_name ?? "", description: a.description ?? "", college_id_number: a.college_id_number ?? "", department: a.department ?? "", pickup_location: a.pickup_location ?? "", payout_upi_id: a.payout_upi_id ?? "" });
    }).catch(() => {});
  }, []);

  if (prev?.status === "pending" || prev?.status === "approved") {
    return <Screen><Notice tone="info">{prev.status === "pending" ? "Your application is under review. You'll get a notification when an admin decides." : "You're already a verified seller."}</Notice>
      <Button title="Back" onPress={() => router.back()} /></Screen>;
  }

  const pickId = () => act.run(async () => {
    if (!me) return;
    const [file] = await pickImages(1);
    if (file) setDoc({ uri: file.uri, path: await uploadToBucket("seller-documents", me.id, file) });
  });

  const submit = async () => {
    if (f.store_name.trim().length < 2) return act.setError("Enter a store name.");
    if (f.college_id_number.trim().length < 2) return act.setError("Enter your college ID / roll number.");
    if (f.pickup_location.trim().length < 2) return act.setError("Where should buyers collect from?");
    if (f.payout_upi_id.trim() && !/^[\w.-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(f.payout_upi_id.trim())) return act.setError("Enter a UPI ID like name@okaxis, or leave it empty.");
    if (!doc) return act.setError("Upload a photo of your college ID card.");
    if (!terms) return act.setError("Accept the seller terms to continue.");
    const ok = await act.run(() => api.post("/seller/apply", {
      store_name: f.store_name.trim(), description: f.description.trim() || null, college_id_number: f.college_id_number.trim(),
      department: f.department.trim() || null, pickup_location: f.pickup_location.trim(), payout_upi_id: f.payout_upi_id.trim() || null, accept_terms: true,
      documents: [{ doc_type: "college_id", storage_path: doc.path }],
    }));
    if (ok) { await refreshMe(); router.replace("/account"); }
  };

  return (
    <Screen>
      {prev?.status === "rejected" && <Notice tone="danger">Previous application was not approved: {prev.rejection_reason}. Fix it and apply again.</Notice>}
      <Body style={{ marginBottom: S.lg }}>Sell to students on your campus. An admin checks your college ID before you can list products. This usually takes a day.</Body>
      <Input label="Store name" value={f.store_name} onChangeText={set("store_name")} maxLength={80} hint="Shown to buyers, e.g. “Priya's Books”" />
      <Input label="About your store (optional)" value={f.description} onChangeText={set("description")} multiline maxLength={1000} />
      <Input label="College ID / roll number" value={f.college_id_number} onChangeText={set("college_id_number")} autoCapitalize="characters" maxLength={40} />
      <Input label="Department (optional)" value={f.department} onChangeText={set("department")} maxLength={80} />
      <Input label="Pickup location" value={f.pickup_location} onChangeText={set("pickup_location")} maxLength={200} hint="Where buyers meet you, e.g. “Library entrance, 1–2 pm”" />
      <Input label="Your UPI ID for payouts (optional)" value={f.payout_upi_id} onChangeText={set("payout_upi_id")} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" maxLength={320} hint="When buyers pay CampCart by UPI, CampCart sends you your share here (minus commission). e.g. name@oksbi" />
      <H2>College ID card</H2>
      <Muted>Only CampCart admins can see this photo. It’s used once to verify you.</Muted>
      <Pressable onPress={pickId} accessibilityRole="button" accessibilityLabel="Upload college ID photo"
        style={{ marginVertical: S.md, height: 160, borderRadius: R.lg, borderWidth: 1, borderStyle: "dashed", borderColor: C.border, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: C.card }}>
        {doc ? <Image source={{ uri: doc.uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
          : <View style={{ alignItems: "center" }}><Ionicons name="id-card-outline" size={36} color={C.muted} /><Text style={{ color: C.brand, fontWeight: "600", marginTop: 6 }}>{act.busy ? "Uploading…" : "Add photo"}</Text></View>}
      </Pressable>
      <Checkbox checked={terms} onChange={setTerms}>I agree to the CampCart seller terms: I’ll list only items I own, describe them honestly, and hand them over at the pickup point.</Checkbox>
      <InlineError message={act.error} />
      <Button title="Submit application" busy={act.busy} onPress={submit} />
    </Screen>
  );
}
