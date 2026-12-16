import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { mockGoogle, mockSupabaseAuth, resetMocks } from "@/testing/screenMocks";
import Login from "@/app/(auth)/login";

jest.mock("expo-router", () => {
  const React = require("react");
  const { Text } = require("react-native");
  const m = require("@/testing/screenMocks");
  return { router: m.mockRouter, useLocalSearchParams: () => m.mockParams.current, useFocusEffect: () => {},
    Link: ({ children }: { children: unknown }) => React.createElement(Text, null, children) };
});
// Icons need expo-asset/expo-font natively; render nothing in tests.
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("@expo-google-fonts/poppins", () => ({ useFonts: () => [true] }));
// The drawn artwork (react-native-svg) is checked visually in the browser, not in unit tests.
jest.mock("@/components/login/SpaceBackground", () => ({ SpaceBackground: () => null }));
jest.mock("@/components/SpaceScene", () => ({ SpaceScene: () => null }));
jest.mock("@/components/login/CampCartLogo", () => ({ CampCartLogo: () => null }));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: require("@/testing/screenMocks").mockSupabaseAuth } }));
jest.mock("@/lib/oauth", () => ({ signInWithGoogle: require("@/testing/screenMocks").mockGoogle }));

describe("Login screen", () => {
  beforeEach(resetMocks);

  it("asks for both fields before calling Supabase", async () => {
    await render(<Login />);
    expect(screen.queryByLabelText("Email")).toBeNull(); // email form stays hidden until asked for
    await fireEvent.press(screen.getByText("Continue with email"));
    await fireEvent.press(screen.getByText("Log in"));
    expect(await screen.findByText("Enter your email and password.")).toBeTruthy();
    expect(mockSupabaseAuth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("normalises the email and shows a friendly message for bad credentials", async () => {
    mockSupabaseAuth.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    await render(<Login />);
    await fireEvent.press(screen.getByText("Continue with email"));
    await fireEvent.changeText(screen.getByLabelText("Email"), "  Student@College.EDU ");
    await fireEvent.changeText(screen.getByLabelText("Password"), "secret123");
    await fireEvent.press(screen.getByText("Log in"));
    expect(await screen.findByText("Wrong email or password.")).toBeTruthy();
    expect(mockSupabaseAuth.signInWithPassword).toHaveBeenCalledWith({ email: "student@college.edu", password: "secret123" });
  });

  it("explains an unconfirmed email", async () => {
    mockSupabaseAuth.signInWithPassword.mockResolvedValue({ error: { message: "Email not confirmed" } });
    await render(<Login />);
    await fireEvent.press(screen.getByText("Continue with email"));
    await fireEvent.changeText(screen.getByLabelText("Email"), "a@b.co");
    await fireEvent.changeText(screen.getByLabelText("Password"), "x");
    await fireEvent.press(screen.getByText("Log in"));
    expect(await screen.findByText(/Confirm your email first/)).toBeTruthy();
  });

  it("shows the error when Google sign-in fails", async () => {
    mockGoogle.mockRejectedValue(new Error("Sign-in link is incomplete or expired. Try again."));
    await render(<Login />);
    await fireEvent.press(screen.getByText("Continue with Google"));
    expect(await screen.findByText("Sign-in link is incomplete or expired. Try again.")).toBeTruthy();
  });

  it("stays quiet when the user closes the Google window", async () => {
    mockGoogle.mockResolvedValue(false);
    await render(<Login />);
    await fireEvent.press(screen.getByText("Continue with Google"));
    await waitFor(() => expect(mockGoogle).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/failed/i)).toBeNull();
  });

  it("opens the privacy policy and terms pages", async () => {
    const { mockRouter } = require("@/testing/screenMocks");
    await render(<Login />);
    await fireEvent.press(screen.getByText("Privacy Policy"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/legal", params: { doc: "privacy" } });
    await fireEvent.press(screen.getByText("Terms of Service"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/legal", params: { doc: "terms" } });
  });
});
