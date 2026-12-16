import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { mockApi, mockAuth, mockRouter, mockSupabaseAuth, resetMocks } from "@/testing/screenMocks";
import CompleteProfile from "@/app/complete-profile";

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

const me = { id: "u1", email: "student@college.edu", full_name: "", phone: null, accepted_terms_at: null };

describe("Complete profile screen", () => {
  beforeEach(() => { resetMocks(); mockAuth.me = { ...me }; });

  it("pre-fills the name from Google when the profile has none", async () => {
    mockSupabaseAuth.getUser.mockResolvedValue({ data: { user: { user_metadata: { full_name: "Asha Kumar" } } } });
    await render(<CompleteProfile />);
    await waitFor(() => expect(screen.getByLabelText("Full name").props.value).toBe("Asha Kumar"));
  });

  it("validates phone and terms before saving", async () => {
    await render(<CompleteProfile />);
    await fireEvent.changeText(screen.getByLabelText("Full name"), "Asha Kumar");
    await fireEvent.changeText(screen.getByLabelText("Mobile number"), "12345");
    await fireEvent.press(screen.getByText("Continue"));
    expect(await screen.findByText(/10-digit mobile number/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Mobile number"), "98765 43210");
    await fireEvent.press(screen.getByText("Continue"));
    expect(await screen.findByText("Accept the terms to continue.")).toBeTruthy();
    expect(mockApi.patch).not.toHaveBeenCalled();
  });

  it("saves name, cleaned phone and terms, then goes home", async () => {
    mockApi.patch.mockResolvedValue({ ...me, full_name: "Asha Kumar" });
    await render(<CompleteProfile />);
    await fireEvent.changeText(screen.getByLabelText("Full name"), "  Asha Kumar ");
    await fireEvent.changeText(screen.getByLabelText("Mobile number"), "98765 43210");
    await fireEvent.press(screen.getByRole("checkbox"));
    await fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(mockApi.patch).toHaveBeenCalledWith("/me", { full_name: "Asha Kumar", phone: "9876543210", accept_terms: true });
    expect(mockAuth.refreshMe).toHaveBeenCalled();
  });

  it("lets the user switch account", async () => {
    await render(<CompleteProfile />);
    await fireEvent.press(screen.getByText("Use a different account"));
    expect(mockAuth.signOut).toHaveBeenCalled();
  });
});
