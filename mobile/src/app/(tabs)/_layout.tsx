import { useEffect } from "react";
import { Redirect, Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/contexts/AuthContext";
import { Loading } from "@/components/ui";
import { C } from "@/components/theme";
import { registerForPush } from "@/services/push";

export default function TabsLayout() {
  const { session, ready, me } = useAuth();
  useEffect(() => { if (session) registerForPush().catch(() => {}); }, [session]);
  if (!ready) return <Loading />;
  if (!session) return <Redirect href="/login" />;
  if (me && (!me.phone || !me.accepted_terms_at)) return <Redirect href="/complete-profile" />;

  const icon = (name: keyof typeof Ionicons.glyphMap) =>
    function TabIcon({ color, size }: { color: ColorValue; size: number }) { return <Ionicons name={name} color={color as string} size={size} />; };
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: C.brand, headerTitleStyle: { color: C.text }, sceneStyle: { backgroundColor: C.bg } }}>
      <Tabs.Screen name="index" options={{ title: "CampCart", tabBarLabel: "Home", tabBarIcon: icon("home-outline") }} />
      <Tabs.Screen name="browse" options={{ title: "Browse", tabBarIcon: icon("search-outline") }} />
      <Tabs.Screen name="cart" options={{ title: "Cart", tabBarIcon: icon("cart-outline"), tabBarBadge: me?.cart_count ? me.cart_count : undefined }} />
      <Tabs.Screen name="orders" options={{ title: "My orders", tabBarLabel: "Orders", tabBarIcon: icon("receipt-outline") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("person-outline"), tabBarBadge: me?.unread_notifications ? me.unread_notifications : undefined }} />
    </Tabs>
  );
}
