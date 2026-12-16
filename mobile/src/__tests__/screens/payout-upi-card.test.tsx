import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { mockApi, resetMocks } from "@/testing/screenMocks";
import { PayoutUpiCard } from "@/components/PayoutUpiCard";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-router", () => ({ useIsFocused: () => false }));
jest.mock("@/services/api", () => ({ api: require("@/testing/screenMocks").mockApi, errorMessage: (e: unknown) => (e instanceof Error ? e.message : "x") }));

describe("PayoutUpiCard", () => {
  beforeEach(() => { resetMocks(); });

  it("asks a seller without a UPI ID to add one, validates it and saves", async () => {
    mockApi.get.mockResolvedValue({ status: "approved", payout_upi_id: null });
    mockApi.patch.mockResolvedValue({ payout_upi_id: "priya@oksbi" });
    await render(<PayoutUpiCard />);
    await waitFor(() => expect(screen.getByText(/Add your UPI ID so CampCart can send you/)).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText("Your UPI ID"), "not a upi");
    await fireEvent.press(screen.getByText("Save UPI ID"));
    expect(screen.getByText("Enter a UPI ID like name@oksbi.")).toBeTruthy();
    expect(mockApi.patch).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Your UPI ID"), " priya@oksbi ");
    await fireEvent.press(screen.getByText("Save UPI ID"));
    expect(mockApi.patch).toHaveBeenCalledWith("/seller/profile", { payout_upi_id: "priya@oksbi" });
    await waitFor(() => expect(screen.getByText("priya@oksbi")).toBeTruthy());
    expect(screen.getByText("Change")).toBeTruthy();
  });

  it("shows the saved UPI ID", async () => {
    mockApi.get.mockResolvedValue({ status: "approved", payout_upi_id: "me@ybl" });
    await render(<PayoutUpiCard />);
    await waitFor(() => expect(screen.getByText("me@ybl")).toBeTruthy());
    expect(screen.queryByText(/Add your UPI ID/)).toBeNull();
  });
});
