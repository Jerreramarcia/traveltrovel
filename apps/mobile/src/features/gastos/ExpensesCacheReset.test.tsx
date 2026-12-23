import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { ExpensesCacheReset } from "./ExpensesCacheReset";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const userA = sessionFixture({
  user: { id: "0190a000-0000-7000-8000-0000000000a1", emailVerified: true },
});
const userB = sessionFixture({
  accessToken: "access-2",
  user: { id: "0190a000-0000-7000-8000-0000000000b2", emailVerified: true },
});

async function mount() {
  installFakeApi({});
  await sessionStore.clear();
  await sessionStore.save(userA);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["gastos", "trip-1", "resumen"], { total: { amountMinor: 14830 } });
  client.setQueryData(["gastos", "trip-1", "saldos"], { people: [{ name: "Ana" }] });
  await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <ExpensesCacheReset />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe("ExpensesCacheReset", () => {
  it("forgets expenses and balances when the session closes", async () => {
    const client = await mount();
    expect(client.getQueryData(["gastos", "trip-1", "resumen"])).toBeDefined();
    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(["gastos", "trip-1", "resumen"])).toBeUndefined();
    expect(client.getQueryData(["gastos", "trip-1", "saldos"])).toBeUndefined();
  });

  it("forgets them when another account signs in", async () => {
    const client = await mount();
    await act(async () => {
      await sessionStore.save(userB);
    });
    expect(client.getQueryData(["gastos", "trip-1", "resumen"])).toBeUndefined();
    expect(client.getQueryData(["gastos", "trip-1", "saldos"])).toBeUndefined();
  });
});
