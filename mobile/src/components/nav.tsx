import { Text, View } from "react-native";
import { C, F } from "./theme";
import { CampCartLogo } from "./login/CampCartLogo";

/** Header options shared by every stack: dark bar, violet back arrow, Poppins title. */
export const stackOptions = {
  headerStyle: { backgroundColor: C.header },
  headerTintColor: C.violet,
  headerTitleStyle: { color: C.text, fontFamily: F.semibold, fontSize: 18 },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: "minimal" as const,
  contentStyle: { backgroundColor: C.bg },
};

/** Small CampCart emblem for the right side of a header. */
export function HeaderLogo() {
  return <View style={{ marginRight: 14 }}><CampCartLogo size={34} /></View>;
}

/** Home header: emblem + wordmark + tagline. */
export function BrandTitle() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityRole="header" accessibilityLabel="CampCart">
      <CampCartLogo size={36} />
      <View>
        <Text style={{ fontFamily: F.bold, fontSize: 19, color: C.text, lineHeight: 24 }}>
          Camp<Text style={{ color: C.brand }}>Cart</Text>
        </Text>
        <Text style={{ fontFamily: F.regular, fontSize: 11, color: C.muted }}>Buy • Sell • Connect  |  On Campus</Text>
      </View>
    </View>
  );
}
