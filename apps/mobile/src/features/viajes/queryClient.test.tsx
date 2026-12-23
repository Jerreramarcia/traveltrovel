import { screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { AddPlaceScreen } from "./AddPlaceScreen";
import { createQueryClient, shouldRetry } from "./queryClient";
import { renderApp, TRIP_ID, tripFixture } from "./testing";
import { TripDetailsScreen } from "./TripDetailsScreen";
import { ApiFailure } from "./useTrips";
import { fireEvent } from "@testing-library/react-native";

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

const tripRoute = `GET /v1/viajes/${TRIP_ID}`;

describe("shouldRetry", () => {
  it("retries a network failure at most twice", () => {
    const network = new ApiFailure({ status: 0 });
    expect(shouldRetry(0, network)).toBe(true);
    expect(shouldRetry(1, network)).toBe(true);
    expect(shouldRetry(2, network)).toBe(false);
  });

  it("never retries a response with a status or an unknown error", () => {
    for (const status of [400, 404, 429, 503]) {
      expect(shouldRetry(0, new ApiFailure({ status }))).toBe(false);
    }
    expect(shouldRetry(0, new Error("boom"))).toBe(false);
  });

  it("keeps mutations without retries", () => {
    const options = createQueryClient().getDefaultOptions();
    expect(options.mutations?.retry).toBe(false);
    expect(options.queries?.retry).toBe(shouldRetry);
  });
});

describe("app query client", () => {
  it("shows a 503 search once, after a single request", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, tripFixture()),
      "GET /v1/lugares/buscar": () => reply(503, { error: { code: "PLACES_UNAVAILABLE" } }),
    });
    await renderApp(<AddPlaceScreen tripId={TRIP_ID} day={1} />, createQueryClient());
    await fireEvent.changeText(await screen.findByLabelText("Sitio"), "Fushimi");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/no está disponible ahora/)).toBeTruthy();
    expect(calls.filter((c) => c.key === "GET /v1/lugares/buscar")).toHaveLength(1);
  });

  it("shows a missing trip after a single request", async () => {
    const calls = installFakeApi({});
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />, createQueryClient());
    expect(await screen.findByText("Este viaje no existe")).toBeTruthy();
    expect(calls.filter((c) => c.key === tripRoute)).toHaveLength(1);
  });
});
