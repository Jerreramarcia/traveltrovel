import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { LeaveTripScreen } from "./LeaveTripScreen";
import { LeftTripScreen } from "./LeftTripScreen";
import {
  ANA_ID,
  ana,
  luis,
  me,
  renderApp,
  travelersFixture,
  TRIP_ID,
  tripFixture,
} from "./testing";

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
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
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

const base = `/v1/viajes/${TRIP_ID}`;
const tripRoute = `GET ${base}`;
const travelersRoute = `GET ${base}/viajeros`;
const leaveRoute = `POST ${base}/salir`;
const leaveCalls = (calls: RecordedCall[]) => calls.filter((c) => c.key === leaveRoute);
const leaveButton = () => screen.getByRole("button", { name: "Salir del viaje" });
const isDisabled = (el: unknown) =>
  (el as { props: { accessibilityState: { disabled: boolean } } }).props.accessibilityState
    .disabled;

const traveler = { ...me, role: "traveler" as const };
const organizerWithAna = travelersFixture({ members: [me, ana, luis], pending: [] });

describe("LeaveTripScreen", () => {
  it("a traveler confirms: «salir» goes without a successor and lands on «salido»", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "traveler" })),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [ana, traveler] })),
      [leaveRoute]: () => reply(204),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("¿Salir de «Kioto»?")).toBeTruthy();
    expect(screen.getByText("Dejas de ver el plan del viaje.")).toBeTruthy();
    // Los gastos del boceto son de otra fase.
    expect(screen.queryByText(/gasto|pagado|dinero/)).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();

    await fireEvent.press(leaveButton());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: "/viajes/salido",
        params: { trip: "Kioto", organizer: "" },
      });
    });
    expect(leaveCalls(calls)).toHaveLength(1);
    expect(leaveCalls(calls)[0]?.body).toEqual({});
    // Ninguna pantalla del viaje queda debajo de la despedida.
    expect(mockRouter.dismissAll).toHaveBeenCalled();
  });

  it("removes the trip from the cached lists and reloads Mis viajes", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "viewer" })),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [ana, traveler] })),
      [leaveRoute]: () => reply(204),
    });
    const { client } = await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    client.setQueryData(["viajes"], [{ id: TRIP_ID, name: "Kioto" }]);
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await fireEvent.press(await screen.findByRole("button", { name: "Salir del viaje" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    expect(client.getQueryData(["viajes"])).toEqual([]);
    expect(client.getQueryState(["viajes", TRIP_ID])).toBeUndefined();
    expect(client.getQueryState(["grupo", TRIP_ID, "viajeros"])).toBeUndefined();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["viajes"], exact: true });
  });

  it("an organizer picks the new organizer among members with an account", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, tripFixture()),
      [travelersRoute]: () => reply(200, organizerWithAna),
      [leaveRoute]: () => reply(204),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    expect(
      await screen.findByText("Eres el organizador. Antes de salir, elige quién lo será ahora."),
    ).toBeTruthy();
    const anaOption = await screen.findByRole("radio", { name: "Ana · Viajero" });
    // Luis no tiene cuenta: no puede organizar.
    expect(screen.queryByRole("radio", { name: /Luis/ })).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(
      screen.getByText("Solo puede serlo alguien con cuenta que ya esté en el viaje."),
    ).toBeTruthy();

    // Sin elegir, no se sale.
    expect(isDisabled(leaveButton())).toBe(true);
    expect(screen.getByText("Elige quién organizará el viaje")).toBeTruthy();
    await fireEvent.press(leaveButton());
    expect(leaveCalls(calls)).toHaveLength(0);

    await fireEvent.press(anaOption);
    expect(isDisabled(leaveButton())).toBe(false);
    await fireEvent.press(leaveButton());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: "/viajes/salido",
        params: { trip: "Kioto", organizer: "Ana" },
      });
    });
    expect(leaveCalls(calls)[0]?.body).toEqual({ newOrganizerParticipantId: ANA_ID });
  });

  it("an organizer who is the only one with an account is told to delete the trip", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, tripFixture()),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [me, luis], pending: [] })),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    expect(
      await screen.findByText(
        "Eres la única persona con cuenta en este viaje. Para dejarlo, elimínalo.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Salir del viaje" })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Eliminar viaje" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/eliminar`);
  });

  it("shows a notice and stays when the API answers ORGANIZER_MUST_TRANSFER", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "traveler" })),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [ana, traveler] })),
      [leaveRoute]: () => reply(409, { error: { code: "ORGANIZER_MUST_TRANSFER", message: "" } }),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Salir del viaje" }));
    expect(
      await screen.findByText("Antes de salir, elige quién organizará el viaje."),
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.dismissAll).not.toHaveBeenCalled();
  });

  it("shows a generic notice and stays when leaving fails", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "traveler" })),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [ana, traveler] })),
      [leaveRoute]: () => reply(503, { error: { code: "X", message: "" } }),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Salir del viaje" }));
    expect(await screen.findByText(/No hemos podido sacarte del viaje/)).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("disables «Salir del viaje» while the request is on its way (double tap)", async () => {
    let release: () => void = () => undefined;
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "traveler" })),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [ana, traveler] })),
      [leaveRoute]: () =>
        new Promise<Response>((resolve) => {
          release = () => {
            resolve(reply(204));
          };
        }),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Salir del viaje" }));
    await waitFor(() => {
      expect(isDisabled(leaveButton())).toBe(true);
    });
    await fireEvent.press(leaveButton());
    release();
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    expect(leaveCalls(calls)).toHaveLength(1);
  });

  it("shows the error card with «Reintentar» when the organizer's travelers fail to load", async () => {
    let fail = true;
    installFakeApi({
      [tripRoute]: () => reply(200, tripFixture()),
      [travelersRoute]: () =>
        fail ? reply(503, { error: { code: "X", message: "" } }) : reply(200, organizerWithAna),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("No hemos podido cargar los viajeros.")).toBeTruthy();
    expect(isDisabled(leaveButton())).toBe(true);
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("radio", { name: "Ana · Viajero" })).toBeTruthy();
  });

  it("«Cancelar» goes back", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "traveler" })),
      [travelersRoute]: () => reply(200, travelersFixture({ members: [ana, traveler] })),
    });
    await renderApp(<LeaveTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cancelar" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe("LeftTripScreen", () => {
  it("says you left and who organizes now, and goes to Mis viajes", async () => {
    await renderApp(<LeftTripScreen trip="Kioto" organizer="Ana" />);
    expect(screen.getByText("Has salido de Kioto")).toBeTruthy();
    expect(screen.getByText(/Ana es ahora quien organiza/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ir a Mis viajes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-viajes");
  });

  it("without a new organizer, only says you left; going back also leads to Mis viajes", async () => {
    await renderApp(<LeftTripScreen trip="Kioto" organizer="" />);
    expect(screen.getByText("Has salido de Kioto")).toBeTruthy();
    expect(screen.queryByText(/quien organiza/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-viajes");
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
