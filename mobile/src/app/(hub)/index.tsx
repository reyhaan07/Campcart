import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router, type Href } from "expo-router";
import { useState } from "react";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { alert } from "@/lib/alert";
import { F } from "@/components/theme";
import { H } from "@/components/hub/theme";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { CalendarArt } from "@/components/hub/CalendarArt";
import { CampCartLogo } from "@/components/login/CampCartLogo";

interface CampusEvent { id: string; title: string; starts_on: string; location: string | null }
interface HomeData { notices: { id: string; title: string; created_at: string }[]; events: CampusEvent[] }

type Tile =
  | { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; href: Href }
  | { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; soon: true }
  | { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; url: string }
  | { key: "campcart"; label: string; href: Href };

/** The college's fee payment gateway (GCT). Opens in the browser; CampCart never sees the payment. */
const FEES_URL = "http://payment.gct.org.in/auth/login";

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
  { key: "fees", label: "Fees", icon: "wallet", color: H.green, url: FEES_URL },
  { key: "profile", label: "Profile", icon: "person", color: H.blue, href: "/me" },
];

/** The 3D walk-through of the campus (separate web app). */
const COLLEGE_LOGO = require("../../../assets/gnanamani-logo.png");
const CAMPUS_PHOTO = require("../../../assets/campus-main-block.jpg");
const CAMPUS_3D_URL = "https://web-production-0cf4a003.up.railway.app/";

const greeting = (h = new Date().getHours()) => (h < 12 ? "Good Morning!" : h < 17 ? "Good Afternoon!" : "Good Evening!");
const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function CampusHome() {
  const { me, refreshMe } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Measure the real content width (on desktop web the phone column can have a scrollbar), so the
  // grid always fits three tiles per row.
  const [measured, setMeasured] = useState(0);
  const pageW = measured || Math.min(width, 560);
  const state = useApi(() => api.get<HomeData>("/campus/home"), []);
  const first = (me?.full_name ?? "").trim().split(/\s+/)[0] || "there";
  const unread = me?.unread_notifications ?? 0;
  const tileW = Math.floor((pageW - 16 * 2 - 12 * 2) / 3);

  const open3d = async () => {
    try { await WebBrowser.openBrowserAsync(CAMPUS_3D_URL); }
    catch { alert("Couldn’t open the 3D campus", CAMPUS_3D_URL); }
  };
  const open = async (t: Tile) => {
    if ("soon" in t) return alert(`${t.label} is coming soon`, "We’re building it for the campus app. You’ll get a notification when it’s ready.");
    if ("url" in t) {
      try { await WebBrowser.openBrowserAsync(t.url); }
      catch { alert(`Couldn’t open ${t.label}`, t.url); }
      return;
    }
    router.push(t.href);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: H.bg }} contentContainerStyle={{ paddingBottom: 24 }}
      onLayout={(e) => setMeasured(Math.round(e.nativeEvent.layout.width))}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={() => { state.refresh(); void refreshMe(); }} tintColor="#fff" />}>
      {/* Blue header: college logo and name, 3D tour, bell; then the greeting */}
      <View style={{ backgroundColor: H.blue, paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: 72, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 4, marginRight: 10, boxShadow: "0 2px 8px rgba(10,30,80,0.25)" }}>
            <Image source={COLLEGE_LOGO} style={{ width: pageW < 380 ? 40 : 46, height: pageW < 380 ? 44 : 50 }} contentFit="contain"
              accessibilityLabel="Gnanamani College of Technology" />
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: "#fff", fontFamily: F.bold, fontSize: 15 }}>Gnanamani</Text>
            <Text numberOfLines={1} style={{ color: "#DCE7FF", fontFamily: F.medium, fontSize: 11 }}>College of Technology</Text>
          </View>
          <Pressable onPress={open3d} accessibilityRole="link" accessibilityLabel="Open the 3D campus tour" accessibilityHint="Opens in the browser"
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: pressed ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.18)",
              borderColor: "rgba(255,255,255,0.45)", borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, marginRight: 10 })}>
            <Ionicons name="cube" size={16} color="#fff" />
            <Text style={{ color: "#fff", fontFamily: F.semibold, fontSize: 13 }}>3D Campus</Text>
          </Pressable>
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
        <Text accessibilityRole="header" numberOfLines={1} style={{ color: "#fff", fontFamily: F.bold, fontSize: 24, marginTop: 14 }}>Hello, {first} 👋</Text>
        <Text style={{ color: "#DCE7FF", fontFamily: F.medium, fontSize: 15, marginTop: 2 }}>{greeting()}</Text>
      </View>

      {/* Banner: photo of the college's Main Block; tapping it opens the 3D campus tour */}
      <Pressable onPress={open3d} accessibilityRole="link" accessibilityLabel="Main Block, Gnanamani College of Technology. Open the 3D campus tour"
        style={({ pressed }) => ({ marginHorizontal: 16, marginTop: -56, borderRadius: 18, overflow: "hidden", height: (pageW - 32) * 0.42, boxShadow: H.shadow,
          transform: [{ scale: pressed ? 0.985 : 1 }] })}>
        <Image source={CAMPUS_PHOTO} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" transition={200} />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="shade" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#0A1C4A" stopOpacity={0.78} />
              <Stop offset="0.55" stopColor="#0A1C4A" stopOpacity={0.25} />
              <Stop offset="1" stopColor="#0A1C4A" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#shade)" />
        </Svg>
        <View style={{ padding: 16, justifyContent: "center", flex: 1 }}>
          {["Stay Connected", "Stay Updated", "Stay Ahead"].map((l) => (
            <Text key={l} style={{ color: "#fff", fontFamily: F.semibold, fontSize: pageW < 380 ? 16 : 18, lineHeight: pageW < 380 ? 22 : 25, textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: 4 }}>{l}</Text>
          ))}
        </View>
        <View style={{ position: "absolute", right: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(10,28,74,0.72)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
          <Ionicons name="cube" size={13} color="#fff" />
          <Text style={{ color: "#fff", fontFamily: F.semibold, fontSize: 12 }}>View in 3D</Text>
        </View>
      </Pressable>

      {/* 3×3 tiles */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16, marginTop: 18 }}>
        {TILES.map((t) => (
          <Pressable key={t.key} onPress={() => void open(t)} accessibilityRole={"url" in t ? "link" : "button"}
            accessibilityLabel={"soon" in t ? `${t.label}, coming soon` : t.label}
            accessibilityHint={"url" in t ? "Opens the college payment gateway in the browser" : undefined}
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
