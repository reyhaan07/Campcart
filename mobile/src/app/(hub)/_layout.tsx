import { useEffect } from "react";
import { Redirect, Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/contexts/AuthContext";
import { Loading } from "@/components/ui";
import { C, F } from "@/components/theme";
import { stackOptions } from "@/components/nav";
import { H } from "@/components/hub/theme";
import { registerForPush } from "@/services/push";

/** The campus app: Home (tiles, including CampCart), Chat, Notifications, Profile. */
export default function HubLayout() {
  const { session, ready, me } = useAuth();
  useEffect(() => { if (session) registerForPush().catch(() => {}); }, [session]);
  if (!ready) return <Loading full />;
  if (!session) return <Redirect href="/login" />;
  if (me && (!me.phone || !me.accepted_terms_at)) return <Redirect href="/complete-profile" />;

  const icon = (outline: keyof typeof Ionicons.glyphMap, filled: keyof typeof Ionicons.glyphMap) =>
    function TabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
      return <Ionicons name={focused ? filled : outline} color={color as string} size={size} />;
    };
  const light = { backgroundColor: "#FFFFFF", borderTopColor: H.border, borderTopWidth: 1, height: 64, paddingTop: 6 };
  const dark = { backgroundColor: C.header, borderTopColor: C.border, borderTopWidth: 1, height: 64, paddingTop: 6 };
  // Home and Chat are light campus pages; Notifications and Profile are shared with the CampCart shop (space theme).
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: H.blue, tabBarInactiveTintColor: "#7B8497",
      tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 },
      tabBarBadgeStyle: { backgroundColor: H.red, color: "#fff", fontFamily: F.semibold },
      sceneStyle: { backgroundColor: H.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: "Home", headerShown: false, tabBarStyle: light, tabBarIcon: icon("home-outline", "home") }} />
      <Tabs.Screen name="chat" options={{ title: "Chat", tabBarStyle: light, headerStyle: { backgroundColor: "#FFFFFF" }, headerTitleStyle: { fontFamily: F.semibold, color: H.text },
        headerShadowVisible: false, tabBarIcon: icon("chatbubble-ellipses-outline", "chatbubble-ellipses") }} />
      <Tabs.Screen name="alerts" options={{ title: "Notifications", tabBarStyle: dark, tabBarActiveTintColor: C.brand, sceneStyle: { backgroundColor: C.bg },
        headerStyle: stackOptions.headerStyle, headerTitleStyle: stackOptions.headerTitleStyle, headerShadowVisible: false,
        tabBarBadge: me?.unread_notifications ? me.unread_notifications : undefined, tabBarIcon: icon("notifications-outline", "notifications") }} />
      <Tabs.Screen name="me" options={{ title: "Profile", tabBarStyle: dark, tabBarActiveTintColor: C.brand, sceneStyle: { backgroundColor: C.bg },
        headerStyle: stackOptions.headerStyle, headerTitleStyle: stackOptions.headerTitleStyle, headerShadowVisible: false,
        tabBarIcon: icon("person-outline", "person") }} />
    </Tabs>
  );
}
