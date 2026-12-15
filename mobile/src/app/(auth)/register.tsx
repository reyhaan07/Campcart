import { useState } from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { Body, Button, Checkbox, InlineError, Input, Notice, Screen } from "@/components/ui";
import { C } from "@/components/theme";

const PHONE = /^\+?[0-9]{10,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Register() {
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", confirm: "" });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const validate = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = "Enter your full name.";
    if (!EMAIL.test(f.email.trim())) e.email = "Enter a valid email.";
    if (!PHONE.test(f.phone.replace(/\s/g, ""))) e.phone = "Enter a 10-digit mobile number.";
    if (f.password.length < 8) e.password = "Use at least 8 characters.";
    else if (!/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = "Use letters and at least one number.";
    if (f.confirm !== f.password) e.confirm = "Passwords do not match.";
    if (!terms) e.terms = "You must accept the terms to continue.";
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.auth.signUp({
      email: f.email.trim().toLowerCase(),
      password: f.password,
      options: {
        // The database trigger reads these to create the profile. Role is NOT taken from here:
        // every new account is a buyer, and seller/admin access is granted by an administrator.
        data: { full_name: f.name.trim(), phone: f.phone.replace(/\s/g, ""), accepted_terms: "true" },
        emailRedirectTo: Linking.createURL("/login"),
      },
    });
    setBusy(false);
    if (e) return setError(e.message);
    if (!data.session) setSent(true); // email confirmation is on: user must verify first
  };

  if (sent) {
    return (
      <Screen>
        <Notice tone="good">Check {f.email} for a confirmation link. After confirming, come back and log in.</Notice>
        <Button title="Back to login" onPress={() => router.replace("/login")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Input label="Full name" value={f.name} onChangeText={set("name")} autoComplete="name" error={errors.name} />
      <Input label="Email" value={f.email} onChangeText={set("email")} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={errors.email} />
      <Input label="Mobile number" value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" error={errors.phone} />
      <Input label="Password" value={f.password} onChangeText={set("password")} secureTextEntry autoComplete="new-password" error={errors.password} hint="At least 8 characters with a number" />
      <Input label="Confirm password" value={f.confirm} onChangeText={set("confirm")} secureTextEntry autoComplete="new-password" error={errors.confirm} />
      <Checkbox checked={terms} onChange={setTerms}>
        <Body>I agree to the CampCart terms of use and privacy policy, and confirm I am a student or staff member of the campus.</Body>
      </Checkbox>
      {errors.terms && <Text style={{ color: C.danger, fontSize: 12, marginBottom: 8 }}>{errors.terms}</Text>}
      <InlineError message={error} />
      <Button title="Create account" onPress={submit} busy={busy} />
    </Screen>
  );
}
