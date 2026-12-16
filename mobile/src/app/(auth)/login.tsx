import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { Link, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useFonts, Poppins_400Regular, Poppins_400Regular_Italic, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from "@expo-google-fonts/poppins";
import { supabase } from "@/lib/supabase";
import { signInWithGoogle } from "@/lib/oauth";
import { SpaceScene } from "@/components/SpaceScene";
import { CampCartLogo } from "@/components/login/CampCartLogo";

/** Welcome / sign-in screen, drawn in code: night sky, CampCart emblem, planet horizon, glass buttons. */
const BG = "#06060F";
const GOLD = "#FFC21A";
const LAVENDER = "#B9B4DC";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const [fontsLoaded] = useFonts({ Poppins_400Regular, Poppins_400Regular_Italic, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold });
  const f = (name: string) => (fontsLoaded ? { fontFamily: name } : null);
  // Size everything from the column width (phones) and keep the buttons on screen on short laptop windows.
  const win = useWindowDimensions();
  const colWidth = Math.min(win.width, 560);
  const compact = win.height < 760;
  const logoSize = Math.min(colWidth * 0.3, compact ? 92 : 120);
  const wordSize = Math.min(colWidth * 0.12, compact ? 40 : 50);
  // Narrow phones (360 dp is common on Android): shrink text a touch so nothing wraps.
  const narrow = colWidth < 380;
  // The globe turns in the gap between the brand block and the sign-in buttons.
  const [gap, setGap] = useState<{ y: number; h: number } | null>(null);
  const globeSize = gap ? Math.min(colWidth * 1.02, gap.h * 1.34) : 0;

  const google = async () => {
    setGoogleBusy(true);
    setError(null);
    try {
      await signInWithGoogle(); // on success the auth layout redirects automatically
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google sign-in failed");
    } finally {
      setGoogleBusy(false);
    }
  };

  const openEmail = () => {
    setShowEmail((v) => !v);
    setError(null);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
  };

  const submit = async () => {
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (e) setError(e.message === "Invalid login credentials" ? "Wrong email or password." :
      e.message.includes("Email not confirmed") ? "Confirm your email first. Check your inbox for the link." : e.message);
    // On success the auth layout redirects automatically.
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: BG }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <StatusBar style="light" />
      <SpaceScene centerY={gap ? gap.y + gap.h / 2 : win.height * 0.48} size={globeSize || colWidth * 0.8} dim={gap ? 1 : 0} />
      <ScrollView ref={scroll} contentContainerStyle={{ flexGrow: 1, minHeight: win.height, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center", paddingTop: compact ? 28 : 56 }}>
          <CampCartLogo size={logoSize} />
          <Text style={[st.word, { fontSize: wordSize, lineHeight: wordSize * 1.2 }, f("Poppins_700Bold")]} accessibilityRole="header">
            Camp<Text style={{ color: GOLD }}>Cart</Text>
          </Text>
          <View style={st.row} accessibilityLabel="Buy, sell, connect">
            {["Buy", "Sell", "Connect"].map((w, i) => (
              <View key={w} style={st.row}>
                {i > 0 && <View style={st.dot} />}
                <Text style={[st.pillar, f("Poppins_500Medium")]}>{w}</Text>
              </View>
            ))}
          </View>
          <View style={[st.row, { marginTop: 6 }]}>
            <View style={st.rule} />
            <Text style={[st.onCampus, f("Poppins_400Regular_Italic")]}>On Campus</Text>
            <View style={st.rule} />
          </View>
        </View>

        {/* the globe turns behind this gap */}
        <View style={{ flexGrow: 1, minHeight: win.height * (compact ? 0.24 : 0.27) }}
          onLayout={(e) => { const { y, height: h } = e.nativeEvent.layout; setGap((g) => (g && g.y === y && g.h === h ? g : { y, h })); }} />

        <View style={st.body}>
          <Text style={[st.welcome, narrow && { fontSize: 24 }, f("Poppins_600SemiBold")]} numberOfLines={1} adjustsFontSizeToFit>
            Welcome to <Text style={{ color: GOLD }}>CampCart</Text>
          </Text>
          <Text style={[st.tagline, narrow && { fontSize: 14 }, f("Poppins_400Regular")]}>Your campus marketplace, just a tap away.</Text>

          <GlassButton label="Continue with Google" onPress={google} busy={googleBusy} disabled={busy} font={f("Poppins_500Medium")} narrow={narrow}
            icon={<Image source={require("../../../assets/google-g.png")} style={{ width: 26, height: 26 }} contentFit="contain" />} />
          <GlassButton label="Continue with email" onPress={openEmail} disabled={googleBusy} active={showEmail} font={f("Poppins_500Medium")} narrow={narrow}
            icon={<Ionicons name="mail-outline" size={26} color="#fff" />} />

          {error && !showEmail && <Text style={st.error} accessibilityRole="alert">{error}</Text>}

          {showEmail && (
            <View style={{ marginTop: 8 }}>
              <DarkInput label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"
                autoComplete="email" textContentType="emailAddress" />
              <DarkInput label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password"
                textContentType="password" onSubmitEditing={submit} />
              {error && <Text style={st.error} accessibilityRole="alert">{error}</Text>}
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || googleBusy, busy }} disabled={busy || googleBusy}
                onPress={submit} style={({ pressed }) => [st.login, pressed && { opacity: 0.85 }, (busy || googleBusy) && { opacity: 0.6 }]}>
                {busy ? <ActivityIndicator color="#1A1300" /> : <Text style={[st.loginText, f("Poppins_600SemiBold")]}>Log in</Text>}
              </Pressable>
              <View style={[st.row, { justifyContent: "space-between", marginTop: 16, alignSelf: "stretch" }]}>
                <Link href="/forgot-password" style={st.link}>Forgot password?</Link>
                <Link href="/register" style={[st.link, { color: GOLD }]}>Create an account</Link>
              </View>
            </View>
          )}

          <View style={{ height: compact ? 20 : 32 }} />
          <View style={st.row}>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { doc: "privacy" } })} hitSlop={10}>
              <Text style={[st.footerText, f("Poppins_400Regular")]}>Privacy Policy</Text>
            </Pressable>
            <View style={st.footerBar} />
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { doc: "terms" } })} hitSlop={10}>
              <Text style={[st.footerText, f("Poppins_400Regular")]}>Terms of Service</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function GlassButton({ label, onPress, icon, busy, disabled, active, font, narrow }: {
  label: string; onPress: () => void; icon: React.ReactNode; busy?: boolean; disabled?: boolean; active?: boolean; font: object | null; narrow?: boolean;
}) {
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: !!busy, expanded: active }}
      disabled={off} onPress={onPress}
      style={({ pressed }) => [st.glass, active && { borderColor: GOLD }, pressed && { backgroundColor: "rgba(139,124,255,0.16)" }, off && !busy && { opacity: 0.6 }]}>
      <View style={st.glassIcon}>{busy ? <ActivityIndicator color="#fff" /> : icon}</View>
      <Text style={[st.glassText, narrow && { fontSize: 16, marginHorizontal: 8 }, font]} numberOfLines={1}>{label}</Text>
      <View style={[st.glassIcon, narrow && { width: 12 }]} />
    </Pressable>
  );
}

function DarkInput({ label, ...rest }: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={st.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor="#6B6890" style={st.input} {...rest} />
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  word: { color: "#fff", fontWeight: "800", letterSpacing: -0.5, marginTop: 6, textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 12 },
  pillar: { color: "#F1F0FA", fontSize: 18 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: GOLD, marginHorizontal: 14 },
  rule: { width: 78, height: 1, backgroundColor: "rgba(185,180,220,0.45)" },
  onCampus: { color: LAVENDER, fontSize: 15, fontStyle: "italic", marginHorizontal: 12 },
  body: { paddingHorizontal: 24 },
  welcome: { color: "#fff", fontSize: 27, fontWeight: "700", textAlign: "center" },
  tagline: { color: LAVENDER, fontSize: 15.5, textAlign: "center", marginTop: 6, marginBottom: 30 },
  glass: {
    height: 58, borderRadius: 999, borderWidth: 1, borderColor: "rgba(167,139,250,0.45)", backgroundColor: "rgba(255,255,255,0.06)",
    flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 20, marginBottom: 16,
    boxShadow: "0 0 22px rgba(124,92,255,0.22), inset 0 1px 0 rgba(255,255,255,0.10)",
  },
  glassIcon: { width: 34, alignItems: "center" },
  glassText: { color: "#fff", fontSize: 17, fontWeight: "500", marginHorizontal: 12 },
  label: { color: LAVENDER, fontSize: 13, fontWeight: "600", marginBottom: 6 },
  input: {
    height: 50, borderRadius: 14, borderWidth: 1, borderColor: "rgba(167,139,250,0.35)", backgroundColor: "rgba(255,255,255,0.05)",
    color: "#fff", paddingHorizontal: 16, fontSize: 16,
  },
  error: { color: "#FCA5A5", textAlign: "center", marginBottom: 12 },
  login: { height: 52, borderRadius: 999, backgroundColor: GOLD, alignItems: "center", justifyContent: "center", marginTop: 4 },
  loginText: { color: "#1A1300", fontSize: 17, fontWeight: "700" },
  link: { color: LAVENDER, fontWeight: "600" },
  footerText: { color: "#9C99BE", fontSize: 14.5 },
  footerBar: { width: 1, height: 18, backgroundColor: "rgba(156,153,190,0.5)", marginHorizontal: 18 },
});
