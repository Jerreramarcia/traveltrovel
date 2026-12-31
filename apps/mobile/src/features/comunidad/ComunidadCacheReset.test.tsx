import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { ComunidadCacheReset } from "./ComunidadCacheReset";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const A = "0190a000-0000-7000-8000-0000000000a1";
const B = "0190a000-0000-7000-8000-0000000000b2";
const userA = sessionFixture({ user: { id: A, emailVerified: true } });
const userB = sessionFixture({ accessToken: "access-2", user: { id: B, emailVerified: true } });

async function mount() {
  installFakeApi({});
  await sessionStore.clear();
  await sessionStore.save(userA);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["comunidad", A, "resenas", "p1", "all"], { pages: [] });
  client.setQueryData(["comunidad", A, "ocultos"], []);
  client.setQueryData(["comunidad", "guest", "creador", "x"], { profileId: "x" });
  client.setQueryData(["viajes", "t1"], { id: "t1" });
  await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <ComunidadCacheReset />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe("ComunidadCacheReset", () => {
  it("olvida reseñas, creadores ocultos y perfiles al cerrar la sesión", async () => {
    const client = await mount();
    expect(client.getQueryData(["comunidad", A, "ocultos"])).toBeDefined();
    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(["comunidad", A, "resenas", "p1", "all"])).toBeUndefined();
    expect(client.getQueryData(["comunidad", A, "ocultos"])).toBeUndefined();
    expect(client.getQueryData(["comunidad", "guest", "creador", "x"])).toBeUndefined();
    expect(client.getQueryData(["viajes", "t1"])).toBeDefined();
  });

  it("los olvida al entrar con otra cuenta", async () => {
    const client = await mount();
    await act(async () => {
      await sessionStore.save(userB);
    });
    expect(client.getQueryData(["comunidad", A, "resenas", "p1", "all"])).toBeUndefined();
    expect(client.getQueryData(["comunidad", A, "ocultos"])).toBeUndefined();
  });
});
