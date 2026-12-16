import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { mockApi, mockAuth, mockRouter, resetMocks } from "@/testing/screenMocks";
import Checkout from "@/app/checkout";

jest.mock("expo-router", () => {
  const React = require("react");
  const { Text } = require("react-native");
  const m = require("@/testing/screenMocks");
  return { router: m.mockRouter, useLocalSearchParams: () => m.mockParams.current, useFocusEffect: () => {},
    Link: ({ children }: { children: unknown }) => React.createElement(Text, null, children) };
});
// Icons need expo-asset/expo-font natively; render nothing in tests.
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: require("@/testing/screenMocks").mockSupabaseAuth } }));
jest.mock("@/services/api", () => ({ api: require("@/testing/screenMocks").mockApi, errorMessage: (e: unknown) => (e instanceof Error ? e.message : "Something went wrong") }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => require("@/testing/screenMocks").mockAuth }));

const item = (over: Record<string, unknown> = {}) => ({
  product_id: "p1", quantity: 2, name: "Calculator", unit_price_paise: 45000, price_paise: 50000, discount_price_paise: 45000,
  stock: 5, store_name: "Asha's Store", pickup_location: "Library gate", available: true, image_url: null,
  line_total_paise: 90000, issue: null, ...over,
});
const cart = (items: unknown[]) => ({ items, subtotal_paise: 0, total_paise: 0, charges: [], can_checkout: true });
const fill = async () => {
  await fireEvent.changeText(screen.getByLabelText("Mobile number"), "9876543210");
  await fireEvent.press(screen.getByRole("checkbox"));
};

describe("Checkout screen", () => {
  beforeEach(() => {
    resetMocks();
    mockAuth.me = { id: "b1", email: "b@c.edu", full_name: "Ravi", phone: null };
  });

  it("shows the total and places one pay-on-collection order", async () => {
    mockApi.get.mockResolvedValue(cart([item()]));
    mockApi.post.mockResolvedValue({ orders: [{ id: "o1" }] });
    await render(<Checkout />);
    expect((await screen.findAllByText("₹900")).length).toBeGreaterThan(0);
    await fill();
    await fireEvent.press(screen.getByText("Place order"));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "o1", placed: "1" } }));
    const [path, body] = mockApi.post.mock.calls[0] as [string, Record<string, unknown>];
    expect(path).toBe("/orders/checkout");
    expect(body).toMatchObject({ contact_name: "Ravi", contact_phone: "9876543210", payment_method: "pay_on_collection", buyer_note: null });
  });

  it("reuses the same idempotency key when the order is retried", async () => {
    mockApi.get.mockResolvedValue(cart([item()]));
    mockApi.post.mockRejectedValueOnce(new Error("Network request failed")).mockResolvedValueOnce({ orders: [{ id: "o1" }] });
    await render(<Checkout />);
    await screen.findByText("Place order");
    await fill();
    await fireEvent.press(screen.getByText("Place order"));
    expect(await screen.findByText("Network request failed")).toBeTruthy();
    await fireEvent.press(screen.getByText("Place order"));
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(2));
    const keys = mockApi.post.mock.calls.map((c) => (c[1] as { idempotency_key: string }).idempotency_key);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("warns that items from two sellers become two orders", async () => {
    mockApi.get.mockResolvedValue(cart([item(), item({ product_id: "p2", store_name: "Book Nook", pickup_location: "Block C" })]));
    await render(<Checkout />);
    expect(await screen.findByText(/this creates 2 separate orders/)).toBeTruthy();
  });

  it("blocks checkout when an item is out of stock", async () => {
    mockApi.get.mockResolvedValue(cart([item({ issue: "out_of_stock" })]));
    await render(<Checkout />);
    expect(await screen.findByText(/no longer available/)).toBeTruthy();
    await fill();
    await fireEvent.press(screen.getByText("Place order"));
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it("requires agreeing to pay at pickup", async () => {
    mockApi.get.mockResolvedValue(cart([item()]));
    await render(<Checkout />);
    await screen.findByText("Place order");
    await fireEvent.changeText(screen.getByLabelText("Mobile number"), "9876543210");
    await fireEvent.press(screen.getByText("Place order"));
    expect(await screen.findByText("Confirm you will collect and pay at pickup.")).toBeTruthy();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it("offers UPI to CampCart when the admin has set a UPI ID", async () => {
    mockApi.get.mockImplementation(async (path) => path === "/catalog/payment-options" ? { cash: true, admin_upi: true } : cart([item()]));
    mockApi.post.mockResolvedValue({ orders: [{ id: "o9" }] });
    await render(<Checkout />);
    await fireEvent.press(await screen.findByLabelText("Pay CampCart by UPI"));
    await fireEvent.changeText(screen.getByLabelText("Mobile number"), "9876543210");
    await fireEvent.press(screen.getByText("Place order"));
    expect(await screen.findByText(/Confirm you will pay CampCart by UPI/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("checkbox"));
    await fireEvent.press(screen.getByText("Place order"));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "o9", placed: "1" } }));
    expect((mockApi.post.mock.calls[0][1] as { payment_method: string }).payment_method).toBe("admin_upi");
  });

  it("offers only cash when UPI isn't set up", async () => {
    mockApi.get.mockImplementation(async (path) => path === "/catalog/payment-options" ? { cash: true, admin_upi: false } : cart([item()]));
    await render(<Checkout />);
    expect(await screen.findByText("UPI payment is not available yet.")).toBeTruthy();
    expect(screen.queryByLabelText("Pay CampCart by UPI")).toBeNull();
  });
});
