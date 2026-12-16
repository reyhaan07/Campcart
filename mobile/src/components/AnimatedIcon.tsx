import { useEffect, useState } from "react";
import { Animated, Easing, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import LottieView from "lottie-react-native";
import { LOTTIE, type AnimName } from "../../assets/lottie";
import { useReduceMotion } from "@/lib/motion";
import { C } from "./theme";

export type { AnimName };

/**
 * One animated icon. If a LottieFiles animation for `name` is in assets/lottie it plays that;
 * otherwise a built-in Ionicon with its own motion stands in. Loops for idle states (empty, loading),
 * plays once for moments (success, tab tap). `playKey` replays a one-shot animation when it changes.
 * With "reduce motion" on, the icon stays still.
 */
type Motion = "float" | "sway" | "ring" | "beat" | "pop" | "spin" | "bounce";
const FALLBACK: Record<AnimName, { icon: keyof typeof Ionicons.glyphMap; motion: Motion; color?: string }> = {
  "cart-empty": { icon: "cart-outline", motion: "float" },
  "no-orders": { icon: "receipt-outline", motion: "float" },
  "not-found": { icon: "search-outline", motion: "sway" },
  "no-notifications": { icon: "notifications-outline", motion: "ring" },
  "wishlist-empty": { icon: "heart-outline", motion: "beat" },
  "no-products": { icon: "storefront-outline", motion: "float" },
  "no-complaints": { icon: "happy-outline", motion: "float" },
  "support-empty": { icon: "chatbubbles-outline", motion: "float" },
  success: { icon: "checkmark-circle", motion: "pop", color: C.good },
  "payment-done": { icon: "wallet", motion: "pop", color: C.good },
  "upload-done": { icon: "cloud-done", motion: "pop", color: C.violet },
  celebrate: { icon: "sparkles", motion: "pop", color: C.brand },
  loading: { icon: "planet-outline", motion: "spin", color: C.brand },
  "no-internet": { icon: "cloud-offline-outline", motion: "sway", color: C.violet },
  "tab-home": { icon: "home-outline", motion: "bounce" },
  "tab-search": { icon: "search-outline", motion: "bounce" },
  "tab-cart": { icon: "cart-outline", motion: "bounce" },
  "tab-orders": { icon: "receipt-outline", motion: "bounce" },
  "tab-profile": { icon: "person-outline", motion: "bounce" },
};
const ONE_SHOT: Motion[] = ["pop", "bounce"];
const native = Platform.OS !== "web";

export function AnimatedIcon({ name, size = 44, color, playKey, style, label }: {
  name: AnimName; size?: number; color?: string; playKey?: string | number | boolean;
  style?: StyleProp<ViewStyle>; label?: string;
}) {
  const reduce = useReduceMotion();
  const fb = FALLBACK[name];
  const once = ONE_SHOT.includes(fb.motion);
  const src = LOTTIE[name];
  const a11y = label ? { accessible: true, accessibilityLabel: label } : { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const };

  if (src) {
    return (
      <View style={[{ width: size, height: size }, style]} pointerEvents="none" {...a11y}>
        <LottieView key={String(playKey)} source={src} autoPlay={!reduce} loop={!once} progress={reduce ? 1 : undefined}
          style={{ width: size, height: size }} webStyle={{ width: size, height: size }} resizeMode="contain" />
      </View>
    );
  }
  return (
    <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, style]} pointerEvents="none" {...a11y}>
      <Moving motion={reduce ? null : fb.motion} playKey={playKey}>
        <Ionicons name={fb.icon} size={size * 0.9} color={color ?? fb.color ?? C.faint} />
      </Moving>
    </View>
  );
}

function Moving({ motion, playKey, children }: { motion: Motion | null; playKey?: unknown; children: React.ReactNode }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motion) return;
    v.setValue(0);
    const t = (toValue: number, duration: number, easing = Easing.inOut(Easing.quad)) =>
      Animated.timing(v, { toValue, duration, easing, useNativeDriver: native });
    const anim = {
      float: Animated.loop(Animated.sequence([t(1, 1400), t(0, 1400)])),
      sway: Animated.loop(Animated.sequence([t(1, 900), t(-1, 1800), t(0, 900), Animated.delay(600)])),
      ring: Animated.loop(Animated.sequence([t(1, 90), t(-1, 180), t(1, 180), t(-1, 180), t(0, 90), Animated.delay(1800)])),
      beat: Animated.loop(Animated.sequence([t(1, 160), t(0, 200), t(1, 160), t(0, 300), Animated.delay(900)])),
      pop: Animated.spring(v, { toValue: 1, friction: 4, tension: 80, useNativeDriver: native }),
      spin: Animated.loop(t(1, 1400, Easing.linear)),
      bounce: Animated.sequence([t(1, 140, Easing.out(Easing.quad)), Animated.spring(v, { toValue: 0, friction: 3, tension: 120, useNativeDriver: native })]),
    }[motion];
    anim.start();
    return () => anim.stop();
  }, [motion, playKey, v]);

  if (!motion) return <>{children}</>;
  const r = (out: number[] | string[]) => v.interpolate({ inputRange: [-1, 0, 1], outputRange: out as number[] });
  const transform = {
    float: [{ translateY: r([4, 4, -6]) }],
    sway: [{ rotate: r(["-14deg", "0deg", "14deg"]) }],
    ring: [{ rotate: r(["-18deg", "0deg", "18deg"]) }],
    beat: [{ scale: r([1, 1, 1.18]) }],
    pop: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-30deg", "0deg"] }) }],
    spin: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
    bounce: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }],
  }[motion];
  return <Animated.View style={{ transform: transform as never }}>{children}</Animated.View>;
}
