import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockPost = jest.fn<(path: string, body: unknown) => Promise<unknown>>();
const mockOpen = jest.fn<(url: string, ret: string) => Promise<{ type: string; url?: string }>>();
jest.mock("@/services/api", () => ({ api: { post: (p: string, b: unknown) => mockPost(p, b) } }));
jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: (u: string, r: string) => mockOpen(u, r) }));
jest.mock("expo-linking", () => ({ createURL: (p: string) => `campcart://${p}` }));

const { payForOrder, parsePaymentReturn } = require("@/lib/payments") as typeof import("@/lib/payments");

describe("payments", () => {
  beforeEach(() => { mockPost.mockReset(); mockOpen.mockReset(); });

  it("parses the app return link", () => {
    expect(parsePaymentReturn("campcart://payment/result?status=paid&order=o1")).toEqual({ status: "paid", reason: undefined });
    expect(parsePaymentReturn("exp://192.168.0.2:8081/--/payment/result?status=failed&reason=Declined+by+bank"))
      .toEqual({ status: "failed", reason: "Declined by bank" });
    expect(parsePaymentReturn("campcart://payment/result?status=weird").status).toBe("failed");
  });

  it("asks the backend for the checkout page and opens it with the app return link", async () => {
    mockPost.mockResolvedValue({ checkout_url: "https://api.test/api/v1/payments/razorpay/checkout/order_1?return=x" });
    mockOpen.mockResolvedValue({ type: "success", url: "campcart://payment/result?status=paid&order=o1" });
    await expect(payForOrder("o1")).resolves.toEqual({ status: "paid", reason: undefined });
    expect(mockPost).toHaveBeenCalledWith("/orders/o1/pay", { return_url: "campcart://payment/result" });
    expect(mockOpen).toHaveBeenCalledWith("https://api.test/api/v1/payments/razorpay/checkout/order_1?return=x", "campcart://payment/result");
  });

  it("reports a closed payment window as dismissed", async () => {
    mockPost.mockResolvedValue({ checkout_url: "https://x" });
    mockOpen.mockResolvedValue({ type: "cancel" });
    await expect(payForOrder("o1")).resolves.toEqual({ status: "dismissed" });
  });
});
