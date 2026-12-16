import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { Image } from "expo-image";
import { api } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { pickImages, uploadToBucket } from "@/lib/upload";
import { money } from "@/lib/format";
import { Button, Card, Celebrate, InlineError, Input, Muted, Notice } from "@/components/ui";
import { C, S } from "@/components/theme";
import type { OrderDetail } from "@/types";

/** Pay CampCart's UPI for an accepted order: scan the QR or open a UPI app, then report the 12-digit
 *  UPI reference (UTR) so an admin can match it in the bank app. */
export function UpiPayCard({ order, onSubmitted }: { order: OrderDetail; onSubmitted: (o: OrderDetail) => void }) {
  const pay = order.upi_payment!;
  const claim = order.upi_claim;
  const { me } = useAuth();
  const act = useAction();
  const [utr, setUtr] = useState("");
  const [proof, setProof] = useState<{ uri: string; mimeType: string; size?: number } | null>(null);

  if (claim?.status === "pending") {
    return <Celebrate anim="payment-done" title="Payment sent">You reported paying {money(pay.amount_paise)} (UTR {claim.utr}). CampCart is checking it; you’ll get a notification.</Celebrate>;
  }

  const openUpiApp = async () => {
    try { await Linking.openURL(pay.uri); } catch { act.setError("No UPI app found. Scan the QR code from another phone or pay to the UPI ID shown."); }
  };
  const submit = async () => {
    const clean = utr.replace(/\s/g, "");
    if (!/^[0-9]{12}$/.test(clean)) return act.setError("Enter the 12-digit UPI reference number (UTR). You’ll find it in your UPI app’s payment details.");
    const r = await act.run(async () => {
      const proof_path = proof && me ? await uploadToBucket("payment-proofs", me.id, proof) : null;
      return api.post<OrderDetail>(`/orders/${order.id}/upi-payment`, { utr: clean, proof_path });
    });
    if (r) { setUtr(""); setProof(null); onSubmitted(r); }
  };

  return (
    <Card style={{ marginTop: S.md }}>
      <Text style={{ color: C.text, fontWeight: "700", fontSize: 16 }}>Pay {money(pay.amount_paise)} to CampCart</Text>
      {claim?.status === "failed" && <Notice tone="danger">Your last payment report (UTR {claim.utr}) wasn’t found: {claim.failure_reason}</Notice>}
      <Muted>The seller accepted your order. Pay CampCart by UPI, then enter the reference number below.</Muted>
      <View style={{ alignItems: "center", marginVertical: S.md }}>
        <Image source={{ uri: pay.qr }} style={{ width: 220, height: 220 }} accessibilityLabel={`UPI QR code to pay ${money(pay.amount_paise)} to ${pay.payee_name}`} />
        <Text selectable style={{ color: C.text, fontWeight: "700", marginTop: S.sm }}>{pay.upi_id}</Text>
        <Muted>{pay.payee_name} · note “{pay.note}”</Muted>
      </View>
      <Button title="Open UPI app (GPay, PhonePe…)" icon="open-outline" variant="secondary" onPress={openUpiApp} />
      <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.md }} />
      <Input label="UPI reference number (UTR)" value={utr} onChangeText={setUtr} keyboardType="number-pad" maxLength={14}
        hint="12 digits, shown in your UPI app after paying" />
      <Button variant="ghost" icon="image-outline" title={proof ? "Screenshot attached ✓ (tap to change)" : "Attach payment screenshot (optional)"}
        onPress={async () => { try { const [p] = await pickImages(1); if (p) setProof(p); } catch (e) { act.setError((e as Error).message); } }} />
      <InlineError message={act.error} />
      <Button title="I’ve paid, submit" busy={act.busy} onPress={submit} />
    </Card>
  );
}
