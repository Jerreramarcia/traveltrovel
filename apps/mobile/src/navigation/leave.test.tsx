import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent } from "@testing-library/react-native";
import { router, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { type ReactNode, useState } from "react";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import TabsLayout from "../../app/(tabs)/_layout";
import TripsLayout from "../../app/viajes/_layout";
import LeaveRoute from "../../app/viajes/[tripId]/salir";
import LeftRoute from "../../app/viajes/salido";
import { installFakeApi, reply, sessionFixture } from "../lib/testing";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import { ana, me, travelersFixture, TRIP_ID, tripFixture } from "../features/grupo/testing";
import { RootNavigator } from "./RootNavigator";

// Salir del viaje con las rutas de verdad: la despedida queda sola sobre las pestañas y «Ir a Mis
// viajes» (o volver) nunca regresa a una pantalla del viaje que se dejó.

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

function stub(name: string, next?: string): () => ReactNode {
  return function Stub() {
    const r = useRouter();
    return (
      <>
        <Text>{name}</Text>
        {next === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="siguiente"
            onPress={() => {
              r.push(next);
            }}
          >
            <Text>siguiente</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="volver"
          onPress={() => {
            r.back();
          }}
        >
          <Text>volver</Text>
        </Pressable>
      </>
    );
  };
}

const routes = {
  _layout: Root,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/descubrir": stub("Descubrir"),
  "(tabs)/mis-viajes": stub("Mis viajes", `/viajes/${TRIP_ID}`),
  "viajes/_layout": TripsLayout,
  "viajes/[tripId]/subidas": () => null,
  "viajes/[tripId]/index": stub("Viaje", `/viajes/${TRIP_ID}/ficha`),
  "viajes/[tripId]/ficha": stub("Ficha", `/viajes/${TRIP_ID}/salir`),
  "viajes/[tripId]/salir": LeaveRoute,
  "viajes/salido": LeftRoute,
};

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

async function leaveAsTraveler() {
  installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture({ myRole: "traveler" })),
    [`GET /v1/viajes/${TRIP_ID}/viajeros`]: () =>
      reply(
        200,
        travelersFixture({
          members: [
            { ...ana, role: "organizer" },
            { ...me, role: "traveler" },
          ],
          pending: [],
        }),
      ),
    [`POST /v1/viajes/${TRIP_ID}/salir`]: () => reply(204),
  });
  const app = await renderRouter(routes, { initialUrl: "/mis-viajes" });
  await press("siguiente");
  await press("siguiente");
  await press("siguiente");
  expect(await screen.findByText("¿Salir de «Kioto»?")).toBeTruthy();
  await press("Salir del viaje");
  expect(await screen.findByText("Has salido de Kioto")).toBeTruthy();
  expect(screen).toHavePathname("/viajes/salido");
  return app;
}

describe("salir del viaje", () => {
  it("salir -> salido -> Ir a Mis viajes: sin camino de vuelta al viaje", async () => {
    await leaveAsTraveler();
    await press("Ir a Mis viajes");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
    expect(screen.queryByText("Ficha")).toBeNull();
    // Solo queda el historial de pestañas.
    await press("volver");
    expect(screen).toHavePathname("/descubrir");
    expect(router.canGoBack()).toBe(false);
  });

  it("salido -> volver también lleva a Mis viajes", async () => {
    await leaveAsTraveler();
    await press("Volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
    expect(screen.queryByText("Viaje")).toBeNull();
  });
});
