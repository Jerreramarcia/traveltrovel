import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent } from "@testing-library/react-native";
import { Stack, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { ToastProvider } from "../../lib/toast";
import { SessionProvider } from "../identidad";
import { AddMemoryScreen } from "./AddMemoryScreen";
import { TRIP_ID, tripFixture } from "./testing";

// La salida de «Añadir recuerdo» con el navegador de verdad.

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

function Home() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="abrir"
      onPress={() => {
        router.push("/nuevo");
      }}
    >
      <Text>abrir</Text>
    </Pressable>
  );
}

const press = async (name: string) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

it("going back with a note written asks before discarding it", async () => {
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  await setNetwork({ online: true });
  installFakeApi({ [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture()) });
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SessionProvider>{children}</SessionProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: Home,
      nuevo: () => <AddMemoryScreen tripId={TRIP_ID} travelerCount={3} />,
    },
    { initialUrl: "/", wrapper },
  );
  await press("abrir");
  await fireEvent.changeText(await screen.findByLabelText("Nota (opcional)"), "Lo mejor.");
  await press("Volver");
  expect(await screen.findByText("¿Descartar el recuerdo?")).toBeTruthy();
  await press("Seguir editando");
  expect(screen.getByDisplayValue("Lo mejor.")).toBeTruthy();
  await press("Volver");
  await press("Descartar");
  expect(await screen.findByRole("button", { name: "abrir" })).toBeTruthy();
});
