import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import "../lib/i18n";
import TabsLayout from "../../app/(tabs)/_layout";
import ProfileTab from "../../app/(tabs)/perfil";
import CreatorByIdRoute from "../../app/creadores/[profileId]";
import PublicListRoute from "../../app/listas/[listId]";
import CreatorByUsernameRoute from "../../app/perfil/[username]";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import {
  creatorFixture,
  CREATOR_ID,
  LIST_ID,
  publicListFixture,
} from "../features/comunidad/testing";
import { installFakeApi, reply } from "../lib/testing";
import { ToastProvider } from "../lib/toast";
import { RootNavigator } from "./RootNavigator";

// Las páginas públicas de la comunidad con las rutas de verdad: `/perfil` sigue siendo la pestaña
// Perfil aunque `perfil/[username]` viva al lado, y el autor (`creatorHref`), la lista pública y
// el perfil por id llegan a su pantalla. Sin cuenta: se ven sin ella.

jest.mock("../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../lib/secureStoreMock")>("../lib/secureStoreMock")
    .secureStoreMock(),
);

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
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </SessionContext.Provider>
    </QueryClientProvider>
  );
}

const routes = {
  _layout: Root,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/perfil": ProfileTab,
  "perfil/[username]": CreatorByUsernameRoute,
  "creadores/[profileId]": CreatorByIdRoute,
  "listas/[listId]": PublicListRoute,
};

beforeEach(() => {
  installFakeApi({
    "GET /v1/perfil/lucia.viaja": () => reply(200, creatorFixture()),
    [`GET /v1/creadores/${CREATOR_ID}`]: () => reply(200, creatorFixture({ username: null })),
    [`GET /v1/listas/${LIST_ID}`]: () => reply(200, publicListFixture()),
  });
});

describe("rutas de la comunidad", () => {
  it("/perfil is still the Perfil tab", async () => {
    await renderRouter(routes, { initialUrl: "/perfil" });
    expect(await screen.findByTestId("signed-out")).toBeTruthy();
    expect(screen).toHavePathname("/perfil");
  });

  it("/perfil/<user> opens the creator page by @user", async () => {
    await renderRouter(routes, { initialUrl: "/perfil/lucia.viaja" });
    expect(await screen.findByRole("header", { name: "Lucía F." })).toBeTruthy();
    expect(screen.getByText("@lucia.viaja · Valencia")).toBeTruthy();
    expect(screen.queryByTestId("signed-out")).toBeNull();
  });

  it("/creadores/<id> opens the creator page by id", async () => {
    await renderRouter(routes, { initialUrl: `/creadores/${CREATOR_ID}` });
    expect(await screen.findByRole("header", { name: "Lucía F." })).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it("/listas/<id> opens the public list without an account", async () => {
    await renderRouter(routes, { initialUrl: `/listas/${LIST_ID}` });
    expect(await screen.findByRole("header", { name: "Roma en tres cafés" })).toBeTruthy();
  });
});
