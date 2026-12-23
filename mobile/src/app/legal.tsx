import { Stack, router, useLocalSearchParams } from "expo-router";
import { Linking, Pressable, Text, View } from "react-native";
import { Body, H2, Muted, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import content from "@/content/legal.json";

// One source for the policies: the same JSON builds the public pages at
// campcart-app.vercel.app/privacy, /terms, /delete-account and /help (scripts/build-legal-pages.mjs).
type Section = { h: string; p?: string[]; steps?: string[] };
type Doc = { path: string; title: string; intro: string; sections: Section[] };
type DocKey = keyof typeof content.docs;

const DOCS = content.docs as Record<DocKey, Doc>;
const EMAIL = content.contact.email;
const LINKS: { key: DocKey; label: string }[] = [
  { key: "help", label: "How CampCart works" }, { key: "privacy", label: "Privacy Policy" },
  { key: "terms", label: "Terms of Service" }, { key: "delete", label: "Delete your account" },
];

function docKey(raw?: string): DocKey {
  return raw && raw in DOCS ? (raw as DocKey) : "privacy";
}

/** Body text with the contact email made tappable. */
function Line({ text }: { text: string }) {
  const parts = text.split(EMAIL);
  if (parts.length === 1) return <Body style={{ flex: 1 }}>{text}</Body>;
  return (
    <Body style={{ flex: 1 }}>
      {parts.map((part, i) => (
        <Text key={i}>
          {part}
          {i < parts.length - 1 && <Text accessibilityRole="link" style={{ color: C.brand, fontWeight: "600" }} onPress={() => void Linking.openURL(`mailto:${EMAIL}`)}>{EMAIL}</Text>}
        </Text>
      ))}
    </Body>
  );
}

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const key = docKey(doc);
  const d = DOCS[key];
  return (
    <Screen>
      <Stack.Screen options={{ title: d.title }} />
      {key !== "help" && <Muted>Last updated {content.updated}</Muted>}
      <Body style={{ marginTop: S.sm }}>{d.intro}</Body>
      {d.sections.map((s) => (
        <View key={s.h} style={{ marginTop: S.lg }}>
          <H2>{s.h}</H2>
          {s.steps?.map((p, i) => (
            <View key={p} style={{ flexDirection: "row", marginTop: S.sm }}>
              <Text style={{ color: C.brand, width: 22, fontWeight: "700" }}>{i + 1}.</Text>
              <Line text={p} />
            </View>
          ))}
          {s.p?.map((p) => (
            <View key={p} style={{ flexDirection: "row", marginTop: S.sm }}>
              <Text style={{ color: C.text, width: 14 }}>•</Text>
              <Line text={p} />
            </View>
          ))}
        </View>
      ))}
      <View style={{ marginTop: S.xl, flexDirection: "row", flexWrap: "wrap", gap: S.md }}>
        {LINKS.filter((l) => l.key !== key).map((l) => (
          <Pressable key={l.key} accessibilityRole="link" hitSlop={8} onPress={() => router.replace({ pathname: "/legal", params: { doc: l.key } })}>
            <Text style={{ color: C.brand, fontWeight: "600" }}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
