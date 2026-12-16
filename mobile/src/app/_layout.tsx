import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/contexts/AuthContext";
import { configError } from "@/lib/supabase";
import { C } from "@/components/theme";

export default function RootLayout() {
  if (configError) {
    return <View style={{ flex: 1, justifyContent: "center", padding: 24 }}><Text>App is not configured: {configError}</Text></View>;
  }
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        {/* In a desktop browser, keep the phone-shaped layout centred instead of stretching it. */}
        <View style={Platform.OS === "web" ? { flex: 1, backgroundColor: "#0B1020" } : { flex: 1 }}>
        <View style={Platform.OS === "web" ? { flex: 1, width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: C.bg, boxShadow: "0 0 32px rgba(0,0,0,0.45)" } : { flex: 1 }}>
        <Stack screenOptions={{ headerTintColor: C.brand, headerTitleStyle: { color: C.text }, headerBackButtonDisplayMode: "minimal", contentStyle: { backgroundColor: C.bg } }}>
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
        </Stack>
        </View>
        </View>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
