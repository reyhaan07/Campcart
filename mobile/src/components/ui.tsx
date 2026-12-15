import type { ReactNode } from "react";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C, R, S, STATUS_TONE } from "./theme";
import { label, money } from "@/lib/format";

// ---------------------------------------------------------------- layout
export function Screen({ children, refreshing, onRefresh, padded = true, footer }:
  { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; padded?: boolean; footer?: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={[padded && { padding: S.lg }, { paddingBottom: footer ? 120 : 40 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.brand} /> : undefined}>
        {children}
      </ScrollView>
      {footer && <View style={st.footer}>{footer}</View>}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.card, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) { return <Text style={st.h1}>{children}</Text>; }
export function H2({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <View style={st.h2row}><Text style={st.h2}>{children}</Text>{right}</View>;
}
export function Muted({ children, style }: { children: ReactNode; style?: object }) { return <Text style={[st.muted, style]}>{children}</Text>; }
export function Body({ children, style }: { children: ReactNode; style?: object }) { return <Text style={[st.body, style]}>{children}</Text>; }

export function Row({ label: l, value }: { label: string; value: ReactNode }) {
  return (
    <View style={st.kv}>
      <Text style={st.muted}>{l}</Text>
      {typeof value === "string" || typeof value === "number" ? <Text style={[st.body, { fontWeight: "600", flexShrink: 1, textAlign: "right" }]}>{value}</Text> : value}
    </View>
  );
}

// ---------------------------------------------------------------- controls
type BtnVariant = "primary" | "secondary" | "danger" | "ghost";
export function Button({ title, onPress, variant = "primary", busy, disabled, icon, style }: {
  title: string; onPress: () => void; variant?: BtnVariant; busy?: boolean; disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap; style?: StyleProp<ViewStyle>;
}) {
  const v = {
    primary: { bg: C.brand, fg: "#fff", border: C.brand },
    secondary: { bg: "#fff", fg: C.text, border: C.border },
    danger: { bg: "#fff", fg: C.danger, border: "#FECACA" },
    ghost: { bg: "transparent", fg: C.brand, border: "transparent" },
  }[variant];
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [st.btn, { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {busy ? <ActivityIndicator color={v.fg} /> : (
        <>
          {icon && <Ionicons name={icon} size={18} color={v.fg} />}
          <Text style={[st.btnText, { color: v.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Input({ label: l, error, hint, style, ...rest }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
    return (
      <View style={{ marginBottom: S.md }}>
        <Text style={st.label}>{l}</Text>
        <TextInput placeholderTextColor="#94A3B8" accessibilityLabel={l}
          style={[st.input, rest.multiline && { minHeight: 90, textAlignVertical: "top" }, error ? { borderColor: C.danger } : null, style]} {...rest} />
        {error ? <Text style={st.fieldError}>{error}</Text> : hint ? <Muted style={{ marginTop: 4 }}>{hint}</Muted> : null}
      </View>
    );
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={{ flexDirection: "row", gap: S.sm, alignItems: "flex-start", marginVertical: S.sm }}>
      <Ionicons name={checked ? "checkbox" : "square-outline"} size={22} color={checked ? C.brand : C.muted} />
      <View style={{ flex: 1 }}>{typeof children === "string" ? <Body>{children}</Body> : children}</View>
    </Pressable>
  );
}

export function Chip({ label: l, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}
      style={[st.chip, active && { backgroundColor: C.brand, borderColor: C.brand }]}>
      <Text style={{ color: active ? "#fff" : C.text, fontSize: 13, fontWeight: "500" }}>{l}</Text>
    </Pressable>
  );
}

export function Stepper({ value, onChange, min = 1, max }: { value: number; onChange: (n: number) => void; min?: number; max: number }) {
  return (
    <View style={st.stepper}>
      <Pressable accessibilityLabel="Decrease quantity" disabled={value <= min} onPress={() => onChange(value - 1)} style={st.stepBtn}>
        <Ionicons name="remove" size={18} color={value <= min ? "#CBD5E1" : C.text} />
      </Pressable>
      <Text style={{ minWidth: 28, textAlign: "center", fontWeight: "600" }}>{value}</Text>
      <Pressable accessibilityLabel="Increase quantity" disabled={value >= max} onPress={() => onChange(value + 1)} style={st.stepBtn}>
        <Ionicons name="add" size={18} color={value >= max ? "#CBD5E1" : C.text} />
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- feedback
export function Badge({ status, text }: { status?: string; text?: string }) {
  const t = (status && STATUS_TONE[status]) || { fg: C.muted, bg: "#F1F5F9" };
  return <View style={[st.badge, { backgroundColor: t.bg }]}><Text style={{ color: t.fg, fontSize: 12, fontWeight: "600" }}>{text ?? label(status)}</Text></View>;
}

export function Price({ price, discount, size = 15 }: { price: number; discount?: number | null; size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
      <Text style={{ fontSize: size, fontWeight: "700", color: C.text }}>{money(discount ?? price)}</Text>
      {discount ? <Text style={{ fontSize: size - 3, color: C.muted, textDecorationLine: "line-through" }}>{money(price)}</Text> : null}
    </View>
  );
}

export function Loading() {
  return <View style={st.center}><ActivityIndicator color={C.brand} size="large" /></View>;
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={st.center}>
      <Ionicons name="cloud-offline-outline" size={40} color={C.muted} />
      <Body style={{ textAlign: "center", marginVertical: S.md }}>{message}</Body>
      {onRetry && <Button title="Try again" variant="secondary" onPress={onRetry} />}
    </View>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return <View accessibilityRole="alert" style={st.inlineError}><Ionicons name="alert-circle" size={18} color={C.danger} /><Text style={{ color: C.danger, flex: 1 }}>{message}</Text></View>;
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "info" | "good" | "danger"; children: ReactNode }) {
  const t = { warn: [C.warn, C.warnSoft], info: [C.info, C.infoSoft], good: [C.good, C.goodSoft], danger: [C.danger, C.dangerSoft] }[tone];
  return <View style={[st.notice, { backgroundColor: t[1] }]}><Text style={{ color: t[0], lineHeight: 20 }}>{children}</Text></View>;
}

export function Empty({ icon = "file-tray-outline", title, text, action }:
  { icon?: keyof typeof Ionicons.glyphMap; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={[st.center, { paddingVertical: 48 }]}>
      <Ionicons name={icon} size={44} color="#CBD5E1" />
      <Text style={[st.h2, { marginTop: S.md, textAlign: "center" }]}>{title}</Text>
      {text && <Muted style={{ textAlign: "center", marginTop: 4 }}>{text}</Muted>}
      {action && <View style={{ marginTop: S.lg }}>{action}</View>}
    </View>
  );
}

/** Renders loading / error / content consistently. */
export function Load<T>({ state, children }: { state: { data: T | null; error: string | null; reload: () => void }; children: (d: T) => ReactNode }) {
  if (state.error && !state.data) return <ErrorView message={state.error} onRetry={state.reload} />;
  if (!state.data) return <Loading />;
  return <>{children(state.data)}</>;
}

export const st = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, marginBottom: S.md },
  h1: { fontSize: 24, fontWeight: "700", color: C.text, marginBottom: S.sm },
  h2: { fontSize: 17, fontWeight: "700", color: C.text },
  h2row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: S.lg, marginBottom: S.sm },
  body: { fontSize: 15, color: C.text, lineHeight: 21 },
  muted: { fontSize: 13, color: C.muted, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: "600", color: C.text, marginBottom: 6 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: C.border, borderRadius: R.md, paddingHorizontal: S.md, paddingVertical: 12, fontSize: 15, color: C.text },
  fieldError: { color: C.danger, fontSize: 12, marginTop: 4 },
  btn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderRadius: R.md, borderWidth: 1, paddingVertical: 13, paddingHorizontal: S.lg, minHeight: 48 },
  btnText: { fontSize: 15, fontWeight: "600" },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: "#fff" },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: S.xl, minHeight: 240 },
  inlineError: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: C.dangerSoft, padding: S.md, borderRadius: R.md, marginBottom: S.md },
  notice: { padding: S.md, borderRadius: R.md, marginBottom: S.md },
  kv: { flexDirection: "row", justifyContent: "space-between", gap: S.md, paddingVertical: 6 },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: C.border, borderRadius: R.sm },
  stepBtn: { padding: 8 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#fff", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, padding: S.lg, paddingBottom: 28 },
});
