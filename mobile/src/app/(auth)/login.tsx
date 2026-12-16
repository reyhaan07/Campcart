import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { Link, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { signInWithGoogle } from "@/lib/oauth";

/** Welcome / sign-in screen: space-and-earth artwork, Google first, email on request. */
const BG = "#02050F";
const GOLD = "#FFC21A";
const HERO_RATIO = 852 / 1080;

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  // On wide screens (laptop browsers) shrink the artwork so the sign-in buttons stay above the fold.
  const win = useWindowDimensions();
  const heroWidth = win.width > 500 ? Math.max(320, Math.min(560, (win.height - 340) * HERO_RATIO)) : undefined;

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
      <ScrollView ref={scroll} style={{ backgroundColor: BG }} contentContainerStyle={{ flexGrow: 1, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <Image source={require("../../../assets/login-hero.jpg")} style={{ width: heroWidth ?? "100%", aspectRatio: HERO_RATIO, alignSelf: "center" }} contentFit="cover"
          accessibilityLabel="CampCart. Buy, sell, connect on campus." />

        <View style={st.body}>
          <Text style={st.welcome} accessibilityRole="header">
            Welcome to <Text style={{ color: GOLD }}>CampCart</Text>
          </Text>
          <Text style={st.tagline}>Your campus marketplace, just a tap away.</Text>

          <PillButton label="Continue with Google" onPress={google} busy={googleBusy} disabled={busy}
            icon={<Image source={require("../../../assets/google-g.png")} style={{ width: 26, height: 26 }} contentFit="contain" />} />
          <PillButton label="Continue with email" onPress={openEmail} disabled={googleBusy} active={showEmail}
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
                {busy ? <ActivityIndicator color="#1A1300" /> : <Text style={st.loginText}>Log in</Text>}
              </Pressable>
              <View style={st.row}>
                <Link href="/forgot-password" style={st.link}>Forgot password?</Link>
                <Link href="/register" style={[st.link, { color: GOLD }]}>Create an account</Link>
              </View>
            </View>
          )}

          <View style={{ flex: 1, minHeight: 32 }} />
          <View style={st.footer}>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { doc: "privacy" } })} hitSlop={10}>
              <Text style={st.footerText}>Privacy Policy</Text>
            </Pressable>
            <Text style={[st.footerText, { marginHorizontal: 18 }]}>|</Text>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { doc: "terms" } })} hitSlop={10}>
              <Text style={st.footerText}>Terms of Service</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PillButton({ label, onPress, icon, busy, disabled, active }:
  { label: string; onPress: () => void; icon: React.ReactNode; busy?: boolean; disabled?: boolean; active?: boolean }) {
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: !!busy, expanded: active }}
      disabled={off} onPress={onPress}
      style={({ pressed }) => [st.pill, active && { borderColor: GOLD }, pressed && { backgroundColor: "#141C33" }, off && !busy && { opacity: 0.6 }]}>
      <View style={st.pillIcon}>{busy ? <ActivityIndicator color="#fff" /> : icon}</View>
      <Text style={st.pillText}>{label}</Text>
      <View style={st.pillIcon} />
    </Pressable>
  );
}

function DarkInput({ label, ...rest }: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={st.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor="#64748B" style={st.input} {...rest} />
    </View>
  );
}

const st = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: 24, marginTop: -8 },
  welcome: { color: "#fff", fontSize: 30, fontWeight: "800", textAlign: "center", letterSpacing: 0.2 },
  tagline: { color: "#C3C9DD", fontSize: 16, textAlign: "center", marginTop: 8, marginBottom: 32 },
  pill: {
    height: 56, borderRadius: 999, borderWidth: 1, borderColor: "rgba(148,163,184,0.35)", backgroundColor: "#0A101F",
    flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 20, marginBottom: 16,
  },
  pillIcon: { width: 34, alignItems: "center" },
  pillText: { color: "#fff", fontSize: 17, fontWeight: "600", marginHorizontal: 12 },
  label: { color: "#C3C9DD", fontSize: 13, fontWeight: "600", marginBottom: 6 },
  input: {
    height: 50, borderRadius: 14, borderWidth: 1, borderColor: "rgba(148,163,184,0.35)", backgroundColor: "#0A101F",
    color: "#fff", paddingHorizontal: 16, fontSize: 16,
  },
  error: { color: "#FCA5A5", textAlign: "center", marginBottom: 12 },
  login: { height: 52, borderRadius: 999, backgroundColor: GOLD, alignItems: "center", justifyContent: "center", marginTop: 4 },
  loginText: { color: "#1A1300", fontSize: 17, fontWeight: "700" },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 16 },
  link: { color: "#C3C9DD", fontWeight: "600" },
  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 8 },
  footerText: { color: "#8E97B5", fontSize: 15 },
});
