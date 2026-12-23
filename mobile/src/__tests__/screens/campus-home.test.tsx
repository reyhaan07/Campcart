import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { mockApi, mockAuth, mockRouter, resetMocks } from "@/testing/screenMocks";
import CampusHome from "@/app/(hub)/index";

const mockAlert = jest.fn();
const mockOpenBrowser = jest.fn(async (_url: string) => ({ type: "opened" }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));
jest.mock("expo-router", () => ({ router: { ...require("@/testing/screenMocks").mockRouter, navigate: jest.fn() }, useFocusEffect: () => {}, useIsFocused: () => false }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@/lib/alert", () => ({ alert: (...a: unknown[]) => mockAlert(...a) }));
jest.mock("@/services/api", () => ({ api: require("@/testing/screenMocks").mockApi, errorMessage: (e: unknown) => (e instanceof Error ? e.message : "x") }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => require("@/testing/screenMocks").mockAuth }));

describe("Campus home", () => {
  beforeEach(() => { resetMocks(); mockAlert.mockReset(); mockAuth.me = { full_name: "Akilasri R", unread_notifications: 3 }; });

  it("greets the user, shows the tiles and upcoming events", async () => {
    mockApi.get.mockResolvedValue({ notices: [], events: [
      { id: "e1", title: "Internal Exam", starts_on: "2027-05-25", location: null },
      { id: "e2", title: "College Fest", starts_on: "2027-06-02", location: "Ground" },
    ] });
    await render(<CampusHome />);
    expect(screen.getByText("Hello, Akilasri 👋")).toBeTruthy();
    expect(screen.getByLabelText("Notifications, 3 unread")).toBeTruthy();
    for (const t of ["Transport", "Attendance", "Hostel", "Canteen", "CampCart", "Notices", "Academics", "Fees", "Profile"]) expect(screen.getByText(t)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("• Internal Exam: 25 May")).toBeTruthy());
    expect(screen.getByText("• College Fest: 2 Jun")).toBeTruthy();
    expect(mockApi.get).toHaveBeenCalledWith("/campus/home");
  });

  it("opens CampCart, Notices and Profile; other tiles say coming soon", async () => {
    mockApi.get.mockResolvedValue({ notices: [], events: [] });
    await render(<CampusHome />);
    await waitFor(() => expect(screen.getByText("No upcoming events yet.")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText("CampCart"));
    expect(mockRouter.push).toHaveBeenCalledWith("/shop");
    await fireEvent.press(screen.getByLabelText("Notices"));
    expect(mockRouter.push).toHaveBeenCalledWith("/notices");
    await fireEvent.press(screen.getByLabelText("Profile"));
    expect(mockRouter.push).toHaveBeenCalledWith("/me");
    await fireEvent.press(screen.getByLabelText("Hostel, coming soon"));
    expect(mockAlert).toHaveBeenCalledWith("Hostel is coming soon", expect.any(String));
    expect(mockRouter.push).toHaveBeenCalledTimes(3);
  });

  it("opens the 3D campus tour from the button at the top", async () => {
    mockApi.get.mockResolvedValue({ notices: [], events: [] });
    await render(<CampusHome />);
    await fireEvent.press(screen.getByLabelText("Open the 3D campus tour"));
    expect(mockOpenBrowser).toHaveBeenCalledWith("https://web-production-0cf4a003.up.railway.app/");
    expect(screen.getByText("3D Campus")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Main Block, Gnanamani College of Technology. Open the 3D campus tour"));
    expect(mockOpenBrowser).toHaveBeenCalledTimes(2);
  });

  it("opens the college fee payment gateway from the Fees tile", async () => {
    mockApi.get.mockResolvedValue({ notices: [], events: [] });
    await render(<CampusHome />);
    await fireEvent.press(screen.getByLabelText("Fees"));
    expect(mockOpenBrowser).toHaveBeenCalledWith("http://payment.gct.org.in/auth/login");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockAlert).not.toHaveBeenCalled();
  });
});
