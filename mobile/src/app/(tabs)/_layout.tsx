import { useEffect } from "react";
import { Redirect, Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/contexts/AuthContext";
import { Loading } from "@/components/ui";
import { C, F } from "@/components/theme";
import { BrandTitle, CampusHomeButton, HeaderLogo, stackOptions } from "@/components/nav";
import { AnimatedIcon, type AnimName } from "@/components/AnimatedIcon";
import { registerForPush } from "@/services/push";

export default function TabsLayout() {
  const { session, ready, me } = useAuth();
  useEffect(() => { if (session) registerForPush().catch(() => {}); }, [session]);
  if (!ready) return <Loading full />;
  if (!session) return <Redirect href="/login" />;
  if (me && (!me.phone || !me.accepted_terms_at)) return <Redirect href="/complete-profile" />;

  // The selected tab's icon plays a short animation each time it becomes active.
  const icon = (name: keyof typeof Ionicons.glyphMap, anim: AnimName) =>
    function TabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
      return focused
        ? <AnimatedIcon name={anim} size={size / 0.9} color={color as string} />
        : <Ionicons name={name} color={color as string} size={size} />;
    };
  return (
    <Tabs screenOptions={{
      headerStyle: stackOptions.headerStyle, headerTitleStyle: stackOptions.headerTitleStyle, headerShadowVisible: false, headerRight: HeaderLogo, headerLeft: CampusHomeButton,
      sceneStyle: { backgroundColor: C.bg },
      tabBarActiveTintColor: C.brand, tabBarInactiveTintColor: "#8E8BB0",
      tabBarStyle: { backgroundColor: C.header, borderTopColor: C.border, borderTopWidth: 1, height: 64, paddingTop: 6 },
      tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 },
      tabBarBadgeStyle: { backgroundColor: C.brand, color: C.onBrand, fontFamily: F.semibold },
    }}>
      <Tabs.Screen name="shop" options={{ title: "CampCart", headerTitle: BrandTitle, headerRight: () => null, tabBarLabel: "Shop", tabBarIcon: icon("home-outline", "tab-home") }} />
      <Tabs.Screen name="browse" options={{ title: "Browse", tabBarIcon: icon("search-outline", "tab-search") }} />
      <Tabs.Screen name="cart" options={{ title: "Cart", tabBarIcon: icon("cart-outline", "tab-cart"), tabBarBadge: me?.cart_count ? me.cart_count : undefined }} />
      <Tabs.Screen name="orders" options={{ title: "My orders", tabBarLabel: "Orders", tabBarIcon: icon("receipt-outline", "tab-orders") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("person-outline", "tab-profile"), tabBarBadge: me?.unread_notifications ? me.unread_notifications : undefined }} />
    </Tabs>
  );
}
