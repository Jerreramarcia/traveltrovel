import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { summaryFixture } from "./testing";
import { TripsCacheReset } from "./TripsCacheReset";
import { TripsListScreen } from "./TripsListScreen";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const userA = sessionFixture({
  user: { id: "0190a000-0000-7000-8000-0000000000a1", emailVerified: true },
});
const userB = sessionFixture({
  accessToken: "access-2",
  user: { id: "0190a000-0000-7000-8000-0000000000b2", emailVerified: true },
});

describe("TripsCacheReset", () => {
  it("does not show the previous account's trips to the next account, even offline", async () => {
    let offline = false;
    installFakeApi({
      "GET /v1/viajes": () => {
        if (offline) throw new TypeError("Network request failed");
        return reply(200, { trips: [summaryFixture({ name: "Viaje de A" })] });
      },
    });
    await sessionStore.clear();
    await sessionStore.save(userA);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await render(
      <QueryClientProvider client={client}>
        <SessionProvider>
          <TripsCacheReset />
          <TripsListScreen />
        </SessionProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Viaje de A")).toBeTruthy();

    await act(async () => {
      await sessionStore.clear();
    });
    await act(async () => {
      offline = true;
      await sessionStore.save(userB);
    });
    expect(await screen.findByText("Sin conexión")).toBeTruthy();
    expect(screen.queryByText("Viaje de A")).toBeNull();
    expect(client.getQueryData(["viajes"])).toBeUndefined();
  });

  it("forgets the group data (guests' contacts, invitation links) when the account changes", async () => {
    installFakeApi({});
    await sessionStore.clear();
    await sessionStore.save(userA);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["grupo", "trip-1", "viajeros"], { members: [{ contact: "600 000 000" }] });
    client.setQueryData(["grupo", "trip-1", "invitaciones"], { link: { url: "https://x/i/t" } });
    await render(
      <QueryClientProvider client={client}>
        <SessionProvider>
          <TripsCacheReset />
        </SessionProvider>
      </QueryClientProvider>,
    );
    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(["grupo", "trip-1", "viajeros"])).toBeUndefined();
    expect(client.getQueryData(["grupo", "trip-1", "invitaciones"])).toBeUndefined();
  });
});
