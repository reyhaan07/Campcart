import { Text } from "react-native";
import { router } from "expo-router";
import { Body } from "@/components/ui";
import { C } from "@/components/theme";

const open = (doc: "terms" | "privacy") => () => router.push({ pathname: "/legal", params: { doc } });
const link = { color: C.brand, fontWeight: "600" as const };

/** The agreement sentence beside the sign-up checkbox, with the documents one tap away. */
export function TermsText() {
  return (
    <Body>
      I agree to the CampCart <Text accessibilityRole="link" style={link} onPress={open("terms")}>Terms of Service</Text> and{" "}
      <Text accessibilityRole="link" style={link} onPress={open("privacy")}>Privacy Policy</Text>, and confirm I am a student or staff member of the campus.
    </Body>
  );
}
