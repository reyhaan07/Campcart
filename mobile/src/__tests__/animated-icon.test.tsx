import { describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { AnimatedIcon, type AnimName } from "@/components/AnimatedIcon";
import { Celebrate, Empty, Loading, Notice } from "@/components/ui";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-router", () => ({ useIsFocused: () => false }));

const ALL: AnimName[] = ["cart-empty", "no-orders", "not-found", "no-notifications", "wishlist-empty", "no-products",
  "no-complaints", "support-empty", "success", "payment-done", "upload-done", "celebrate", "loading", "no-internet",
  "tab-home", "tab-search", "tab-cart", "tab-orders", "tab-profile"];

describe("AnimatedIcon", () => {
  it("renders every animation name (built-in fallback when no Lottie file is added)", async () => {
    for (const name of ALL) {
      const { unmount } = await render(<AnimatedIcon name={name} label={name} />);
      expect(screen.getByLabelText(name)).toBeTruthy();
      await unmount();
    }
  });

  it("is hidden from screen readers unless labelled", async () => {
    await render(<AnimatedIcon name="success" />);
    expect(screen.queryByLabelText("success")).toBeNull();
  });
});

describe("animated UI states", () => {
  it("Empty, Loading, Notice and Celebrate still show their text", async () => {
    await render(<>
      <Empty icon="cart-outline" title="Your cart is empty" text="Find something" />
      <Loading />
      <Notice tone="good">All good</Notice>
      <Celebrate title="Order placed!">The seller will confirm it soon.</Celebrate>
    </>);
    expect(screen.getByText("Your cart is empty")).toBeTruthy();
    expect(screen.getByLabelText("Loading")).toBeTruthy();
    expect(screen.getByText("All good")).toBeTruthy();
    expect(screen.getByText("Order placed!")).toBeTruthy();
    expect(screen.getByText("The seller will confirm it soon.")).toBeTruthy();
  });
});

describe("Loading", () => {
  it("explains the server wake-up when loading takes more than a few seconds", async () => {
    jest.useFakeTimers();
    await render(<Loading />);
    expect(screen.queryByText("Waking up CampCart…")).toBeNull();
    const { act } = require("@testing-library/react-native");
    await act(async () => { jest.advanceTimersByTime(4100); });
    expect(screen.getByText("Waking up CampCart…")).toBeTruthy();
    jest.useRealTimers();
  });
});
