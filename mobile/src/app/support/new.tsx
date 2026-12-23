import { useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { pickImages, uploadToBucket } from "@/lib/upload";
import { Button, Chip, H2, InlineError, Input, Muted, Notice, Screen } from "@/components/ui";
import { C, R, S } from "@/components/theme";

const TYPES = [["order_issue", "Order problem"], ["product_report", "Report product"], ["seller_report", "Report seller"], ["buyer_report", "Report buyer"], ["payment_issue", "Payment"], ["other", "Other"]] as const;

export default function NewComplaint() {
  const params = useLocalSearchParams<{ type?: string; order_id?: string; product_id?: string; against_user_id?: string; label?: string; subject?: string; description?: string }>();
  const { me } = useAuth();
  const [type, setType] = useState(params.type ?? "other");
  const [subject, setSubject] = useState(params.subject ?? "");
  const [description, setDescription] = useState(params.description ?? "");
  const [files, setFiles] = useState<{ uri: string; path: string }[]>([]);
  const act = useAction();
  const locked = !!(params.order_id || params.product_id);

  const addEvidence = () => act.run(async () => {
    if (!me) return;
    const picked = await pickImages(5 - files.length);
    const uploaded = [];
    for (const f of picked) uploaded.push({ uri: f.uri, path: await uploadToBucket("complaint-evidence", me.id, f) });
    setFiles([...files, ...uploaded]);
  });

  const submit = async () => {
    if (subject.trim().length < 3) return act.setError("Add a short subject.");
    if (description.trim().length < 10) return act.setError("Describe what happened (at least 10 characters).");
    if ((type === "seller_report" || type === "buyer_report") && !params.order_id && !params.against_user_id)
      return act.setError("Open the related order and report from there, so we know who you mean.");
    const r = await act.run(() => api.post<{ id: string }>("/complaints", {
      type, subject: subject.trim(), description: description.trim(), evidence_paths: files.map((f) => f.path),
      order_id: params.order_id || null, product_id: params.product_id || null, against_user_id: params.against_user_id || null,
    }));
    if (r) { router.replace({ pathname: "/support/[id]", params: { id: r.id } }); }
  };

  return (
    <Screen>
      {params.label && <Notice tone="info">About: {params.label}</Notice>}
      {!locked && (
        <>
          <H2>What’s this about?</H2>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm, marginBottom: S.md }}>
            {TYPES.filter(([k]) => k !== "product_report" && k !== "order_issue").map(([k, l]) => <Chip key={k} label={l} active={type === k} onPress={() => setType(k)} />)}
          </View>
        </>
      )}
      {params.order_id && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm, marginBottom: S.md }}>
          {TYPES.filter(([k]) => ["order_issue", "seller_report", "buyer_report", "payment_issue"].includes(k)).map(([k, l]) => <Chip key={k} label={l} active={type === k} onPress={() => setType(k)} />)}
        </View>
      )}
      <Input label="Subject" value={subject} onChangeText={setSubject} maxLength={150} />
      <Input label="What happened?" value={description} onChangeText={setDescription} multiline maxLength={4000} />
      <H2>Evidence (optional)</H2>
      <Muted>Photos are only visible to you and CampCart admins.</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm, marginVertical: S.md }}>
        {files.map((f) => <Image key={f.path} source={{ uri: f.uri }} style={{ width: 72, height: 72, borderRadius: R.md }} />)}
        {files.length < 5 && (
          <Pressable onPress={addEvidence} accessibilityLabel="Add photo" style={{ width: 72, height: 72, borderRadius: R.md, borderWidth: 1, borderStyle: "dashed", borderColor: C.border, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="camera-outline" size={24} color={C.muted} />
          </Pressable>
        )}
      </View>
      <InlineError message={act.error} />
      <Button title="Submit" busy={act.busy} onPress={submit} />
    </Screen>
  );
}
