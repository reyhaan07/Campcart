import { Redirect, Stack, useSegments } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { Loading } from "@/components/ui";
import { C } from "@/components/theme";

/** Seller area. The app hides it from non-sellers; the backend enforces it on every request anyway. */
export default function SellerLayout() {
  const { session, me, ready } = useAuth();
  const segments = useSegments();
  const onApply = segments[segments.length - 1] === "apply";
  if (!ready || (session && !me)) return <Loading />;
  if (!session) return <Redirect href="/login" />;
  if (!onApply && me?.seller?.status !== "approved") return <Redirect href="/account" />;
  return (
    <Stack screenOptions={{ headerTintColor: C.brand, headerTitleStyle: { color: C.text }, headerBackButtonDisplayMode: "minimal", contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="apply" options={{ title: "Become a seller" }} />
      <Stack.Screen name="index" options={{ title: "Seller dashboard" }} />
      <Stack.Screen name="products" options={{ title: "My products" }} />
      <Stack.Screen name="product-form" options={{ title: "Product" }} />
      <Stack.Screen name="orders" options={{ title: "Incoming orders" }} />
      <Stack.Screen name="order/[id]" options={{ title: "Order" }} />
      <Stack.Screen name="earnings" options={{ title: "Earnings" }} />
      <Stack.Screen name="complaints" options={{ title: "Complaints" }} />
    </Stack>
  );
}
