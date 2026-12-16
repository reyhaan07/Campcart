import { memo, useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

/**
 * A slowly turning planet seen from orbit at dawn.
 * The surface is a strip of NASA Blue Marble + Black Marble imagery (public domain), pre-warped so the
 * land is foreshortened near the horizon. It scrolls under a circular mask on the native thread, while
 * static layers add the night side, sunlight, atmosphere glow and the sunrise.
 */
const STRIP = require("../../assets/earth-strip.jpg");
const STRIP_RATIO = 468 / 2560; // height / width of the strip image

function RotatingEarthImpl({ width, height, horizon = 24, period = 140, fadeTo = "#06060F" }:
  { width: number; height: number; horizon?: number; period?: number; fadeTo?: string }) {
  const R = width * 1.05; // planet radius: gives the gentle curve of a low orbit
  const stripW = 2 * Math.PI * R; // one full turn
  const stripH = stripW * STRIP_RATIO;
  const cx = width / 2;
  const cy = horizon + R;
  const sunX = width * 0.8;
  const sunY = cy - Math.sqrt(R * R - (sunX - cx) ** 2);

  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    // Earth turns west to east: with the sunrise on the right (east), the land drifts left to right.
    x.setValue(-stripW);
    const spin = Animated.loop(
      Animated.timing(x, { toValue: 0, duration: period * 1000, easing: Easing.linear, useNativeDriver: Platform.OS !== "web" }),
    );
    spin.start();
    return () => spin.stop();
  }, [x, stripW, period]);

  return (
    <View style={{ width, height, overflow: "hidden" }} pointerEvents="none">
      {/* surface */}
      <View style={{ position: "absolute", left: cx - R, top: horizon, width: 2 * R, height: 2 * R, borderRadius: R, overflow: "hidden", backgroundColor: "#040816" }}>
        <Animated.View style={{ position: "absolute", left: 0, top: 0, flexDirection: "row", transform: [{ translateX: x }] }}>
          <Image source={STRIP} style={{ width: stripW, height: stripH }} contentFit="fill" />
          <Image source={STRIP} style={{ width: stripW, height: stripH }} contentFit="fill" />
        </Animated.View>
      </View>

      {/* light, atmosphere and sunrise */}
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Defs>
          <ClipPath id="planet"><Circle cx={cx} cy={cy} r={R} /></ClipPath>
          <LinearGradient id="night" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#02040F" stopOpacity="0.62" />
            <Stop offset="0.45" stopColor="#02040F" stopOpacity="0.28" />
            <Stop offset="0.8" stopColor="#02040F" stopOpacity="0" />
          </LinearGradient>
          <RadialGradient id="daylight" cx={sunX} cy={sunY} r={width * 0.55} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#FFE2B0" stopOpacity="0.42" />
            <Stop offset="0.35" stopColor="#9DB8FF" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#9DB8FF" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="scatter" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#8FB2FF" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#8FB2FF" stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="rim" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#3D6BFF" stopOpacity="0.35" />
            <Stop offset="0.35" stopColor="#7C93FF" />
            <Stop offset="0.65" stopColor="#C4B5FD" />
            <Stop offset="0.8" stopColor="#FFE7B0" />
            <Stop offset="1" stopColor="#FF9F43" stopOpacity="0.5" />
          </LinearGradient>
          <RadialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#8B7BFF" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#8B7BFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.1" stopColor="#FFF4CC" />
            <Stop offset="0.32" stopColor="#FFB547" stopOpacity="0.7" />
            <Stop offset="1" stopColor="#FF8A00" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="streak" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFC56B" stopOpacity="0" />
            <Stop offset="0.5" stopColor="#FFF1CF" stopOpacity="0.95" />
            <Stop offset="1" stopColor="#FFC56B" stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={fadeTo} stopOpacity="0" />
            <Stop offset="1" stopColor={fadeTo} stopOpacity="1" />
          </LinearGradient>
        </Defs>

        {/* glow of the atmosphere above the horizon */}
        <Ellipse cx={cx + width * 0.08} cy={horizon + 4} rx={width * 0.75} ry={34} fill="url(#halo)" />
        <G clipPath="url(#planet)">
          <Rect x="0" y={horizon} width={width} height={height} fill="url(#night)" />
          <Rect x="0" y={horizon} width={width} height={height} fill="url(#daylight)" />
          <Rect x="0" y={horizon} width={width} height={36} fill="url(#scatter)" />
        </G>
        <Circle cx={cx} cy={cy} r={R + 3} fill="none" stroke="url(#rim)" strokeWidth={8} strokeOpacity={0.28} />
        <Circle cx={cx} cy={cy} r={R} fill="none" stroke="url(#rim)" strokeWidth={2.2} />
        <Ellipse cx={sunX} cy={sunY} rx={70} ry={44} fill="url(#sun)" />
        <Rect x={sunX - 150} y={sunY - 1.3} width={300} height={2.6} fill="url(#streak)" />
        <Rect x="0" y={height * 0.45} width={width} height={height * 0.55 + 1} fill="url(#fade)" />
      </Svg>
    </View>
  );
}

export const RotatingEarth = memo(RotatingEarthImpl);
