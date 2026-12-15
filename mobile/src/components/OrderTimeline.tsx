import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C, S } from "./theme";
import { Muted } from "./ui";
import { ORDER_LABEL, ORDER_STEPS, when } from "@/lib/format";
import type { OrderDetail } from "@/types";

/** Step tracker for the pickup workflow; a cancelled order shows where it stopped. */
export function OrderTimeline({ o }: { o: OrderDetail }) {
  const reached = new Map(o.history.map((h) => [h.to_status, h]));
  if (o.status === "cancelled") {
    const c = reached.get("cancelled");
    return (
      <View style={{ flexDirection: "row", gap: S.md, alignItems: "flex-start" }}>
        <Ionicons name="close-circle" size={22} color={C.danger} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700", color: C.danger }}>Cancelled</Text>
          {o.cancel_reason && <Muted>Reason: {o.cancel_reason}</Muted>}
          {c && <Muted>{when(c.created_at)}</Muted>}
        </View>
      </View>
    );
  }
  const current = ORDER_STEPS.indexOf(o.status as (typeof ORDER_STEPS)[number]);
  return (
    <View>
      {ORDER_STEPS.map((s, i) => {
        const done = i <= current;
        const h = reached.get(s);
        return (
          <View key={s} style={{ flexDirection: "row", gap: S.md }}>
            <View style={{ alignItems: "center" }}>
              <Ionicons name={done ? "checkmark-circle" : "ellipse-outline"} size={22} color={done ? C.brand : "#CBD5E1"} />
              {i < ORDER_STEPS.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: i < current ? C.brand : "#E2E8F0" }} />}
            </View>
            <View style={{ flex: 1, paddingBottom: S.md }}>
              <Text style={{ fontWeight: done ? "700" : "500", color: done ? C.text : C.muted }}>{ORDER_LABEL[s]}</Text>
              {h && <Muted>{when(h.created_at)}{h.note && h.note !== "Order placed" ? ` · ${h.note}` : ""}</Muted>}
            </View>
          </View>
        );
      })}
    </View>
  );
}
