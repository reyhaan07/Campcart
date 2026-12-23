import { Pressable, Text, View } from "react-native";
import { alert } from "@/lib/alert";
import { router, type Href } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Card, Loading, Muted, Notice, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";

function Item({ icon, label, onPress, badge, danger }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; badge?: number; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: S.md, paddingVertical: 14, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={22} color={danger ? C.danger : C.text} />
      <Text style={{ flex: 1, fontSize: 15, color: danger ? C.danger : C.text }}>{label}</Text>
      {badge ? <View style={{ backgroundColor: C.brand, borderRadius: 10, minWidth: 20, paddingHorizontal: 6, alignItems: "center" }}><Text style={{ color: C.onBrand, fontSize: 12, fontWeight: "700" }}>{badge}</Text></View> : null}
      {!danger && <Ionicons name="chevron-forward" size={18} color={C.faint} />}
    </Pressable>
  );
}

export default function Account() {
  const { me, signOut, refreshMe } = useAuth();
  if (!me) return <Loading />;
  const seller = me.seller;
  const go = (href: Href) => () => router.push(href);

  return (
    <Screen refreshing={false} onRefresh={refreshMe}>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: S.md }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "#A7F3D0", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {me.avatar_url ? <Image source={{ uri: me.avatar_url }} style={{ width: 64, height: 64 }} /> : <Text style={{ fontSize: 26, fontWeight: "700", color: "#065F46" }}>{((me.full_name || me.email).match(/[A-Za-z0-9]/)?.[0] ?? "?").toUpperCase()}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{me.full_name || "Your profile"}</Text>
          <Muted>{me.email}</Muted>
          {me.phone && <Muted>{me.phone}</Muted>}
        </View>
      </Card>

      <Card>
        <Text style={{ color: C.text, fontWeight: "700", marginBottom: 4 }}>Sell on CampCart</Text>
        {!seller && <><Muted>Turn old books, notes and gear into cash. An admin verifies your college ID first.</Muted>
          <Item icon="storefront-outline" label="Apply to become a seller" onPress={go("/seller/apply")} /></>}
        {seller?.status === "pending" && <Notice tone="info">Your seller application for “{seller.store_name}” is being reviewed. We’ll notify you.</Notice>}
        {seller?.status === "rejected" && <>
          <Notice tone="danger">Your application was not approved: {seller.rejection_reason}</Notice>
          <Item icon="refresh-outline" label="Update and re-apply" onPress={go("/seller/apply")} /></>}
        {seller?.status === "suspended" && <Notice tone="danger">Your seller account is suspended{seller.rejection_reason ? `: ${seller.rejection_reason}` : ""}. Contact support.</Notice>}
        {seller?.status === "approved" && <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm }}><Text style={{ color: C.text, fontWeight: "600" }}>{seller.store_name}</Text><Badge status="approved" text="Verified seller" /></View>
          <Item icon="speedometer-outline" label="Seller dashboard" onPress={go("/seller")} />
        </>}
      </Card>

      <Card>
        <Item icon="notifications-outline" label="Notifications" badge={me.unread_notifications} onPress={go("/notifications")} />
        <Item icon="heart-outline" label="Wishlist" onPress={go("/wishlist")} />
        <Item icon="receipt-outline" label="My orders" onPress={go("/orders")} />
        <Item icon="chatbubble-ellipses-outline" label="Help & complaints" onPress={go("/support")} />
      </Card>
      <Card>
        <Item icon="book-outline" label="How CampCart works" onPress={go({ pathname: "/legal", params: { doc: "help" } })} />
        <Item icon="shield-checkmark-outline" label="Privacy Policy" onPress={go({ pathname: "/legal", params: { doc: "privacy" } })} />
        <Item icon="document-text-outline" label="Terms of Service" onPress={go({ pathname: "/legal", params: { doc: "terms" } })} />
      </Card>
      <Card>
        <Item icon="person-outline" label="Edit profile" onPress={go("/profile-edit")} />
        <Item icon="key-outline" label="Change password" onPress={go("/change-password")} />
        <Item icon="trash-outline" label="Delete my account" onPress={go({ pathname: "/support/new", params: {
          type: "other", subject: "Delete my account",
          description: "Please delete my CampCart account and my personal data, as described on the Delete your account page.",
          label: "Account deletion request" } })} />
        <Item icon="log-out-outline" label="Log out" danger onPress={() => alert("Log out?", "", [{ text: "Cancel", style: "cancel" }, { text: "Log out", style: "destructive", onPress: () => void signOut() }])} />
      </Card>
    </Screen>
  );
}
