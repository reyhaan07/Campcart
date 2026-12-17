import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { alert } from "@/lib/alert";
import { F } from "@/components/theme";
import { H } from "@/components/hub/theme";
import { CampusBanner } from "@/components/hub/CampusBanner";
import { CalendarArt } from "@/components/hub/CalendarArt";
import { CampCartLogo } from "@/components/login/CampCartLogo";

interface CampusEvent { id: string; title: string; starts_on: string; location: string | null }
interface HomeData { notices: { id: string; title: string; created_at: string }[]; events: CampusEvent[] }

type Tile =
  | { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; href: Href }
  | { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; soon: true }
  | { key: "campcart"; label: string; href: Href };

// Same grid as the campus app design; CampCart replaces the Buyer/Seller tile. Tiles without a
// feature behind them yet say so ("Soon") instead of opening an empty page.
const TILES: Tile[] = [
  { key: "transport", label: "Transport", icon: "bus", color: H.blue, soon: true },
  { key: "attendance", label: "Attendance", icon: "checkmark-circle", color: H.teal, soon: true },
  { key: "hostel", label: "Hostel", icon: "home", color: H.purple, soon: true },
  { key: "canteen", label: "Canteen", icon: "restaurant", color: H.orange, soon: true },
  { key: "campcart", label: "CampCart", href: "/shop" },
  { key: "notices", label: "Notices", icon: "megaphone", color: H.red, href: "/notices" },
  { key: "academics", label: "Academics", icon: "book", color: H.blue, soon: true },
  { key: "fees", label: "Fees", icon: "wallet", color: H.green, soon: true },
  { key: "profile", label: "Profile", icon: "person", color: H.blue, href: "/me" },
];

const greeting = (h = new Date().getHours()) => (h < 12 ? "Good Morning!" : h < 17 ? "Good Afternoon!" : "Good Evening!");
const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function CampusHome() {
  const { me, refreshMe } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pageW = Math.min(width, 560);
  const state = useApi(() => api.get<HomeData>("/campus/home"), []);
  const first = (me?.full_name ?? "").trim().split(/\s+/)[0] || "there";
  const unread = me?.unread_notifications ?? 0;
  const tileW = (pageW - 16 * 2 - 12 * 2) / 3;

  const open = (t: Tile) => {
    if ("soon" in t) return alert(`${t.label} is coming soon`, "We’re building it for the campus app. You’ll get a notification when it’s ready.");
    router.push(t.href);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: H.bg }} contentContainerStyle={{ paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={() => { state.refresh(); void refreshMe(); }} tintColor="#fff" />}>
      {/* Blue header with greeting and the notifications bell */}
      <View style={{ backgroundColor: H.blue, paddingTop: insets.top + 18, paddingHorizontal: 16, paddingBottom: 72, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" numberOfLines={1} style={{ color: "#fff", fontFamily: F.bold, fontSize: 24 }}>Hello, {first} 👋</Text>
            <Text style={{ color: "#DCE7FF", fontFamily: F.medium, fontSize: 15, marginTop: 2 }}>{greeting()}</Text>
          </View>
          <Pressable onPress={() => router.navigate("/alerts")} hitSlop={10} accessibilityRole="button"
            accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"} style={{ padding: 4 }}>
            <Ionicons name="notifications" size={28} color="#fff" />
            {unread > 0 && (
              <View style={{ position: "absolute", top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: H.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 1.5, borderColor: H.blue }}>
                <Text style={{ color: "#fff", fontSize: 10, fontFamily: F.bold }}>{unread > 99 ? "99+" : unread}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      {/* Banner overlapping the header */}
      <View style={{ marginHorizontal: 16, marginTop: -56, borderRadius: 18, overflow: "hidden", height: (pageW - 32) * 0.42, boxShadow: H.shadow }}>
        <View style={StyleSheet.absoluteFill}>
          <CampusBanner width={pageW - 32} height={(pageW - 32) * 0.42} />
        </View>
        <View style={{ padding: 16, justifyContent: "center", flex: 1 }}>
          {["Stay Connected", "Stay Updated", "Stay Ahead"].map((l) => (
            <Text key={l} style={{ color: "#fff", fontFamily: F.semibold, fontSize: pageW < 380 ? 16 : 18, lineHeight: pageW < 380 ? 22 : 25, textShadowColor: "rgba(10,30,80,0.35)", textShadowRadius: 4 }}>{l}</Text>
          ))}
        </View>
      </View>

      {/* 3×3 tiles */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16, marginTop: 18 }}>
        {TILES.map((t) => (
          <Pressable key={t.key} onPress={() => open(t)} accessibilityRole="button"
            accessibilityLabel={"soon" in t ? `${t.label}, coming soon` : t.label}
            style={({ pressed }) => ({ width: tileW, aspectRatio: 1.05, backgroundColor: H.card, borderRadius: 16, alignItems: "center", justifyContent: "center",
              borderWidth: t.key === "campcart" ? 1.5 : 1, borderColor: t.key === "campcart" ? "#FFC21A" : H.border, boxShadow: H.shadow,
              transform: [{ scale: pressed ? 0.96 : 1 }] })}>
            {"soon" in t && (
              <View style={{ position: "absolute", top: 6, right: 6, backgroundColor: "#EEF2F8", borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 }}>
                <Text style={{ fontSize: 9, fontFamily: F.semibold, color: H.muted }}>SOON</Text>
              </View>
            )}
            {t.key === "campcart"
              ? <CampCartLogo size={Math.round(tileW * 0.42)} />
              : <Ionicons name={(t as { icon: keyof typeof Ionicons.glyphMap }).icon} size={Math.round(tileW * 0.36)} color={(t as { color: string }).color} />}
            <Text numberOfLines={1} style={{ marginTop: 8, fontFamily: F.semibold, fontSize: pageW < 380 ? 12 : 13, color: H.text }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Upcoming events (posted by admins) */}
      <View style={{ marginHorizontal: 16, marginTop: 18, backgroundColor: H.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: H.border, boxShadow: H.shadow, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 17, color: H.text, marginBottom: 6 }}>Upcoming Events</Text>
          {state.data?.events.length ? state.data.events.slice(0, 3).map((e) => (
            <Text key={e.id} numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 14, color: H.text, lineHeight: 22 }}>
              {"• "}{e.title}: {shortDate(e.starts_on)}
            </Text>
          )) : (
            <Text style={{ fontFamily: F.regular, fontSize: 14, color: H.muted }}>
              {state.loading ? "Loading…" : state.error ? "Couldn’t load events. Pull down to retry." : "No upcoming events yet."}
            </Text>
          )}
        </View>
        <CalendarArt size={pageW < 380 ? 60 : 76} />
      </View>
    </ScrollView>
  );
}
