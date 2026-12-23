import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/contexts/AuthContext";
import { configError } from "@/lib/supabase";
import { useFonts, Poppins_400Regular, Poppins_400Regular_Italic, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from "@expo-google-fonts/poppins";
import { C } from "@/components/theme";
import { stackOptions } from "@/components/nav";
import { ProfileGate } from "@/components/ProfileGate";
import { PushTaps } from "@/components/PushTaps";
import "@/lib/lottie-setup";
import "@/lib/media-errors";

export default function RootLayout() {
  // The theme's text styles use Poppins; wait for it (bundled, loads in a moment) so nothing flashes in a fallback font.
  const [fontsLoaded, fontError] = useFonts({ Poppins_400Regular, Poppins_400Regular_Italic, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold });
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (configError) {
    return <View style={{ flex: 1, justifyContent: "center", padding: 24 }}><Text>App is not configured: {configError}</Text></View>;
  }
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <ProfileGate />
        <PushTaps />
        {/* In a desktop browser, keep the phone-shaped layout centred instead of stretching it. */}
        <View style={Platform.OS === "web" ? { flex: 1, backgroundColor: "#03030A" } : { flex: 1 }}>
        <View style={Platform.OS === "web" ? { flex: 1, width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: C.bg, boxShadow: "0 0 40px rgba(124,92,255,0.18)" } : { flex: 1 }}>
        <Stack screenOptions={stackOptions}>
          <Stack.Screen name="(hub)" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="product/[id]" options={{ title: "" }} />
          <Stack.Screen name="store/[id]" options={{ title: "Store" }} />
          <Stack.Screen name="checkout" options={{ title: "Checkout" }} />
          <Stack.Screen name="order/[id]" options={{ title: "Order" }} />
          <Stack.Screen name="wishlist" options={{ title: "Wishlist" }} />
          <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
          <Stack.Screen name="profile-edit" options={{ title: "Edit profile" }} />
          <Stack.Screen name="change-password" options={{ title: "Change password" }} />
          <Stack.Screen name="support/index" options={{ title: "Help & complaints" }} />
          <Stack.Screen name="support/new" options={{ title: "Report a problem" }} />
          <Stack.Screen name="support/[id]" options={{ title: "Complaint" }} />
          <Stack.Screen name="reset-password" options={{ title: "New password" }} />
          <Stack.Screen name="complete-profile" options={{ title: "Your details", headerBackVisible: false, gestureEnabled: false }} />
          <Stack.Screen name="auth/callback" options={{ title: "Signing in…", headerShown: false }} />
          <Stack.Screen name="seller" options={{ headerShown: false }} />
          <Stack.Screen name="legal" options={{ title: "" }} />
          <Stack.Screen name="notices" options={{ title: "Notices", headerStyle: { backgroundColor: "#FFFFFF" }, headerTintColor: "#1E5BD8",
            headerTitleStyle: { color: "#0F1B33", fontFamily: "Poppins_600SemiBold", fontSize: 18 }, contentStyle: { backgroundColor: "#F3F6FB" } }} />
        </Stack>
        </View>
        </View>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
