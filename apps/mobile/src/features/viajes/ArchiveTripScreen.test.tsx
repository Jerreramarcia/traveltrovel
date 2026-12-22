import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { ArchiveTripScreen } from "./ArchiveTripScreen";
import { renderApp, TRIP_ID, tripFixture } from "./testing";
import { TripArchivedScreen } from "./TripArchivedScreen";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  dismissTo: jest.fn(),
};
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

describe("ArchiveTripScreen", () => {
  it("asks first and archives on confirm", async () => {
    const calls = installFakeApi({
      [trip]: () => reply(200, tripFixture()),
      [`POST /v1/viajes/${TRIP_ID}/archivar`]: () => reply(200, tripFixture({ archived: true })),
    });
    await renderApp(<ArchiveTripScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("¿Archivar «Kioto»?")).toBeTruthy();
    expect(calls.some((c) => c.key.includes("archivar"))).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Archivar viaje" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/archivado`);
    });
  });

  it("«Cancelar» goes back without calling the API", async () => {
    const calls = installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<ArchiveTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cancelar" }));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(calls.some((c) => c.key.startsWith("POST"))).toBe(false);
  });

  it("shows an error and stays when archiving fails", async () => {
    installFakeApi({
      [trip]: () => reply(200, tripFixture()),
      [`POST /v1/viajes/${TRIP_ID}/archivar`]: () =>
        reply(503, { error: { code: "X", message: "" } }),
    });
    await renderApp(<ArchiveTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Archivar viaje" }));
    expect(await screen.findByText(/No hemos podido archivar el viaje/)).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

describe("TripArchivedScreen", () => {
  it("«Deshacer» reopens the trip and returns to its ficha", async () => {
    const calls = installFakeApi({
      [trip]: () => reply(200, tripFixture({ archived: true })),
      [`POST /v1/viajes/${TRIP_ID}/reabrir`]: () => reply(200, tripFixture()),
    });
    await renderApp(<TripArchivedScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Viaje archivado")).toBeTruthy();
    expect(screen.getByText(/Kioto está en «Archivados»/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/ficha`);
    });
    expect(calls.some((c) => c.key === `POST /v1/viajes/${TRIP_ID}/reabrir`)).toBe(true);
  });

  it("«Ir a Mis viajes» leaves the flow", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture({ archived: true })) });
    await renderApp(<TripArchivedScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ir a Mis viajes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-viajes");
  });
});
