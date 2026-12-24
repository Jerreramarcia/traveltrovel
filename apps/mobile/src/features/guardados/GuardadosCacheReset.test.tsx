import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { GuardadosCacheReset } from "./GuardadosCacheReset";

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
  client.setQueryData(["guardados", A, "planes"], [{ id: "p1" }]);
  client.setQueryData(["guardados", A, "lista", "l1"], { id: "l1" });
  client.setQueryData(["viajes", "t1"], { id: "t1" });
  await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <GuardadosCacheReset />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe("GuardadosCacheReset", () => {
  it("forgets the saved plans, places and lists when the session closes", async () => {
    const client = await mount();
    expect(client.getQueryData(["guardados", A, "planes"])).toBeDefined();
    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(["guardados", A, "planes"])).toBeUndefined();
    expect(client.getQueryData(["guardados", A, "lista", "l1"])).toBeUndefined();
    expect(client.getQueryData(["viajes", "t1"])).toBeDefined();
  });

  it("forgets them when another account signs in", async () => {
    const client = await mount();
    await act(async () => {
      await sessionStore.save(userB);
    });
    expect(client.getQueryData(["guardados", A, "planes"])).toBeUndefined();
    expect(client.getQueryData(["guardados", A, "lista", "l1"])).toBeUndefined();
  });
});
