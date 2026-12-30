import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import "../lib/i18n";
import StopRoute from "../../app/planes/[planId]/parada/[stopId]";
import SheetRoute from "../../app/planes/[planId]/a-mi-dia";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import { planDetailFixture, planId, stopId } from "../features/planes/testing";
import { installFakeApi, reply, sessionFixture } from "../lib/testing";
import { RootNavigator } from "./RootNavigator";
import { ToastProvider } from "../lib/toast";

// «Añadir a mi día» con las rutas de verdad: al volver de entrar la tarjeta de la parada abre la
// hoja encima, y al cerrarla se sigue en la tarjeta.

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
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </SessionContext.Provider>
    </QueryClientProvider>
  );
}

const routes = {
  _layout: Root,
  "planes/[planId]/parada/[stopId]": StopRoute,
  "planes/[planId]/a-mi-dia": SheetRoute,
};

describe("añadir a mi día", () => {
  it("the card opens the sheet over itself and closing it goes back to the card", async () => {
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture()),
      [`GET /v1/planes/${planId(1)}/usar/opciones`]: () => reply(200, { trips: [] }),
      "GET /v1/viajes": () => reply(200, { trips: [] }),
    });
    await renderRouter(routes, {
      initialUrl: `/planes/${planId(1)}/parada/${stopId(1)}?anadir=1`,
    });
    expect(await screen.findByRole("header", { name: "Añadir a mi día" })).toBeTruthy();
    expect(screen).toHavePathname(`/planes/${planId(1)}/a-mi-dia`);
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen).toHavePathname(`/planes/${planId(1)}/parada/${stopId(1)}`);
  });
});
