import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { mockAuth, mockRouter, resetMocks } from "@/testing/screenMocks";
import AuthCallback from "@/app/auth/callback";

const mockLink: { current: string | null } = { current: null };
const mockComplete = jest.fn<(url: string) => Promise<void>>();

jest.mock("expo-router", () => ({ router: require("@/testing/screenMocks").mockRouter }));
jest.mock("expo-linking", () => ({ useURL: () => mockLink.current }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@/lib/oauth", () => ({ completeAuthFromUrl: (u: string) => mockComplete(u) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => require("@/testing/screenMocks").mockAuth }));

type AuthState = typeof mockAuth & { session?: unknown; ready?: boolean };
const auth = mockAuth as AuthState;

describe("Auth callback screen", () => {
  beforeEach(() => {
    resetMocks(); mockComplete.mockReset(); mockLink.current = null;
    auth.session = null; auth.ready = true;
  });

  it("goes home when the session already exists (sign-in finished elsewhere)", async () => {
    auth.session = { access_token: "t" };
    await render(<AuthCallback />);
    expect(mockRouter.replace).toHaveBeenCalledWith("/");
  });

  it("exchanges the link and shows an error if it fails with no session", async () => {
    mockLink.current = "campcart://auth/callback?code=abc";
    mockComplete.mockRejectedValue(new Error("invalid flow state"));
    await render(<AuthCallback />);
    expect(mockComplete).toHaveBeenCalledWith("campcart://auth/callback?code=abc");
    expect(await screen.findByText("invalid flow state")).toBeTruthy();
    expect(screen.getByText("Back to login")).toBeTruthy();
  });

  it("stops waiting after 20 seconds instead of spinning forever", async () => {
    jest.useFakeTimers();
    await render(<AuthCallback />);
    expect(screen.queryByText("Back to login")).toBeNull();
    await act(async () => { jest.advanceTimersByTime(20000); });
    expect(screen.getByText("Sign-in didn't finish. Please try again.")).toBeTruthy();
    jest.useRealTimers();
  });
});
