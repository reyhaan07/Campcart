import { Stack, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { Body, H2, Muted, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";

type Section = { h: string; p: string[] };

const UPDATED = "16 December 2026";

const PRIVACY: Section[] = [
  { h: "What we collect", p: [
    "Your name, email address and phone number, and your Google profile name if you sign in with Google.",
    "What you do on CampCart: products you list, orders you place or receive, wishlist items, reviews, complaints and the photos you attach to them.",
    "For UPI payments to CampCart: the 12-digit UTR you enter and, if you add one, the payment screenshot.",
    "On the phone app, a notification token so we can send you order updates.",
  ] },
  { h: "Why we use it", p: [
    "To run the marketplace: show listings, connect a buyer with a seller for an order, check payments, settle seller balances and handle complaints.",
    "To keep CampCart safe: CampCart admins review products, payments and reported problems.",
  ] },
  { h: "Who can see it", p: [
    "The buyer and seller of an order see the details needed to complete it. CampCart admins can see account, order and payment records.",
    "Payment screenshots and seller documents are stored privately and are visible only to you and CampCart admins.",
    "We do not sell your data.",
  ] },
  { h: "Where it is stored", p: [
    "Data is stored with our hosting providers (Supabase for the database, sign-in and files; Render and Vercel for the app servers).",
  ] },
  { h: "Your choices", p: [
    "You can edit your profile in the app at any time. To delete your account or get a copy of your data, raise a request under Account → Help & complaints.",
  ] },
];

const TERMS: Section[] = [
  { h: "Who can use CampCart", p: [
    "CampCart is a marketplace for students and staff of the campus. You are responsible for keeping your account secure.",
  ] },
  { h: "Selling", p: [
    "Sellers must apply and be approved. Every product is checked by a CampCart admin before buyers can see it, and edits to an approved product need approval again.",
    "List only items you own and may legally sell, described honestly with real photos. CampCart may remove any listing.",
    "CampCart charges sellers a commission on completed sales. Your current balance with CampCart is shown under Seller → Earnings.",
  ] },
  { h: "Buying and payment", p: [
    "An order is a request until the seller accepts it. Collect the item in person as arranged with the seller.",
    "Pay in cash at pickup, or pay CampCart by UPI after the seller accepts and enter the UTR; an admin confirms the payment.",
    "If a paid UPI order is cancelled, CampCart refunds the amount to you.",
  ] },
  { h: "Fair use", p: [
    "No prohibited, unsafe, stolen or counterfeit items, no harassment, and no attempts to avoid CampCart's checks. CampCart may suspend accounts that break these rules.",
  ] },
  { h: "Problems", p: [
    "Report any problem with an order under Account → Help & complaints. Items are sold by individual sellers; CampCart helps resolve disputes but does not make or own the products.",
  ] },
];

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const terms = doc === "terms";
  const sections = terms ? TERMS : PRIVACY;
  return (
    <Screen>
      <Stack.Screen options={{ title: terms ? "Terms of Service" : "Privacy Policy" }} />
      <Muted>Last updated {UPDATED}</Muted>
      {sections.map((s) => (
        <View key={s.h} style={{ marginTop: S.lg }}>
          <H2>{s.h}</H2>
          {s.p.map((p) => (
            <View key={p} style={{ flexDirection: "row", marginTop: S.sm }}>
              <Text style={{ color: C.text, width: 14 }}>•</Text>
              <Body style={{ flex: 1 }}>{p}</Body>
            </View>
          ))}
        </View>
      ))}
    </Screen>
  );
}
