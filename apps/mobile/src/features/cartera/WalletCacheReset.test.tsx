import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { WalletCacheReset } from "./WalletCacheReset";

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
  client.setQueryData(["cartera", "trip-1"], [{ title: "Seguro de viaje", visibility: "private" }]);
  client.setQueryData(["cartera", "trip-1", "reserva", "booking-1"], {
    code: { text: "QR-123", format: "qr" },
  });
  await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <WalletCacheReset />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe("WalletCacheReset", () => {
  it("olvida las reservas cuando se cierra la sesión", async () => {
    const client = await mount();
    expect(client.getQueryData(["cartera", "trip-1"])).toBeDefined();
    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(["cartera", "trip-1"])).toBeUndefined();
    expect(client.getQueryData(["cartera", "trip-1", "reserva", "booking-1"])).toBeUndefined();
  });

  it("las olvida cuando entra otra cuenta", async () => {
    const client = await mount();
    await act(async () => {
      await sessionStore.save(userB);
    });
    expect(client.getQueryData(["cartera", "trip-1"])).toBeUndefined();
    expect(client.getQueryData(["cartera", "trip-1", "reserva", "booking-1"])).toBeUndefined();
  });
});
