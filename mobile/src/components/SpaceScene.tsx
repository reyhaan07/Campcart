import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { SpaceBackground } from "./login/SpaceBackground";
import { Earth } from "./login/Earth";

/** The app-wide backdrop: night sky with the planet's horizon glowing behind the middle of the screen. */
function SpaceSceneImpl() {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, 560);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SpaceBackground />
      <View style={{ position: "absolute", left: 0, right: 0, top: height * 0.4, alignItems: "center", opacity: 0.8 }}>
        <Earth width={w} />
      </View>
    </View>
  );
}

export const SpaceScene = memo(SpaceSceneImpl);
