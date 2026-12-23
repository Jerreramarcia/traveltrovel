import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { refocus } from "../../lib/focusEffectMock";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { NotificationBell } from "./NotificationBell";
import { renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

const unreadRoute = "GET /v1/notificaciones/sin-leer";

describe("NotificationBell", () => {
  it("with unread notifications the label counts them and the dot shows", async () => {
    installFakeApi({ [unreadRoute]: () => reply(200, { count: 2 }) });
    await renderApp(<NotificationBell />);
    expect(await screen.findByRole("button", { name: "Notificaciones, 2 sin leer" })).toBeTruthy();
    expect(screen.getByTestId("notification-dot")).toBeTruthy();
  });

  it("with nothing unread it is just «Notificaciones», without the dot", async () => {
    const calls = installFakeApi({ [unreadRoute]: () => reply(200, { count: 0 }) });
    await renderApp(<NotificationBell />);
    await waitFor(() => {
      expect(calls.filter((c) => c.key === unreadRoute)).toHaveLength(1);
    });
    expect(screen.getByRole("button", { name: "Notificaciones" })).toBeTruthy();
    expect(screen.queryByTestId("notification-dot")).toBeNull();
  });

  it("if the count fails it stays a plain bell", async () => {
    installFakeApi({ [unreadRoute]: () => reply(500) });
    await renderApp(<NotificationBell />);
    expect(await screen.findByRole("button", { name: "Notificaciones" })).toBeTruthy();
    expect(screen.queryByTestId("notification-dot")).toBeNull();
  });

  it("pressing it opens /notificaciones", async () => {
    installFakeApi({ [unreadRoute]: () => reply(200, { count: 2 }) });
    await renderApp(<NotificationBell />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Notificaciones, 2 sin leer" }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith("/notificaciones");
  });

  it("asks for the count again when the screen gets the focus back", async () => {
    let count = 2;
    const calls = installFakeApi({ [unreadRoute]: () => reply(200, { count }) });
    await renderApp(<NotificationBell />);
    await screen.findByRole("button", { name: "Notificaciones, 2 sin leer" });
    count = 3;
    refocus();
    expect(await screen.findByRole("button", { name: "Notificaciones, 3 sin leer" })).toBeTruthy();
    expect(calls.filter((c) => c.key === unreadRoute)).toHaveLength(2);
  });
});
