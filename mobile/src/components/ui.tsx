import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C, F, R, S, STATUS_TONE } from "./theme";
import { SpaceScene } from "./SpaceScene";
import { AnimatedIcon, type AnimName } from "./AnimatedIcon";
import { label, money } from "@/lib/format";

// ---------------------------------------------------------------- layout
export function Screen({ children, refreshing, onRefresh, padded = true, footer }:
  { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; padded?: boolean; footer?: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SpaceScene />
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

/** Night-sky backdrop for screens that don't use <Screen> (lists built on FlatList). */
export function Backdrop({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, backgroundColor: C.bg }}><SpaceScene />{children}</View>;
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
      {typeof value === "string" || typeof value === "number" ? <Text style={[st.body, { fontFamily: F.semibold, flexShrink: 1, textAlign: "right" }]}>{value}</Text> : value}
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
    primary: { bg: C.brand, fg: C.onBrand, border: C.brand },
    secondary: { bg: C.card, fg: C.text, border: C.border },
    danger: { bg: C.dangerSoft, fg: C.danger, border: "rgba(248,113,113,0.4)" },
    ghost: { bg: "transparent", fg: C.brand, border: "transparent" },
  }[variant];
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [st.btn, variant === "primary" && st.btnGlow, { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}>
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
        <TextInput placeholderTextColor={C.faint} accessibilityLabel={l}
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
      <Text style={{ color: active ? C.onBrand : C.text, fontSize: 13, fontFamily: F.medium }}>{l}</Text>
    </Pressable>
  );
}

export function Stepper({ value, onChange, min = 1, max }: { value: number; onChange: (n: number) => void; min?: number; max: number }) {
  return (
    <View style={st.stepper}>
      <Pressable accessibilityLabel="Decrease quantity" disabled={value <= min} onPress={() => onChange(value - 1)} style={st.stepBtn}>
        <Ionicons name="remove" size={18} color={value <= min ? C.faint : C.text} />
      </Pressable>
      <Text style={{ minWidth: 28, textAlign: "center", fontFamily: F.semibold, color: C.text }}>{value}</Text>
      <Pressable accessibilityLabel="Increase quantity" disabled={value >= max} onPress={() => onChange(value + 1)} style={st.stepBtn}>
        <Ionicons name="add" size={18} color={value >= max ? C.faint : C.text} />
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- feedback
export function Badge({ status, text }: { status?: string; text?: string }) {
  const t = (status && STATUS_TONE[status]) || { fg: C.muted, bg: C.surface };
  return <View style={[st.badge, { backgroundColor: t.bg }]}><Text style={{ color: t.fg, fontSize: 12, fontFamily: F.semibold }}>{text ?? label(status)}</Text></View>;
}

export function Price({ price, discount, size = 15 }: { price: number; discount?: number | null; size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
      <Text style={{ fontSize: size, fontFamily: F.bold, color: C.brand }}>{money(discount ?? price)}</Text>
      {discount ? <Text style={{ fontSize: size - 3, color: C.muted, textDecorationLine: "line-through" }}>{money(price)}</Text> : null}
    </View>
  );
}

/**
 * Spinner. If loading takes more than a few seconds it explains why: the API runs on a free server
 * that sleeps when nobody uses it and needs up to a minute to wake. `full` adds the space backdrop
 * for whole-screen loads (app start, sign-in).
 */
export function Loading({ full }: { full?: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t); }, []);
  const body = (
    <View style={st.center} accessibilityRole="progressbar" accessibilityLabel="Loading">
      <AnimatedIcon name="loading" size={56} />
      {slow && (
        <View style={{ marginTop: S.lg, maxWidth: 300, padding: S.md, borderRadius: R.lg, backgroundColor: "rgba(6,6,15,0.78)", borderWidth: 1, borderColor: C.border }} accessibilityLiveRegion="polite">
          <Text style={[st.h2, { textAlign: "center", fontSize: 16 }]}>Waking up CampCart…</Text>
          <Muted style={{ textAlign: "center", marginTop: 4 }}>The first open after a quiet spell can take up to a minute. Hang on, it’ll load by itself.</Muted>
        </View>
      )}
    </View>
  );
  return full ? <Backdrop>{body}</Backdrop> : body;
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={st.center}>
      <View style={[st.card, st.glassPanel]}>
        <AnimatedIcon name="no-internet" size={64} />
        <Body style={{ textAlign: "center", marginVertical: S.md }}>{message}</Body>
        {onRetry && <Button title="Try again" onPress={onRetry} />}
      </View>
    </View>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return <View accessibilityRole="alert" style={st.inlineError}><Ionicons name="alert-circle" size={18} color={C.danger} /><Text style={{ color: C.danger, flex: 1, fontFamily: F.regular }}>{message}</Text></View>;
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "info" | "good" | "danger"; children: ReactNode }) {
  const t = { warn: [C.warn, C.warnSoft], info: [C.info, C.infoSoft], good: [C.good, C.goodSoft], danger: [C.danger, C.dangerSoft] }[tone];
  return (
    <View style={[st.notice, { backgroundColor: t[1], borderColor: `${t[0]}55` }, tone === "good" && st.noticeRow]}>
      {tone === "good" && <AnimatedIcon name="success" size={22} color={t[0]} />}
      <Text style={{ color: t[0], lineHeight: 20, fontFamily: F.regular, flex: tone === "good" ? 1 : undefined }}>{children}</Text>
    </View>
  );
}

// Which animation each empty-state icon gets.
const EMPTY_ANIM: Partial<Record<keyof typeof Ionicons.glyphMap, AnimName>> = {
  "cart-outline": "cart-empty", "receipt-outline": "no-orders", "search-outline": "not-found",
  "notifications-outline": "no-notifications", "heart-outline": "wishlist-empty", "storefront-outline": "no-products",
  "cube-outline": "no-products", "happy-outline": "no-complaints", "chatbubbles-outline": "support-empty",
};

export function Empty({ icon = "storefront-outline", anim, title, text, action }:
  { icon?: keyof typeof Ionicons.glyphMap; anim?: AnimName; title: string; text?: string; action?: ReactNode }) {
  const a = anim ?? EMPTY_ANIM[icon];
  return (
    <View style={[st.center, { paddingVertical: 48 }]}>
      {a ? <AnimatedIcon name={a} size={72} /> : <Ionicons name={icon} size={44} color={C.faint} />}
      <Text style={[st.h2, { marginTop: S.md, textAlign: "center" }]}>{title}</Text>
      {text && <Muted style={{ textAlign: "center", marginTop: 4 }}>{text}</Muted>}
      {action && <View style={{ marginTop: S.lg }}>{action}</View>}
    </View>
  );
}

/** A big animated moment: order placed, payment sent, product submitted, order completed. */
export function Celebrate({ anim = "celebrate", title, children }: { anim?: AnimName; title: string; children?: ReactNode }) {
  return (
    <View style={[st.card, st.celebrate]} accessibilityRole="summary">
      <AnimatedIcon name={anim} size={64} />
      <View style={{ flex: 1 }}>
        <Text style={[st.h2, { marginTop: 0 }]}>{title}</Text>
        {children ? <Muted style={{ marginTop: 2 }}>{children}</Muted> : null}
      </View>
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
  card: {
    backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, borderWidth: 1, borderColor: C.border, marginBottom: S.md,
    boxShadow: "0 0 18px rgba(124,92,255,0.12), inset 0 1px 0 rgba(255,255,255,0.06)",
  },
  glassPanel: { alignItems: "center", paddingVertical: S.xl, paddingHorizontal: S.xl, backgroundColor: C.cardStrong, maxWidth: 360 },
  h1: { fontSize: 24, fontFamily: F.bold, color: C.text, marginBottom: S.sm },
  h2: { fontSize: 18, fontFamily: F.semibold, color: C.text },
  h2row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: S.lg, marginBottom: S.sm },
  body: { fontSize: 15, color: C.text, lineHeight: 22, fontFamily: F.regular },
  muted: { fontSize: 13, color: C.muted, lineHeight: 19, fontFamily: F.regular },
  label: { fontSize: 13, fontFamily: F.medium, color: C.muted, marginBottom: 6 },
  input: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: R.md, paddingHorizontal: S.md, paddingVertical: 12,
    fontSize: 15, color: C.text, fontFamily: F.regular,
  },
  fieldError: { color: C.danger, fontSize: 12, marginTop: 4, fontFamily: F.regular },
  btn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderRadius: R.lg, borderWidth: 1, paddingVertical: 13, paddingHorizontal: S.lg, minHeight: 50 },
  btnGlow: { boxShadow: "0 0 18px rgba(255,194,26,0.30)" },
  btnText: { fontSize: 15, fontFamily: F.semibold },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.card },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: S.xl, minHeight: 240 },
  inlineError: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: C.dangerSoft, padding: S.md, borderRadius: R.md, marginBottom: S.md },
  notice: { padding: S.md, borderRadius: R.md, marginBottom: S.md, borderWidth: 1 },
  noticeRow: { flexDirection: "row", alignItems: "center", gap: S.sm },
  celebrate: { flexDirection: "row", alignItems: "center", gap: S.md, marginBottom: S.md, backgroundColor: C.cardStrong, borderColor: "rgba(255,194,26,0.35)" },
  kv: { flexDirection: "row", justifyContent: "space-between", gap: S.md, paddingVertical: 6 },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: C.border, borderRadius: R.sm, backgroundColor: C.surface },
  stepBtn: { padding: 8 },
  footer: {
    position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: C.cardStrong, borderTopWidth: 1, borderTopColor: C.border,
    padding: S.lg, paddingBottom: 28,
  },
});
