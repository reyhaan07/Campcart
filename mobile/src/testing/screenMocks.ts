/** Shared jest mocks for screen tests: expo-router, the API client, auth context and Supabase. */
import { jest } from "@jest/globals";

export const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn() };
export const mockParams: { current: Record<string, string> } = { current: {} };
export const mockApi = { get: jest.fn<(...a: unknown[]) => Promise<unknown>>(), post: jest.fn<(...a: unknown[]) => Promise<unknown>>(), patch: jest.fn<(...a: unknown[]) => Promise<unknown>>() };
export const mockAuth = {
  me: null as Record<string, unknown> | null,
  refreshMe: jest.fn(async () => {}),
  signOut: jest.fn(async () => {}),
};
export const mockSupabaseAuth = {
  signInWithPassword: jest.fn<(...a: unknown[]) => Promise<{ error: { message: string } | null }>>(),
  getUser: jest.fn<() => Promise<{ data: { user: { user_metadata: Record<string, string> } | null } }>>(),
};
export const mockGoogle = jest.fn<() => Promise<boolean>>();

export function resetMocks() {
  for (const f of [...Object.values(mockRouter), ...Object.values(mockApi), mockAuth.refreshMe, mockAuth.signOut,
    ...Object.values(mockSupabaseAuth), mockGoogle]) (f as jest.Mock).mockReset();
  mockAuth.refreshMe.mockImplementation(async () => {});
  mockSupabaseAuth.getUser.mockResolvedValue({ data: { user: null } });
  mockParams.current = {};
  mockAuth.me = null;
}
