import { ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { F } from "@/components/theme";
import { H } from "@/components/hub/theme";

export default function Chat() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: H.bg }} contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
      <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: "#E3ECFC", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="chatbubble-ellipses" size={42} color={H.blue} />
      </View>
      <Text style={{ fontFamily: F.semibold, fontSize: 20, color: H.text, marginTop: 18 }}>Campus chat is coming soon</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 14, color: H.muted, textAlign: "center", marginTop: 6, lineHeight: 21 }}>
        You’ll be able to message classmates and sellers here. We’ll send you a notification when it’s ready.
      </Text>
    </ScrollView>
  );
}
