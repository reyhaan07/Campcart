import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";
import { mockApi, mockAuth, resetMocks } from "@/testing/screenMocks";
import { UpiPayCard } from "@/components/UpiPayCard";
import type { OrderDetail } from "@/types";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("@/services/api", () => ({ api: require("@/testing/screenMocks").mockApi, errorMessage: (e: unknown) => (e instanceof Error ? e.message : "x") }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => require("@/testing/screenMocks").mockAuth }));
const mockUpload = jest.fn(async (_b: string, uid: string) => `${uid}/proof.jpg`);
const mockPick = jest.fn(async () => [{ uri: "file://p.jpg", mimeType: "image/jpeg" }]);
jest.mock("@/lib/upload", () => ({ uploadToBucket: (b: string, u: string) => mockUpload(b, u), pickImages: () => mockPick() }));

const order = (over: Partial<OrderDetail> = {}) => ({
  id: "o1", order_number: "CC00000012", status: "confirmed", payment_method: "admin_upi", payment_status: "pending", total_paise: 20000,
  upi_payment: { upi_id: "campcart@okaxis", payee_name: "CampCart", amount_paise: 20000, note: "CampCart CC00000012",
                 uri: "upi://pay?pa=campcart@okaxis&am=200.00", qr: "data:image/png;base64,AAAA" },
  upi_claim: null, ...over,
} as unknown as OrderDetail);

describe("UpiPayCard", () => {
  beforeEach(() => { resetMocks(); mockUpload.mockClear(); mockAuth.me = { id: "b1" }; });

  it("shows where to pay and opens a UPI app with the prefilled link", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
    await render(<UpiPayCard order={order()} onSubmitted={() => {}} />);
    expect(screen.getByText("Pay ₹200 to CampCart")).toBeTruthy();
    expect(screen.getByText("campcart@okaxis")).toBeTruthy();
    await fireEvent.press(screen.getByText(/Open UPI app/));
    expect(open).toHaveBeenCalledWith("upi://pay?pa=campcart@okaxis&am=200.00");
  });

  it("requires a 12-digit UTR, then submits it with the optional screenshot", async () => {
    const done = jest.fn();
    mockApi.post.mockResolvedValue(order({ upi_claim: { utr: "123456789012", status: "pending", failure_reason: null, created_at: "" } }));
    await render(<UpiPayCard order={order()} onSubmitted={done} />);
    await fireEvent.changeText(screen.getByLabelText("UPI reference number (UTR)"), "12345");
    await fireEvent.press(screen.getByText("I’ve paid, submit"));
    expect(await screen.findByText(/Enter the 12-digit UPI reference number/)).toBeTruthy();
    expect(mockApi.post).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText(/Attach payment screenshot/));
    await fireEvent.changeText(screen.getByLabelText("UPI reference number (UTR)"), "1234 5678 9012");
    await fireEvent.press(screen.getByText("I’ve paid, submit"));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(mockUpload).toHaveBeenCalledWith("payment-proofs", "b1");
    expect(mockApi.post).toHaveBeenCalledWith("/orders/o1/upi-payment", { utr: "123456789012", proof_path: "b1/proof.jpg" });
  });

  it("shows the waiting state while CampCart checks, and the reason after a rejection", async () => {
    const { rerender } = await render(<UpiPayCard order={order({ upi_claim: { utr: "111122223333", status: "pending", failure_reason: null, created_at: "" } })} onSubmitted={() => {}} />);
    expect(screen.getByText(/CampCart is checking it/)).toBeTruthy();
    await rerender(<UpiPayCard order={order({ upi_claim: { utr: "111122223333", status: "failed", failure_reason: "No such credit.", created_at: "" } })} onSubmitted={() => {}} />);
    expect(screen.getByText(/wasn’t found: No such credit./)).toBeTruthy();
    expect(screen.getByText("I’ve paid, submit")).toBeTruthy();
  });
});
