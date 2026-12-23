import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { PushTaps } from "@/components/PushTaps";
import { notificationTarget } from "@/lib/notification-target";

const mockPush = jest.fn();
const mockPost = jest.fn(async (_url: string) => ({}));
const mockClear = jest.fn();
let mockLast: unknown;
let mockAuth: { session: object | null; me: { roles: string[] } | null; refreshMe: () => Promise<void> };
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("@/services/api", () => ({ api: { post: (url: string) => mockPost(url) } }));
jest.mock("expo-notifications", () => ({
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  useLastNotificationResponse: () => mockLast,
  clearLastNotificationResponse: () => mockClear(),
}));

const tap = (data: object, action = "expo.modules.notifications.actions.DEFAULT") =>
  ({ actionIdentifier: action, notification: { request: { content: { data } } } });

describe("Tapping a phone push notification", () => {
  beforeEach(() => {
    mockPush.mockReset(); mockPost.mockClear(); mockClear.mockReset();
    mockAuth = { session: {}, me: { roles: ["buyer"] }, refreshMe: async () => {} };
  });

  it("opens the order and marks the notification read", async () => {
    mockLast = tap({ notification_id: "n1", type: "order_status", data: { order_id: "o1" } });
    await render(<PushTaps />);
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "o1" } });
    expect(mockPost).toHaveBeenCalledWith("/notifications/n1/read");
    expect(mockClear).toHaveBeenCalled();
  });

  it("sends sellers to their own order screen, and anything else to the bell", async () => {
    mockAuth.me = { roles: ["buyer", "seller"] };
    mockLast = tap({ notification_id: "n2", type: "new_order", data: { order_id: "o2" } });
    await render(<PushTaps />);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/seller/order/[id]", params: { id: "o2" } });
    mockLast = tap({ notification_id: "n3", type: "account", data: {} });
    await render(<PushTaps />);
    expect(mockPush).toHaveBeenLastCalledWith("/notifications");
  });

  it("waits until signed in and ignores dismiss actions", async () => {
    mockLast = tap({ type: "order_status", data: { order_id: "o1" } });
    mockAuth = { session: null, me: null, refreshMe: async () => {} };
    await render(<PushTaps />);
    mockAuth = { session: {}, me: { roles: ["buyer"] }, refreshMe: async () => {} };
    mockLast = tap({ type: "order_status", data: { order_id: "o1" } }, "expo.modules.notifications.actions.DISMISS");
    await render(<PushTaps />);
    mockLast = null;
    await render(<PushTaps />);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("uses the same routes as the bell list", () => {
    expect(notificationTarget("phone_required", {}, false)).toBe("/profile-edit");
    expect(notificationTarget("settlement", { settlement_id: "s" }, true)).toEqual({ pathname: "/seller/earnings" });
    expect(notificationTarget("complaint_update", { complaint_id: "c" }, false)).toEqual({ pathname: "/support/[id]", params: { id: "c" } });
    expect(notificationTarget("account", null, false)).toBeNull();
  });
});
