import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { SpaceBackground } from "./login/SpaceBackground";
import { RotatingEarth } from "./RotatingEarth";

/** The app-wide backdrop: night sky, and a slowly turning planet whose horizon sits `horizon` (0–1) down the screen. */
function SpaceSceneImpl({ horizon = 0.42 }: { horizon?: number }) {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, 560);
  const top = Math.round(height * horizon) - 24;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SpaceBackground />
      <View style={{ position: "absolute", left: 0, right: 0, top, bottom: 0, alignItems: "center" }}>
        <RotatingEarth width={w} height={Math.max(200, height - top)} />
      </View>
    </View>
  );
}

export const SpaceScene = memo(SpaceSceneImpl);
