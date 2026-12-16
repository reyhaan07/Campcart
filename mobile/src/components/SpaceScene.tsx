import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { SpaceBackground } from "./login/SpaceBackground";
import { HoloGlobe } from "./globe/HoloGlobe";

/**
 * App-wide backdrop: deep space with the holographic globe turning in it.
 * `center` is where the globe's middle sits (fraction of screen height); `dim` fades it behind busy screens.
 */
function SpaceSceneImpl({ center = 0.6, scale = 1.05, dim = 0.55, centerY, size: fixedSize }:
  { center?: number; scale?: number; dim?: number; centerY?: number; size?: number }) {
  const { width, height } = useWindowDimensions();
  const size = Math.round(fixedSize ?? Math.min(width, 560) * scale);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SpaceBackground />
      <View style={{ position: "absolute", left: 0, right: 0, top: Math.round((centerY ?? height * center) - size / 2), alignItems: "center", opacity: dim }}>
        <HoloGlobe size={size} />
      </View>
    </View>
  );
}

export const SpaceScene = memo(SpaceSceneImpl);
