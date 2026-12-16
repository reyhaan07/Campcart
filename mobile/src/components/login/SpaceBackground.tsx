import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

/** Full-screen night sky: deep navy-to-violet gradient, purple nebula haze, seeded stars and a few sparkles. */
const W = 400;
const H = 900;

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r} Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} ` +
  `Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r} Z`;

function SpaceBackgroundImpl() {
  const stars = useMemo(() => {
    const r = rng(42);
    return Array.from({ length: 170 }, () => {
      const big = r() > 0.93;
      return { x: r() * W, y: r() * H * 0.78, r: big ? 0.9 + r() * 0.8 : 0.3 + r() * 0.55, o: 0.35 + r() * 0.6, blue: r() > 0.7 };
    });
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#05061A" />
            <Stop offset="0.45" stopColor="#0B0A26" />
            <Stop offset="1" stopColor="#06060F" />
          </LinearGradient>
          <RadialGradient id="nebulaA" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#7C5CFF" stopOpacity="0.38" />
            <Stop offset="1" stopColor="#7C5CFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="nebulaB" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#B06CFF" stopOpacity="0.30" />
            <Stop offset="1" stopColor="#B06CFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="nebulaC" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#3B4BFF" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#3B4BFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#9DB4FF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={W} height={H} fill="url(#sky)" />
        {/* nebula haze: top right wisp, the band above the horizon, and a low glow behind the buttons */}
        <Ellipse cx="330" cy="150" rx="190" ry="70" fill="url(#nebulaA)" transform="rotate(-18 330 150)" />
        <Ellipse cx="90" cy="300" rx="200" ry="55" fill="url(#nebulaC)" transform="rotate(12 90 300)" />
        <Ellipse cx="220" cy="360" rx="260" ry="60" fill="url(#nebulaB)" transform="rotate(-6 220 360)" />
        <Ellipse cx="200" cy="700" rx="230" ry="90" fill="url(#nebulaA)" opacity="0.55" />
        <G>
          {stars.map((s, i) => (
            <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.blue ? "#BFD0FF" : "#FFFFFF"} opacity={s.o} />
          ))}
        </G>
        {[[62, 88, 7], [318, 112, 5], [356, 46, 4], [28, 238, 4]].map(([x, y, r], i) => (
          <G key={i}>
            <Circle cx={x} cy={y} r={r * 1.6} fill="url(#glow)" opacity="0.35" />
            <Path d={sparkle(x, y, r)} fill="#E8EEFF" opacity="0.85" />
          </G>
        ))}
      </Svg>
    </View>
  );
}

export const SpaceBackground = memo(SpaceBackgroundImpl);
