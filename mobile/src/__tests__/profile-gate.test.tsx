import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { ProfileGate } from "@/components/ProfileGate";

const mockReplace = jest.fn();
let mockSegments: string[] = [];
let mockAuth: { ready: boolean; session: object | null; me: { phone: string | null; accepted_terms_at: string | null } | null };
jest.mock("expo-router", () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a) }, useSegments: () => mockSegments }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth }));

describe("ProfileGate (mobile number is compulsory)", () => {
  beforeEach(() => { mockReplace.mockReset(); mockSegments = ["checkout"]; });

  it("sends a signed-in user without a phone to Your details from any screen", async () => {
    mockAuth = { ready: true, session: {}, me: { phone: null, accepted_terms_at: "2026-01-01" } };
    await render(<ProfileGate />);
    expect(mockReplace).toHaveBeenCalledWith("/complete-profile");
  });

  it("treats a blank phone as missing", async () => {
    mockAuth = { ready: true, session: {}, me: { phone: "  ", accepted_terms_at: "2026-01-01" } };
    await render(<ProfileGate />);
    expect(mockReplace).toHaveBeenCalledWith("/complete-profile");
  });

  it("leaves complete profiles, signed-out users and the open screens alone", async () => {
    mockAuth = { ready: true, session: {}, me: { phone: "9876543210", accepted_terms_at: "2026-01-01" } };
    await render(<ProfileGate />);
    mockAuth = { ready: true, session: null, me: null };
    await render(<ProfileGate />);
    mockAuth = { ready: true, session: {}, me: { phone: null, accepted_terms_at: null } };
    for (const s of ["complete-profile", "(auth)", "legal"]) { mockSegments = [s]; await render(<ProfileGate />); }
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
