import { Redirect, Stack } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { Loading } from "@/components/ui";
import { C } from "@/components/theme";

export default function AuthLayout() {
  const { session, ready } = useAuth();
  if (!ready) return <Loading />;
  if (session) return <Redirect href="/" />;
  return (
    <Stack screenOptions={{ headerTintColor: C.brand, headerShadowVisible: false, headerStyle: { backgroundColor: C.bg }, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="register" options={{ title: "Create account" }} />
      <Stack.Screen name="forgot-password" options={{ title: "Reset password" }} />
    </Stack>
  );
}
