import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockExchange = jest.fn(async (_code: string) => ({ error: null as null | { message: string } }));
const mockSetSession = jest.fn(async (_s: { access_token: string; refresh_token: string }) => ({ error: null as null | { message: string } }));

jest.mock("@/lib/supabase", () => ({ supabase: { auth: { exchangeCodeForSession: mockExchange, setSession: mockSetSession } } }));
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn() }));
jest.mock("expo-linking", () => ({ createURL: (p: string) => `campcart://${p}` }));

 
const { completeAuthFromUrl } = require("@/lib/oauth") as typeof import("@/lib/oauth");

describe("completeAuthFromUrl", () => {
  beforeEach(() => { mockExchange.mockClear(); mockSetSession.mockClear(); });

  it("exchanges a PKCE code from the app scheme", async () => {
    await completeAuthFromUrl("campcart://auth/callback?code=abc123");
    expect(mockExchange).toHaveBeenCalledWith("abc123");
    expect(mockSetSession).not.toHaveBeenCalled();
  });

  it("handles Expo Go style URLs", async () => {
    await completeAuthFromUrl("exp://192.168.1.10:8081/--/auth/callback?code=xyz");
    expect(mockExchange).toHaveBeenCalledWith("xyz");
  });

  it("falls back to tokens in the fragment", async () => {
    await completeAuthFromUrl("campcart://reset-password#access_token=AT&refresh_token=RT&type=recovery");
    expect(mockSetSession).toHaveBeenCalledWith({ access_token: "AT", refresh_token: "RT" });
  });

  it("surfaces provider errors such as a cancelled Google consent", async () => {
    await expect(completeAuthFromUrl("campcart://auth/callback?error=access_denied&error_description=The+user+denied+access"))
      .rejects.toThrow("The user denied access");
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it("rejects an expired or reused code", async () => {
    mockExchange.mockResolvedValueOnce({ error: { message: "invalid flow state, no valid flow state found" } });
    await expect(completeAuthFromUrl("campcart://auth/callback?code=old")).rejects.toThrow("invalid flow state");
  });

  it("rejects a link with nothing usable", async () => {
    await expect(completeAuthFromUrl("campcart://auth/callback")).rejects.toThrow("incomplete or expired");
  });
});

describe("completeAuthFromUrl: duplicate redirects", () => {
  it("exchanges a code only once even if the redirect arrives twice", async () => {
    mockExchange.mockClear();
    const url = "campcart://auth/callback?code=dupe-code-1";
    await Promise.all([completeAuthFromUrl(url), completeAuthFromUrl(url)]);
    await completeAuthFromUrl(url);
    expect(mockExchange).toHaveBeenCalledTimes(1);
  });
});
