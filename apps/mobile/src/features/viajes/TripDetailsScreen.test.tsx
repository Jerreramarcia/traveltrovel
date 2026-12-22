import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { pullToRefresh, renderApp, TRIP_ID, tripFixture } from "./testing";
import { TripDetailsScreen } from "./TripDetailsScreen";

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

beforeEach(() => {
  jest.clearAllMocks();
});

const trip = `GET /v1/viajes/${TRIP_ID}`;

describe("TripDetailsScreen", () => {
  it("shows Editar, Archivar and Eliminar and nothing about travellers", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    expect(screen.getByText("En curso · día 2 de 4")).toBeTruthy();
    expect(screen.queryByText(/Viajeros/i)).toBeNull();
    expect(screen.queryByText(/Salir del viaje/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/editar`);
    await fireEvent.press(screen.getByRole("button", { name: /Archivar viaje/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/archivar`);
    await fireEvent.press(screen.getByRole("button", { name: /Eliminar viaje/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/eliminar`);
  });

  it("offers «Reabrir viaje» instead of Archivar when it is archived", async () => {
    installFakeApi({
      [trip]: () => reply(200, tripFixture({ archived: true })),
      [`POST /v1/viajes/${TRIP_ID}/reabrir`]: () => reply(200, tripFixture()),
    });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: /Reabrir viaje/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Archivar viaje/ })).toBeNull();
  });

  it("shows an error state with «Reintentar» when the server fails", async () => {
    installFakeApi({ [trip]: () => reply(503, { error: { code: "X", message: "" } }) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("shows «no existe» for a missing or foreign trip", async () => {
    installFakeApi({});
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Este viaje no existe")).toBeTruthy();
  });
});

describe("TripDetailsScreen · deslizar para recargar", () => {
  it("pulling down requests the trip again", async () => {
    const calls = installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    await screen.findByText("Kioto");
    const before = calls.filter((c) => c.key === trip).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === trip)).toHaveLength(before + 1);
    });
  });
});
