import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { TripDetailsScreen } from "../viajes";
import { renderApp, travelersFixture, TRIP_ID, tripFixture } from "./testing";
import { LeaveTripRow } from "./LeaveTripRow";
import { TravelersSection } from "./TravelersSection";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const tripRoute = `GET /v1/viajes/${TRIP_ID}`;
const travelersRoute = `GET /v1/viajes/${TRIP_ID}/viajeros`;

/** La ficha como la monta su ruta: con la sección de viajeros y «Salir del viaje». */
async function renderFicha(role: "organizer" | "traveler" | "viewer" = "organizer") {
  const trip = tripFixture({ myRole: role });
  const calls = installFakeApi({
    [tripRoute]: () => reply(200, trip),
    [travelersRoute]: () => reply(200, travelersFixture()),
  });
  const view = await renderApp(
    <TripDetailsScreen
      tripId={TRIP_ID}
      travelersSection={<TravelersSection trip={trip} />}
      leaveRow={<LeaveTripRow tripId={TRIP_ID} />}
    />,
  );
  return { ...view, calls };
}

describe("TravelersSection", () => {
  it("lists you, the members with their role, people without account and pending invitations", async () => {
    await renderFicha();
    expect(await screen.findByText("Viajeros · 3 + 1 pendiente")).toBeTruthy();
    expect(screen.getByText("Tú")).toBeTruthy();
    expect(screen.getByText("Organizador")).toBeTruthy();
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("Viajero")).toBeTruthy();
    expect(screen.getByText("Luis")).toBeTruthy();
    expect(screen.getByText("Sin cuenta")).toBeTruthy();
    expect(screen.getByText("Carlos")).toBeTruthy();
    expect(screen.getByText("Pendiente")).toBeTruthy();
  });

  it("the organizer opens «Invitar» from the header", async () => {
    await renderFicha();
    await fireEvent.press(await screen.findByRole("button", { name: "Invitar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/viajeros`);
  });

  it("offline, «Invitar» is disabled with its reason", async () => {
    await setNetwork({ online: false });
    await renderFicha();
    const invite = await screen.findByRole("button", { name: "Invitar" });
    expect(invite.props.accessibilityState).toMatchObject({ disabled: true });
    expect(invite.props.accessibilityHint).toBe("Necesita conexión");
    await fireEvent.press(invite);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("a viewer sees neither «Invitar» nor «Editar»", async () => {
    await renderFicha("viewer");
    expect(await screen.findByText("Viajeros · 3 + 1 pendiente")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invitar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("«Salir del viaje» goes to the leave screen, for any role", async () => {
    await renderFicha("traveler");
    await fireEvent.press(await screen.findByRole("button", { name: /Salir del viaje/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/salir`);
  });

  it("without pending invitations the header shows only the members", async () => {
    const trip = tripFixture();
    installFakeApi({
      [tripRoute]: () => reply(200, trip),
      [travelersRoute]: () => reply(200, travelersFixture({ pending: [] })),
    });
    await renderApp(<TravelersSection trip={trip} />);
    expect(await screen.findByText("Viajeros · 3")).toBeTruthy();
  });

  it("asks for the travellers again when the trip is reloaded (pull or focus)", async () => {
    const { calls, client } = await renderFicha();
    await screen.findByText("Viajeros · 3 + 1 pendiente");
    const count = () => calls.filter((c) => c.key === travelersRoute).length;
    // El viaje ya cargó (la ficha lo pinta): recargarlo es lo que dispara los viajeros.
    await waitFor(() => {
      expect(client.getQueryState(["viajes", TRIP_ID])?.status).toBe("success");
    });
    const before = count();
    await act(async () => {
      void client.refetchQueries({ queryKey: ["viajes", TRIP_ID] });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(count()).toBeGreaterThan(before);
    });
  });
});
