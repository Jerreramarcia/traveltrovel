import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import "../lib/i18n";
import TabsLayout from "../../app/(tabs)/_layout";
import DiscoverRoute from "../../app/(tabs)/descubrir";
import NotificationsRoute from "../../app/notificaciones";
import { installFakeApi, reply, sessionFixture, type RecordedCall } from "../lib/testing";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import { notificationFixture, pageFixture } from "../features/notificaciones/testing";
import { profileFixture } from "../features/perfil/testing";
import { RootNavigator } from "./RootNavigator";

// La campana de Descubrir con las rutas de verdad: abrir los avisos los marca como leídos y, al
// volver, la campana ya no lleva el punto.

jest.mock("../lib/api");

function Root() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const session: SessionState = {
    status: "signedIn",
    session: sessionFixture(),
    signIn: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
  };
  return (
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={session}>
        <RootNavigator />
      </SessionContext.Provider>
    </QueryClientProvider>
  );
}

const routes = {
  _layout: Root,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/descubrir": DiscoverRoute,
  notificaciones: NotificationsRoute,
};

const callsTo = (calls: RecordedCall[], key: string) => calls.filter((c) => c.key === key);

describe("campana de notificaciones", () => {
  it("Descubrir -> avisos (se marcan leídos) -> volver: la campana pierde el punto", async () => {
    let unread = 2;
    const calls = installFakeApi({
      "GET /v1/planes": () => reply(200, { plans: [], nextCursor: null }),
      "GET /v1/perfil/yo": () => reply(200, profileFixture({ name: "Juanma Herrera" })),
      "GET /v1/notificaciones/sin-leer": () => reply(200, { count: unread }),
      "GET /v1/notificaciones": () => reply(200, pageFixture([notificationFixture()])),
      "POST /v1/notificaciones/leidas": () => {
        unread = 0;
        return reply(204);
      },
    });
    await renderRouter(routes, { initialUrl: "/descubrir" });
    // La cabecera del boceto sobre Descubrir.
    expect(screen.getByText("TravelTrovel")).toBeTruthy();
    expect(screen.getByText("¿A dónde vas?")).toBeTruthy();
    // La inicial es decorativa: el lector de pantalla no la lee.
    expect(await screen.findByText("J", { includeHiddenElements: true })).toBeTruthy();
    const bell = await screen.findByRole("button", { name: "Notificaciones, 2 sin leer" });
    expect(screen.getByTestId("notification-dot")).toBeTruthy();

    await fireEvent.press(bell);
    expect(await screen.findByText("Ana se ha unido a Kioto")).toBeTruthy();
    expect(screen).toHavePathname("/notificaciones");
    await screen.findByText("Novedades");
    expect(callsTo(calls, "POST /v1/notificaciones/leidas")).toHaveLength(1);

    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("button", { name: "Notificaciones" })).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(screen.queryByTestId("notification-dot")).toBeNull();
    expect(callsTo(calls, "POST /v1/notificaciones/leidas")).toHaveLength(1);
  });
});
