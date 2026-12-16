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
jest.mock("@/lib/supabase", () => ({ supabase: { auth: require("@/testing/screenMocks").mockSupabaseAuth } }));
jest.mock("@/lib/oauth", () => ({ signInWithGoogle: require("@/testing/screenMocks").mockGoogle }));

describe("Login screen", () => {
  beforeEach(resetMocks);

  it("asks for both fields before calling Supabase", async () => {
    await render(<Login />);
    await fireEvent.press(screen.getByText("Log in"));
    expect(await screen.findByText("Enter your email and password.")).toBeTruthy();
    expect(mockSupabaseAuth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("normalises the email and shows a friendly message for bad credentials", async () => {
    mockSupabaseAuth.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    await render(<Login />);
    await fireEvent.changeText(screen.getByLabelText("Email"), "  Student@College.EDU ");
    await fireEvent.changeText(screen.getByLabelText("Password"), "secret123");
    await fireEvent.press(screen.getByText("Log in"));
    expect(await screen.findByText("Wrong email or password.")).toBeTruthy();
    expect(mockSupabaseAuth.signInWithPassword).toHaveBeenCalledWith({ email: "student@college.edu", password: "secret123" });
  });

  it("explains an unconfirmed email", async () => {
    mockSupabaseAuth.signInWithPassword.mockResolvedValue({ error: { message: "Email not confirmed" } });
    await render(<Login />);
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
});
