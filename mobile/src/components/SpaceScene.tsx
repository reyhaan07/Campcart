import { memo, useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";

/**
 * App-wide backdrop: a real 3D Earth rendered in Blender (NASA Blue Marble surface, city lights on the
 * night side, clouds, atmosphere) turning in deep space. It is a seamless video loop: one full turn.
 * The poster frame shows instantly; the video plays only on the visible screen, muted and mixed with
 * other audio, and not at all when the system "reduce motion" setting is on.
 */
const VIDEO = require("../../assets/earth-loop.mp4");
const POSTER = require("../../assets/earth-poster.jpg");
const LOOP_SECONDS = 10; // 240 frames at 24 fps = one rotation

/** Start (or restart) the loop muted, mixed with other audio, at the shared angle for this moment. */
function startLoop(p: VideoPlayer) {
  p.loop = true;
  p.muted = true;
  p.audioMixingMode = "mixWithOthers";
  // every screen shows the planet at the same angle, so switching screens doesn't make it jump
  p.currentTime = (Date.now() / 1000) % LOOP_SECONDS;
  p.play();
}

function EarthVideo() {
  const player = useVideoPlayer(VIDEO, startLoop);
  // On the web the player's <video> element only exists after the view mounts, so start it from here too.
  useEffect(() => {
    startLoop(player);
    const retry = setTimeout(() => { if (!player.playing) player.play(); }, 800);
    return () => clearTimeout(retry);
  }, [player]);
  return (
    <VideoView player={player} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} contentFit="cover" nativeControls={false}
      allowsPictureInPicture={false} surfaceType="textureView" pointerEvents="none" />
  );
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (alive) setReduce(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduce;
}

/** `dim` darkens the scene behind busy screens so text stays easy to read (0 = none). */
function SpaceSceneImpl({ dim = 0.42 }: { dim?: number }) {
  const focused = useIsFocused();
  const reduceMotion = useReduceMotion();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image source={POSTER} style={StyleSheet.absoluteFill} contentFit="cover" />
      {focused && !reduceMotion && <EarthVideo />}
      {dim > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(5,5,14,${dim})` }]} />}
    </View>
  );
}

export const SpaceScene = memo(SpaceSceneImpl);
