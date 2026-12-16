import { useEffect, useState } from "react";
import { Text } from "react-native";
import { api } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { Button, Card, H2, InlineError, Input, Muted, Notice } from "./ui";
import { C, F, S } from "./theme";

const UPI_RE = /^[\w.-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/;

/**
 * Where CampCart pays the seller. Buyers who choose UPI pay CampCart's admin account; the admin then
 * sends the seller their share (order total minus commission) to this UPI ID.
 */
export function PayoutUpiCard() {
  const act = useAction();
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    api.get<{ payout_upi_id?: string | null }>("/seller/application")
      .then((a) => { setSaved(a.payout_upi_id ?? null); setValue(a.payout_upi_id ?? ""); })
      .catch(() => setSaved(null));
  }, []);

  if (saved === undefined) return null;
  const save = async () => {
    const v = value.trim();
    if (v && !UPI_RE.test(v)) return act.setError("Enter a UPI ID like name@oksbi.");
    const r = await act.run(() => api.patch<{ payout_upi_id: string | null }>("/seller/profile", { payout_upi_id: v }));
    if (r) { setSaved(r.payout_upi_id); setEditing(false); }
  };

  return (
    <>
      <H2>Payout UPI ID</H2>
      {!saved && !editing && <Notice>Add your UPI ID so CampCart can send you the money from UPI orders (after commission).</Notice>}
      <Card>
        {editing || !saved ? (
          <>
            <Input label="Your UPI ID" value={value} onChangeText={setValue} autoCapitalize="none" autoCorrect={false}
              keyboardType="email-address" maxLength={320} hint="e.g. name@oksbi or 98765xxxxx@ybl" />
            <InlineError message={act.error} />
            <Button title="Save UPI ID" busy={act.busy} onPress={save} />
            {saved && <Button variant="ghost" title="Cancel" style={{ marginTop: S.sm }} onPress={() => { setValue(saved); setEditing(false); act.setError(null); }} />}
          </>
        ) : (
          <>
            <Muted>CampCart pays your UPI-order earnings to</Muted>
            <Text selectable style={{ color: C.text, fontFamily: F.semibold, fontSize: 18, marginVertical: S.sm }}>{saved}</Text>
            <Button variant="secondary" icon="create-outline" title="Change" onPress={() => setEditing(true)} />
          </>
        )}
      </Card>
    </>
  );
}
