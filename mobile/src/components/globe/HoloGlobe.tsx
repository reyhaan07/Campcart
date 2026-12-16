import { memo, useEffect, useMemo, useState } from "react";
import { useIsFocused } from "expo-router";
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from "react-native-svg";
import { LAND } from "./landPoints";

/**
 * A holographic Earth: lavender wireframe meridians, dotted yellow continents (real coastlines from
 * NASA's land mask), golden orbiting data rings and a HUD frame. Every point is a real 3D position
 * projected each frame, so the planet genuinely turns, and its far side glows faintly through.
 * Runs at ~30 fps while its screen is visible and pauses when the screen is covered.
 */
const TURN_SECONDS = 26; // one full rotation
const TILT = (23.4 * Math.PI) / 180; // Earth's axial tilt, towards the viewer
const FPS = 30;

const LAV = "#C4B5FD";
const GOLD = "#FFC21A";

// unit vectors for land points
const N = LAND.length / 2;
const LAT = new Float32Array(N);
const LON = new Float32Array(N);
for (let i = 0; i < N; i++) {
  LAT[i] = (LAND[2 * i] / 10) * (Math.PI / 180);
  LON[i] = (LAND[2 * i + 1] / 10) * (Math.PI / 180);
}
const COSLAT = LAT.map(Math.cos);
const SINLAT = LAT.map(Math.sin);

type V = [number, number, number];
/** rotate a point on the unit sphere by spin (around the polar axis) then tilt (around screen x) */
const project = (cl: number, sl: number, lon: number, spin: number): V => {
  const x = cl * Math.sin(lon + spin);
  const y = sl;
  const z = cl * Math.cos(lon + spin);
  return [x, y * Math.cos(TILT) - z * Math.sin(TILT), y * Math.sin(TILT) + z * Math.cos(TILT)];
};

const f1 = (n: number) => Math.round(n * 10) / 10;

/** golden rings: radius (× globe radius), plane tilt around x and z, packet speed (turns/sec) */
const RINGS = [
  { r: 1.24, ax: 1.2, az: 0.32, speed: 0.07, packets: 7 },
  { r: 1.42, ax: 1.38, az: -0.42, speed: -0.045, packets: 5 },
];

function HoloGlobeImpl({ size }: { size: number }) {
  const visible = useIsFocused(); // stop drawing while another screen covers this one
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = 0;
    const start = Date.now() - t * 1000;
    const tick = () => {
      const now = Date.now();
      if (now - last >= 1000 / FPS) { last = now; setT((now - start) / 1000); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resume from the current time, don't restart on every frame
  }, [visible]);

  const c = size / 2;
  const R = size / 2 / 1.55; // leaves room for rings and HUD
  const spin = (t / TURN_SECONDS) * Math.PI * 2;

  const g = useMemo(() => {
    const P = (v: V) => `${f1(c + R * v[0])} ${f1(c - R * v[1])}`;
    // land dots
    let landFront = "", landBack = "";
    for (let i = 0; i < N; i++) {
      const v = project(COSLAT[i], SINLAT[i], LON[i], spin);
      const s = `M${P(v)}h0.01`;
      if (v[2] > 0) landFront += s; else landBack += s;
    }
    // graticule: meridians every 20°, parallels every 30°
    let gridFront = "", gridBack = "";
    const seg = (a: V, b: V) => {
      const s = `M${P(a)}L${P(b)}`;
      if (a[2] + b[2] > 0) gridFront += s; else gridBack += s;
    };
    for (let m = 0; m < 18; m++) {
      const lon = (m * 20 * Math.PI) / 180;
      let prev: V | null = null;
      for (let k = 0; k <= 36; k++) {
        const lat = -Math.PI / 2 + (k * Math.PI) / 36;
        const v = project(Math.cos(lat), Math.sin(lat), lon, spin);
        if (prev) seg(prev, v);
        prev = v;
      }
    }
    for (const latDeg of [-60, -30, 0, 30, 60]) {
      const lat = (latDeg * Math.PI) / 180;
      let prev: V | null = null;
      for (let k = 0; k <= 72; k++) {
        const v = project(Math.cos(lat), Math.sin(lat), (k * Math.PI * 2) / 72, spin);
        if (prev) seg(prev, v);
        prev = v;
      }
    }
    // rings: halves behind / in front of the globe, plus moving data packets
    const rings = RINGS.map((ring, ri) => {
      const pt = (phi: number): V => {
        const x = ring.r * Math.cos(phi), z0 = ring.r * Math.sin(phi);
        const y1 = -z0 * Math.sin(ring.ax), z1 = z0 * Math.cos(ring.ax);
        return [x * Math.cos(ring.az) - y1 * Math.sin(ring.az), x * Math.sin(ring.az) + y1 * Math.cos(ring.az), z1];
      };
      let back = "", front = "";
      let prev = pt(0);
      for (let k = 1; k <= 120; k++) {
        const v = pt((k * Math.PI * 2) / 120);
        const s = `M${P(prev)}L${P(v)}`;
        if (prev[2] + v[2] > 0) front += s; else back += s;
        prev = v;
      }
      let packetsFront = "", packetsBack = "";
      for (let p = 0; p < ring.packets; p++) {
        const base = (p / ring.packets) * Math.PI * 2 + t * ring.speed * Math.PI * 2 + ri;
        const a = pt(base), b = pt(base + 0.16);
        const s = `M${P(a)}L${P(b)}`;
        if (a[2] > 0) packetsFront += s; else packetsBack += s;
      }
      return { back, front, packetsFront, packetsBack };
    });
    return { landFront, landBack, gridFront, gridBack, rings };
  }, [spin, t, c, R]);

  // drifting particles and HUD rotation (2D)
  const particles = useMemo(() => {
    let p = "";
    for (let i = 0; i < 46; i++) {
      const x = ((i * 97.3) % 100) / 100;
      const y = ((i * 53.7 + t * (1.2 + (i % 5) * 0.5)) % 100) / 100;
      p += `M${f1(x * size)} ${f1(size - y * size)}h0.01`;
    }
    return p;
  }, [t, size]);
  const hud = (t * 6) % 360;

  return (
    <Svg width={size} height={size} pointerEvents="none">
      <Defs>
        <RadialGradient id="hgAura" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0.55" stopColor="#8B5CF6" stopOpacity="0.26" />
          <Stop offset="0.72" stopColor="#8B5CF6" stopOpacity="0.10" />
          <Stop offset="1" stopColor="#8B5CF6" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="hgCore" cx="0.42" cy="0.38" r="0.62">
          <Stop offset="0" stopColor="#2E1F6B" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#0B0620" stopOpacity="0.15" />
        </RadialGradient>
        <RadialGradient id="hgFlare" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#E9D5FF" stopOpacity="0.75" />
          <Stop offset="0.3" stopColor="#A78BFA" stopOpacity="0.25" />
          <Stop offset="1" stopColor="#7C3AED" stopOpacity="0" />
        </RadialGradient>
      </Defs>

      {/* aura and far side */}
      <Circle cx={c} cy={c} r={R * 1.5} fill="url(#hgAura)" />
      {g.rings.map((r, i) => <Path key={`rb${i}`} d={r.back} stroke={GOLD} strokeOpacity={0.22} strokeWidth={1.2} fill="none" />)}
      {g.rings.map((r, i) => <Path key={`pb${i}`} d={r.packetsBack} stroke={GOLD} strokeOpacity={0.35} strokeWidth={2.4} strokeLinecap="round" fill="none" />)}
      <Circle cx={c} cy={c} r={R} fill="url(#hgCore)" />
      <Path d={g.gridBack} stroke={LAV} strokeOpacity={0.13} strokeWidth={0.8} fill="none" />
      <Path d={g.landBack} stroke={GOLD} strokeOpacity={0.14} strokeWidth={R * 0.016} strokeLinecap="round" fill="none" />

      {/* near side, with a soft glow pass under each layer */}
      <Path d={g.gridFront} stroke="#A78BFA" strokeOpacity={0.22} strokeWidth={3.2} fill="none" />
      <Path d={g.gridFront} stroke={LAV} strokeOpacity={0.75} strokeWidth={0.9} fill="none" />
      <Path d={g.landFront} stroke={GOLD} strokeOpacity={0.2} strokeWidth={R * 0.042} strokeLinecap="round" fill="none" />
      <Path d={g.landFront} stroke="#FFE27A" strokeWidth={R * 0.019} strokeLinecap="round" fill="none" />
      <Circle cx={c} cy={c} r={R} stroke="#C4B5FD" strokeOpacity={0.35} strokeWidth={6} fill="none" />
      <Circle cx={c} cy={c} r={R} stroke="#E9D5FF" strokeOpacity={0.9} strokeWidth={1.4} fill="none" />

      {/* rings in front */}
      {g.rings.map((r, i) => <Path key={`rf${i}`} d={r.front} stroke={GOLD} strokeOpacity={0.35} strokeWidth={4} fill="none" />)}
      {g.rings.map((r, i) => <Path key={`rf2${i}`} d={r.front} stroke="#FFD866" strokeOpacity={0.9} strokeWidth={1.3} fill="none" />)}
      {g.rings.map((r, i) => <Path key={`pf${i}`} d={r.packetsFront} stroke="#FFF3C4" strokeWidth={3.2} strokeLinecap="round" fill="none" />)}

      {/* HUD frame */}
      <G transform={`rotate(${f1(hud)} ${c} ${c})`}>
        <Circle cx={c} cy={c} r={R * 1.53} stroke={LAV} strokeOpacity={0.35} strokeWidth={1.2} fill="none" strokeDasharray={`${R * 0.5} ${R * 0.22} ${R * 0.08} ${R * 0.22}`} />
      </G>
      <G transform={`rotate(${f1(-hud * 1.6)} ${c} ${c})`}>
        <Circle cx={c} cy={c} r={R * 1.12} stroke={LAV} strokeOpacity={0.25} strokeWidth={6} fill="none" strokeDasharray={`1.5 ${R * 0.06}`} />
      </G>

      {/* lens flares and particles */}
      <Ellipse cx={c + R * 0.78} cy={c - R * 0.72} rx={R * 0.5} ry={R * 0.08} fill="url(#hgFlare)" opacity={0.7} />
      <Circle cx={c + R * 0.78} cy={c - R * 0.72} r={R * 0.16} fill="url(#hgFlare)" />
      <Circle cx={c - R * 1.05} cy={c + R * 0.95} r={R * 0.1} fill="url(#hgFlare)" opacity={0.6} />
      <Path d={particles} stroke="#D8CCFF" strokeOpacity={0.55} strokeWidth={2.2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

export const HoloGlobe = memo(HoloGlobeImpl);
