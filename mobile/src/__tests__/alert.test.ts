import { afterEach, describe, expect, it, jest } from "@jest/globals";

const mockNative = jest.fn();
let mockOS = "web";
jest.mock("react-native", () => ({ Alert: { alert: (...a: unknown[]) => mockNative(...a) }, Platform: { get OS() { return mockOS; } } }));
const { alert } = require("@/lib/alert") as typeof import("@/lib/alert");

describe("cross-platform alert", () => {
  const g = globalThis as unknown as { window: { confirm: jest.Mock; alert: jest.Mock } };
  afterEach(() => { mockOS = "web"; mockNative.mockReset(); });

  it("uses window.confirm on the web and runs the action button on OK", () => {
    g.window = { confirm: jest.fn(() => true), alert: jest.fn() };
    const logOut = jest.fn(), cancel = jest.fn();
    alert("Log out?", "", [{ text: "Cancel", style: "cancel", onPress: cancel }, { text: "Log out", style: "destructive", onPress: logOut }]);
    expect(g.window.confirm).toHaveBeenCalledWith("Log out?\n\nOK: Log out");
    expect(logOut).toHaveBeenCalled(); expect(cancel).not.toHaveBeenCalled();
  });

  it("runs the other button when the web user cancels", () => {
    g.window = { confirm: jest.fn(() => false), alert: jest.fn() };
    const keep = jest.fn(), view = jest.fn();
    alert("Added to cart", "Pen × 1", [{ text: "Keep shopping", onPress: keep }, { text: "View cart", onPress: view }]);
    expect(view).not.toHaveBeenCalled(); expect(keep).toHaveBeenCalled();
  });

  it("uses window.alert for a plain message, and the native Alert on phones", () => {
    g.window = { confirm: jest.fn(), alert: jest.fn() };
    alert("Saved");
    expect(g.window.alert).toHaveBeenCalledWith("Saved");
    mockOS = "android";
    alert("Saved", "ok");
    expect(mockNative).toHaveBeenCalledWith("Saved", "ok", undefined);
  });
});
