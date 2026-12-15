import { useState } from "react";
import { KeyboardAvoidingView, Platform, Text, View } from "react-native";
import { Link } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { signInWithGoogle } from "@/lib/oauth";
import { Button, InlineError, Input, Muted, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <View style={{ alignItems: "center", marginTop: 56, marginBottom: 32 }}>
          <View style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="cart" size={38} color="#fff" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: "800", color: C.text, marginTop: S.md }}>CampCart</Text>
          <Muted>Buy and sell on campus</Muted>
        </View>
        <Button title="Continue with Google" icon="logo-google" variant="secondary" busy={googleBusy} disabled={busy} onPress={google} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm, marginVertical: S.lg }}>
          <View style={{ flex: 1, height: 1, backgroundColor: C.border }} /><Muted>or use email</Muted><View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
        </View>
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
        <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
        <InlineError message={error} />
        <Button title="Log in" onPress={submit} busy={busy} disabled={googleBusy} />
        <Link href="/forgot-password" style={{ color: C.brand, textAlign: "center", marginTop: S.lg, fontWeight: "600" }}>Forgot password?</Link>
        <View style={{ flexDirection: "row", justifyContent: "center", marginTop: S.xl }}>
          <Muted>New to CampCart? </Muted>
          <Link href="/register" style={{ color: C.brand, fontWeight: "700" }}>Create an account</Link>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
