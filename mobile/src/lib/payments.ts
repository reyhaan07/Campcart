import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { api } from "@/services/api";

export interface PaymentConfig { online_enabled: boolean; provider: string | null; test_mode: boolean }
export type PayStatus = "paid" | "failed" | "cancelled" | "dismissed";
export interface PayResult { status: PayStatus; reason?: string }

/** Reads the result the payment page sends back: campcart://payment/result?status=paid&order=… */
export function parsePaymentReturn(url: string): PayResult {
  const q = new URL(url.replace(/^([a-z][a-z0-9+.-]*):\/\/\/?/i, "https://app/")).searchParams;
  const s = q.get("status");
  const status: PayStatus = s === "paid" || s === "failed" || s === "cancelled" ? s : "failed";
  return { status, reason: q.get("reason") ?? undefined };
}

/** Pays one order online: the backend creates the Razorpay order (amount from the database) and returns
 *  a checkout page that we open in a secure in-app browser. Card/UPI details never touch the app. */
export async function payForOrder(orderId: string): Promise<PayResult> {
  const returnUrl = Linking.createURL("payment/result");
  const { checkout_url } = await api.post<{ checkout_url: string }>(`/orders/${orderId}/pay`, { return_url: returnUrl });
  const res = await WebBrowser.openAuthSessionAsync(checkout_url, returnUrl);
  if (res.type !== "success") return { status: "dismissed" };
  return parsePaymentReturn(res.url);
}
