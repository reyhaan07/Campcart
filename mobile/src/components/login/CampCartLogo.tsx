import { memo } from "react";
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";

/** CampCart emblem: a gold onion-dome badge holding a pine forest and an A-frame cabin. Vector, so it stays sharp. */
const DOME =
  "M100 2 C105 9 110 13 106 21 C103 26 106 30 113 33 " +
  "C120 36 126 38 130 44 C134 50 140 50 146 54 " +
  "C170 70 186 98 186 130 C186 170 150 200 100 200 C50 200 14 170 14 130 C14 98 30 70 54 54 " +
  "C60 50 66 50 70 44 C74 38 80 36 87 33 C94 30 97 26 94 21 C90 13 95 9 100 2 Z";

const pine = (x: number, base: number, h: number, w: number) => {
  // three stacked tiers
  const t = h / 3;
  return [0, 1, 2].map((i) => {
    const top = base - h + i * t * 0.72;
    const bottom = top + t * 1.35;
    const half = (w / 2) * (0.55 + i * 0.25);
    return `M${x} ${top} L${x + half} ${bottom} L${x - half} ${bottom} Z`;
  }).join(" ") + ` M${x - 1.2} ${base} L${x + 1.2} ${base} L${x + 1.2} ${base - 4} L${x - 1.2} ${base - 4} Z`;
};

// A-frame seen at an angle: front gable A(86,84)-(48,192)-(112,192); roof slope A-B(146,104)-C(180,190)-(112,192)
const ROOF_TOP = [[86, 84], [146, 104]];
const ROOF_BOTTOM = [[112, 192], [180, 190]];
const stripes = Array.from({ length: 7 }, (_, i) => {
  const t = (i + 1) / 8;
  const lerp = (a: number[], b: number[]) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const [x1, y1] = lerp(ROOF_TOP[0], ROOF_TOP[1]);
  const [x2, y2] = lerp(ROOF_BOTTOM[0], ROOF_BOTTOM[1]);
  return { x1, y1, x2, y2 };
});

function CampCartLogoImpl({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 1.02} viewBox="0 0 200 204" accessibilityLabel="CampCart logo">
      <Defs>
        <RadialGradient id="domeFill" cx="0.5" cy="0.38" r="0.62">
          <Stop offset="0" stopColor="#FFF4CF" />
          <Stop offset="0.45" stopColor="#FBD670" />
          <Stop offset="1" stopColor="#D8961C" />
        </RadialGradient>
        <LinearGradient id="roofFill" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE08A" />
          <Stop offset="1" stopColor="#E5A325" />
        </LinearGradient>
        <LinearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#E2A83A" />
          <Stop offset="1" stopColor="#B87A17" />
        </LinearGradient>
        <RadialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0.55" stopColor="#FFC21A" stopOpacity="0.28" />
          <Stop offset="1" stopColor="#FFC21A" stopOpacity="0" />
        </RadialGradient>
        <ClipPath id="domeClip"><Path d={DOME} /></ClipPath>
      </Defs>

      {/* soft halo so the badge glows against the night sky */}
      <Circle cx="100" cy="120" r="100" fill="url(#halo)" />
      <Path d={DOME} fill="url(#domeFill)" />

      <G clipPath="url(#domeClip)">
        {/* distant forest, light gold */}
        <Path d={[40, 62, 84, 106, 128, 150, 168].map((x, i) => pine(x, 128, 46 + (i % 3) * 10, 26)).join(" ")} fill="#EDB843" opacity="0.75" />
        {/* nearer forest, amber */}
        <Path d={[30, 52, 74, 128, 150, 172].map((x, i) => pine(x, 160, 58 + (i % 2) * 12, 30)).join(" ")} fill="#C8851A" opacity="0.85" />
        {/* dark pines framing the cabin */}
        <Path d={[pine(26, 196, 84, 30), pine(42, 196, 62, 24), pine(176, 196, 92, 30)].join(" ")} fill="#1A1206" />
        <Rect x="0" y="188" width="200" height="20" fill="#1A1206" />
      </G>

      {/* A-frame cabin */}
      <G stroke="#1A1206" strokeWidth="3" strokeLinejoin="round">
        <Polygon points="86,84 146,104 180,190 112,192" fill="url(#roofFill)" />
        {stripes.map((s, i) => <Line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} strokeWidth="3.2" />)}
        <Polygon points="86,84 112,192 48,192" fill="url(#wall)" />
      </G>
      {/* planks */}
      <G stroke="#8A5A10" strokeWidth="1.1" opacity="0.7">
        {[118, 134, 150, 166, 180].map((y) => {
          const t = (y - 84) / 108;
          return <Line key={y} x1={86 - 38 * t + 1.5} y1={y} x2={86 + 26 * t - 1} y2={y} />;
        })}
      </G>
      <Circle cx="86" cy="122" r="5.5" fill="#7FD3E8" stroke="#1A1206" strokeWidth="2.2" />
      <Rect x="61" y="160" width="11" height="11" fill="#7FD3E8" stroke="#1A1206" strokeWidth="2" />
      <Rect x="94" y="160" width="10" height="11" fill="#7FD3E8" stroke="#1A1206" strokeWidth="2" />
      <Rect x="78" y="158" width="11" height="34" fill="#3B3F46" stroke="#1A1206" strokeWidth="2" />
      <Rect x="74" y="191" width="19" height="4" fill="#1A1206" />
    </Svg>
  );
}

export const CampCartLogo = memo(CampCartLogoImpl);
