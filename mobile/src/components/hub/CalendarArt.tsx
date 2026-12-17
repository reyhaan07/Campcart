import { memo } from "react";
import Svg, { G, Rect } from "react-native-svg";

/** Small calendar illustration for the Upcoming Events card. */
function CalendarArtImpl({ size = 76 }: { size?: number }) {
  const cells: { x: number; y: number; hi?: boolean }[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) cells.push({ x: 12 + c * 14, y: 32 + r * 12, hi: r === 1 && c === 2 });
  return (
    <Svg width={size} height={size * 0.9} viewBox="0 0 76 68" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x="4" y="8" width="68" height="58" rx="8" fill="#FFFFFF" stroke="#E4E9F2" strokeWidth="1.5" />
      <Rect x="4" y="8" width="68" height="16" rx="8" fill="#E5383B" />
      <Rect x="4" y="18" width="68" height="6" fill="#E5383B" />
      <G fill="#B8C1D3">
        <Rect x="16" y="2" width="5" height="12" rx="2.5" /><Rect x="34" y="2" width="5" height="12" rx="2.5" /><Rect x="52" y="2" width="5" height="12" rx="2.5" />
      </G>
      {cells.map((c) => <Rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width="10" height="8" rx="2" fill={c.hi ? "#1E5BD8" : "#D6E4FA"} />)}
    </Svg>
  );
}

export const CalendarArt = memo(CalendarArtImpl);
