import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Text, View } from "react-native";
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
          <Stack.Screen name="payment/result" options={{ title: "Payment", headerShown: false }} />
          <Stack.Screen name="seller" options={{ headerShown: false }} />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
