import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { api } from "./api";

/** Registers this device for push notifications if the user allows it.
 *  In-app notifications work without this; push needs an EAS project id (set after `eas init`). */
export async function registerForPush(): Promise<void> {
  if (!Device.isDevice || Platform.OS === "web") return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return; // push not configured yet
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", { name: "Orders & updates", importance: AndroidImportance.DEFAULT });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api.post("/push-tokens", { token, platform: Platform.OS === "ios" ? "ios" : "android" });
}
