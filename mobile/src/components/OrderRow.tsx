import { Pressable, Text, View } from "react-native";
import { Badge, Muted } from "./ui";
import { C, R, S } from "./theme";
import { money, ORDER_LABEL, when } from "@/lib/format";
import type { OrderSummary } from "@/types";

export function OrderRow({ o, onPress, showEarning }: { o: OrderSummary; onPress: () => void; showEarning?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, borderWidth: 1, borderColor: C.border, opacity: pressed ? 0.9 : 1, gap: 6 })}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontWeight: "700", color: C.text }}>{o.order_number}</Text>
        <Badge status={o.status} text={ORDER_LABEL[o.status]} />
      </View>
      <Muted>{showEarning ? o.contact_name : o.store_name} · {o.item_count} item{o.item_count === 1 ? "" : "s"} · {when(o.created_at)}</Muted>
      <Text style={{ color: C.text, fontWeight: "700", fontSize: 16 }}>{money(showEarning && o.seller_earning_paise != null ? o.seller_earning_paise : o.total_paise)}
        {showEarning ? <Text style={{ fontWeight: "400", fontSize: 13, color: C.muted }}>  your earning</Text> : null}</Text>
    </Pressable>
  );
}

