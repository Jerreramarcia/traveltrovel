import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { NotificationBell } from "./NotificationBell";
import { NotificationsCacheReset } from "./NotificationsCacheReset";
import { testQueryClient } from "./testing";
import { unreadCountQueryKey } from "./useNotifications";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const userA = sessionFixture({
  user: { id: "0190a000-0000-7000-8000-0000000000a1", emailVerified: true },
});
const userB = sessionFixture({
  accessToken: "access-2",
  user: { id: "0190a000-0000-7000-8000-0000000000b2", emailVerified: true },
});

describe("NotificationsCacheReset", () => {
  it("forgets the previous account's notifications when the session closes or changes", async () => {
    installFakeApi({ "GET /v1/notificaciones/sin-leer": () => reply(200, { count: 3 }) });
    await sessionStore.clear();
    await sessionStore.save(userA);
    const client = testQueryClient();
    await render(
      <QueryClientProvider client={client}>
        <SessionProvider>
          <NotificationsCacheReset />
          <NotificationBell />
        </SessionProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "Notificaciones, 3 sin leer" })).toBeTruthy();
    expect(client.getQueryData(unreadCountQueryKey(userA.user.id))).toEqual({ count: 3 });

    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(unreadCountQueryKey(userA.user.id))).toBeUndefined();
    // Solo queda la consulta vacía (desactivada) de la campana sin sesión.
    const kept = client.getQueryCache().findAll({ queryKey: ["notificaciones"] });
    expect(kept.filter((query) => query.state.data !== undefined)).toHaveLength(0);

    await act(async () => {
      await sessionStore.save(userB);
    });
    expect(client.getQueryData(unreadCountQueryKey(userA.user.id))).toBeUndefined();
  });
});
