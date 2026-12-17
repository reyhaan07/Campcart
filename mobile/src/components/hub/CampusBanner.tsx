import { memo } from "react";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";

/**
 * Banner art for the campus home: a brick college hall with a clock tower on a sunny day,
 * clouds, hills and trees. Drawn in code (vector), so it is sharp on any screen.
 */
function CampusBannerArt({ width, height }: { width: number; height: number }) {
  // Hall: centred at x≈255 of a 360×150 canvas; tower above the entrance.
  const windows: { x: number; y: number }[] = [];
  for (const row of [92, 112]) for (const x of [196, 210, 224, 286, 300, 314]) windows.push({ x, y: row });
  return (
    <Svg width={width} height={height} viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#3D7BE0" />
          <Stop offset="0.55" stopColor="#7DB2F2" />
          <Stop offset="1" stopColor="#CFE4FB" />
        </LinearGradient>
        <LinearGradient id="brick" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#B4583A" />
          <Stop offset="1" stopColor="#8E3F28" />
        </LinearGradient>
        <LinearGradient id="roof" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#5A3A2E" />
          <Stop offset="1" stopColor="#3F2820" />
        </LinearGradient>
        <LinearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#7CC36A" />
          <Stop offset="1" stopColor="#4E9A47" />
        </LinearGradient>
      </Defs>
      <Rect width="360" height="150" fill="url(#sky)" />
      {/* clouds */}
      <G fill="#FFFFFF" opacity={0.92}>
        <Ellipse cx="300" cy="26" rx="20" ry="8" /><Ellipse cx="315" cy="22" rx="14" ry="9" /><Ellipse cx="288" cy="24" rx="10" ry="7" />
        <Ellipse cx="190" cy="34" rx="16" ry="6" /><Ellipse cx="202" cy="30" rx="11" ry="7" />
        <Ellipse cx="345" cy="60" rx="12" ry="5" /><Ellipse cx="337" cy="57" rx="8" ry="5" />
      </G>
      {/* far hills */}
      <Path d="M0 128 C40 112 80 118 120 124 C170 110 220 106 270 116 C310 108 340 112 360 118 L360 150 L0 150 Z" fill="#A6D88F" />
      {/* hall: wings */}
      <Rect x="186" y="82" width="54" height="50" fill="url(#brick)" />
      <Rect x="276" y="82" width="54" height="50" fill="url(#brick)" />
      <Path d="M182 83 L213 70 L244 83 Z" fill="url(#roof)" />
      <Path d="M272 83 L303 70 L334 83 Z" fill="url(#roof)" />
      {/* hall: centre block + tower */}
      <Rect x="236" y="74" width="44" height="58" fill="#A24C31" />
      <Path d="M232 75 L258 62 L284 75 Z" fill="url(#roof)" />
      <Rect x="248" y="34" width="20" height="40" fill="#B35A3C" />
      <Path d="M245 35 L258 12 L271 35 Z" fill="url(#roof)" />
      <Rect x="257" y="6" width="2" height="8" fill="#3F2820" />
      <Circle cx="258" cy="46" r="6.5" fill="#F7F3E8" stroke="#3F2820" strokeWidth="1.2" />
      <Path d="M258 46 L258 42 M258 46 L261 47" stroke="#3F2820" strokeWidth="1.1" strokeLinecap="round" />
      <Rect x="253" y="58" width="10" height="12" rx="5" fill="#2F3B52" />
      {/* windows */}
      <G fill="#F7E7B5">
        {windows.map((w) => <Rect key={`${w.x}-${w.y}`} x={w.x} y={w.y} width="8" height="11" rx="1.5" />)}
        <Rect x="242" y="84" width="10" height="12" rx="5" /><Rect x="264" y="84" width="10" height="12" rx="5" />
      </G>
      {/* entrance + steps */}
      <Rect x="250" y="104" width="16" height="28" rx="8" fill="#2F3B52" />
      <Rect x="232" y="130" width="52" height="4" fill="#D9D2C5" />
      <Rect x="226" y="133" width="64" height="4" fill="#C9C1B3" />
      {/* near hill + path */}
      <Path d="M0 140 C60 128 120 132 180 138 C240 132 300 130 360 138 L360 150 L0 150 Z" fill="url(#hill)" />
      <Path d="M246 137 L270 137 L288 150 L228 150 Z" fill="#E6DCC8" />
      {/* trees */}
      <G>
        <Rect x="170" y="116" width="3" height="16" fill="#5A3A2E" /><Circle cx="171.5" cy="112" r="10" fill="#3F8F3D" /><Circle cx="166" cy="117" r="7" fill="#4FA34B" />
        <Rect x="344" y="116" width="3" height="16" fill="#5A3A2E" /><Circle cx="345.5" cy="111" r="11" fill="#3F8F3D" /><Circle cx="351" cy="117" r="7" fill="#4FA34B" />
        <Circle cx="140" cy="132" r="8" fill="#4FA34B" /><Circle cx="150" cy="134" r="6" fill="#3F8F3D" />
      </G>
    </Svg>
  );
}

export const CampusBanner = memo(CampusBannerArt);
