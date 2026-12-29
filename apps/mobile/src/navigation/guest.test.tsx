import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import "../lib/i18n";
import TabsLayout from "../../app/(tabs)/_layout";
import DiscoverRoute from "../../app/(tabs)/descubrir";
import { LoginScreen } from "../features/identidad";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import { plansFixture } from "../features/planes/testing";
import { installFakeApi, reply } from "../lib/testing";
import { RootNavigator } from "./RootNavigator";

// Explorar sin cuenta con las rutas de verdad: Entrar -> «Explorar planes sin cuenta» -> Descubrir
// con la barra de invitado (solo Descubrir y «Entrar»).

jest.mock("../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../lib/secureStoreMock")>("../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));
jest.mock("expo-linking", () => ({ createURL: (path: string) => `traveltrovel://${path}` }));

function Root() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const session: SessionState = {
    status: "signedOut",
    session: null,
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
  entrar: LoginScreen,
};

describe("explorar sin cuenta", () => {
  it("Entrar ofrece «Explorar planes sin cuenta» y lleva a Descubrir con la barra de invitado", async () => {
    installFakeApi({
      "GET /v1/planes": () => reply(200, { plans: plansFixture(), nextCursor: null }),
    });
    await renderRouter(routes, { initialUrl: "/entrar" });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Explorar planes sin cuenta" }),
    );
    expect(await screen.findByText("Planes destacados")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    const labels = screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string);
    expect(labels).toEqual(["Descubrir", "Entrar"]);
    // Sin cuenta, la cabecera es la marca sola.
    expect(screen.getAllByText("TravelTrovel").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Notificaciones/ })).toBeNull();
  });
});
