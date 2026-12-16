import { memo, useMemo } from "react";
import { View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

/** The planet's curved horizon at night: blue-violet atmosphere rim, city lights, and a sunrise flare on the right. */
const VW = 400;
const VH = 190;
const CX = 200;
const CY = 450;
const R = 420; // top of the planet sits at y = 30

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function EarthImpl({ width }: { width: number }) {
  const lights = useMemo(() => {
    const r = rng(7);
    const pts: { x: number; y: number; r: number; o: number }[] = [];
    // clusters of city lights along a few "coastlines"
    const clusters = [[60, 96], [105, 78], [150, 92], [205, 62], [250, 82], [300, 76], [35, 120], [180, 112], [340, 98]];
    for (const [cx, cy] of clusters) {
      for (let i = 0; i < 26; i++) {
        const x = cx + (r() - 0.5) * 60;
        const y = cy + (r() - 0.5) * 26;
        const top = CY - Math.sqrt(Math.max(0, R * R - (x - CX) ** 2));
        if (y > top + 6) pts.push({ x, y, r: 0.35 + r() * 0.9, o: 0.4 + r() * 0.6 });
      }
    }
    return pts;
  }, []);

  return (
    <View style={{ width, height: (width * VH) / VW }} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox={`0 0 ${VW} ${VH}`}>
        <Defs>
          <LinearGradient id="land" x1="0" y1="30" x2="0" y2="450" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#2B3870" stopOpacity="1" />
            <Stop offset="0.12" stopColor="#1A2352" stopOpacity="1" />
            <Stop offset="0.3" stopColor="#0E1233" stopOpacity="0" />
          </LinearGradient>
          <RadialGradient id="dayside" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#7B8FD0" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#7B8FD0" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="rim" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#3D7BFF" stopOpacity="0.1" />
            <Stop offset="0.3" stopColor="#6E8CFF" />
            <Stop offset="0.62" stopColor="#B9A6FF" />
            <Stop offset="0.8" stopColor="#FFD58A" />
            <Stop offset="1" stopColor="#FF9F43" stopOpacity="0.4" />
          </LinearGradient>
          <RadialGradient id="haze" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#8B7BFF" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#8B7BFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.12" stopColor="#FFF3C4" />
            <Stop offset="0.35" stopColor="#FFB547" stopOpacity="0.65" />
            <Stop offset="1" stopColor="#FF8A00" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="streak" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFC56B" stopOpacity="0" />
            <Stop offset="0.5" stopColor="#FFE9B8" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#FFC56B" stopOpacity="0" />
          </LinearGradient>
          <ClipPath id="planet">
            <Circle cx={CX} cy={CY} r={R} />
          </ClipPath>
        </Defs>

        {/* atmosphere glow above the horizon */}
        <Ellipse cx="220" cy="34" rx="240" ry="26" fill="url(#haze)" />
        <Circle cx={CX} cy={CY} r={R + 6} fill="none" stroke="url(#rim)" strokeWidth="10" opacity="0.25" />
        <Circle cx={CX} cy={CY} r={R} fill="url(#land)" />
        <G clipPath="url(#planet)">
          <Ellipse cx="300" cy="60" rx="150" ry="40" fill="url(#dayside)" />
          {/* faint cloud bands */}
          <Path d="M-10 92 C80 70 160 60 230 56 S360 62 420 84" stroke="#9FB2E8" strokeOpacity="0.10" strokeWidth="8" fill="none" />
          <Path d="M-10 122 C90 100 170 92 260 92 S380 100 420 116" stroke="#9FB2E8" strokeOpacity="0.06" strokeWidth="12" fill="none" />
          {lights.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#FFC765" opacity={p.o * Math.max(0, 1 - (p.y - 50) / 110)} />)}
        </G>
        <Circle cx={CX} cy={CY} r={R} fill="none" stroke="url(#rim)" strokeWidth="2.2" />
        {/* sunrise */}
        <Ellipse cx="318" cy="47" rx="46" ry="30" fill="url(#sun)" />
        <Rect x="230" y="45.8" width="176" height="2.4" fill="url(#streak)" />
      </Svg>
    </View>
  );
}

export const Earth = memo(EarthImpl);
