import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { openInMaps } from "./openInMaps";
import { pullToRefresh, renderApp, stopFixture, TRIP_ID, tripWithStops } from "./testing";
import { StopCardScreen } from "./StopCardScreen";

jest.mock("../../lib/api");
jest.mock("./openInMaps", () => ({ openInMaps: jest.fn(() => Promise.resolve()) }));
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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const STOP = "0190a000-0000-7000-8000-0000000000a1";
const OTHER = "0190a000-0000-7000-8000-0000000000a2";
const stop = stopFixture({
  id: STOP,
  startTime: "15:30",
  durationMinutes: 75,
  estimatedCost: { amountMinor: 3500, currency: "EUR" },
  notes: "Reserva con antelación",
  place: { ...stopFixture().place, name: "Ceremonia del té en Gion" },
});
const other = stopFixture({ id: OTHER, startTime: "18:30" });
const trip = () => tripWithStops([stop, other], { dayCount: 3 });
const tripRoute = `GET /v1/viajes/${TRIP_ID}`;
const stopRoute = `${TRIP_ID}/paradas/${STOP}`;
const callOf = (calls: RecordedCall[], key: string) => calls.find((c) => c.key === key);

describe("StopCardScreen", () => {
  it("shows the stop with its day, time range, duration, cost and notes", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    expect(await screen.findByText("Ceremonia del té en Gion")).toBeTruthy();
    expect(screen.getByText("Día 1 · Parada 1 de 2")).toBeTruthy();
    expect(screen.getByText("15:30 – 16:45")).toBeTruthy();
    expect(screen.getByText("1 h 15")).toBeTruthy();
    expect(screen.getByText("≈ 35,00 €")).toBeTruthy();
    expect(screen.getByText("Reserva con antelación")).toBeTruthy();
  });

  it("has exactly one header, also while editing", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await screen.findByText("Ceremonia del té en Gion");
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Editar parada" }));
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });

  it("goes back with the circle over the cover", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("opens the stop in the maps app with its coordinates", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir en Mapas" }));
    expect(openInMaps).toHaveBeenCalledWith({
      name: "Ceremonia del té en Gion",
      lat: 34.9671,
      lng: 135.7727,
    });
  });

  it("offline, Editar parada, Eliminar parada and Abrir en Mapas are disabled with their reason", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await setNetwork({ online: false });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    for (const name of ["Editar parada", "Eliminar parada", "Abrir en Mapas"]) {
      const button = await screen.findByRole("button", { name });
      expect(button.props.accessibilityState).toMatchObject({ disabled: true });
      expect(button.props.accessibilityHint).toBe("Necesita conexión");
      await fireEvent.press(button);
    }
    expect(openInMaps).not.toHaveBeenCalled();
    expect(screen.queryByText("¿Eliminar esta parada?")).toBeNull();
  });

  it("edits only what changed", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, trip()),
      [`PATCH /v1/viajes/${stopRoute}`]: () =>
        reply(200, tripWithStops([{ ...stop, startTime: "11:00" }, other], { dayCount: 3 })),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Editar parada" }));
    await fireEvent.changeText(screen.getByLabelText("Hora"), "11:00");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => {
      expect(callOf(calls, `PATCH /v1/viajes/${stopRoute}`)?.body).toEqual({ startTime: "11:00" });
    });
    expect(await screen.findByText("11:00 – 12:15")).toBeTruthy();
  });

  it("offline it cannot be moved to another day and says why", async () => {
    const calls = installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    const day2 = await screen.findByRole("tab", { name: "Día 2" });
    await setNetwork({ online: false });
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Día 2" }).props.accessibilityState).toMatchObject({
        disabled: true,
      });
    });
    expect(screen.getByRole("tab", { name: "Día 2" }).props.accessibilityHint).toBe(
      "Necesita conexión",
    );
    await fireEvent.press(day2);
    expect(calls.some((call) => call.key.endsWith("/mover"))).toBe(false);
  });

  it("moves the stop to another day, at the end of it", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, trip()),
      [`POST /v1/viajes/${stopRoute}/mover`]: () =>
        reply(200, tripWithStops([{ ...stop, dayNumber: 2 }, other], { dayCount: 3 })),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    await waitFor(() => {
      expect(callOf(calls, `POST /v1/viajes/${stopRoute}/mover`)?.body).toEqual({
        dayNumber: 2,
        index: 0,
      });
    });
    expect(await screen.findByText("Día 2 · Parada 1 de 1")).toBeTruthy();
  });

  it("asks before deleting and goes back after deleting", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, trip()),
      [`DELETE /v1/viajes/${stopRoute}`]: () => reply(200, tripWithStops([other], { dayCount: 3 })),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar parada" }));
    expect(callOf(calls, `DELETE /v1/viajes/${stopRoute}`)).toBeUndefined();
    await fireEvent.press(screen.getByRole("button", { name: "Sí, eliminar" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(callOf(calls, `DELETE /v1/viajes/${stopRoute}`)).toBeDefined();
  });

  it("says the stop does not exist when it is not in the trip", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(
      <StopCardScreen tripId={TRIP_ID} stopId="0190a000-0000-7000-8000-0000000000ff" />,
    );
    expect(await screen.findByText("Esta parada no existe")).toBeTruthy();
  });
});

describe("StopCardScreen · deslizar para recargar", () => {
  it("pulling down requests the trip again", async () => {
    const calls = installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await screen.findByText("Ceremonia del té en Gion");
    const before = calls.filter((c) => c.key === tripRoute).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === tripRoute)).toHaveLength(before + 1);
    });
  });
});

describe("StopCardScreen · rol «Solo ver»", () => {
  it("a viewer can open the stop in Maps but not edit, move or delete it", async () => {
    installFakeApi({
      [tripRoute]: () =>
        reply(200, tripWithStops([stop, other], { dayCount: 3, myRole: "viewer" })),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    expect(await screen.findByText("Ceremonia del té en Gion")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Abrir en Mapas" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Editar|Añadir|Eliminar/ })).toBeNull();
    expect(screen.queryByText("Mover a otro día")).toBeNull();
    expect(screen.queryByRole("tab", { name: /Día/ })).toBeNull();
  });
});
