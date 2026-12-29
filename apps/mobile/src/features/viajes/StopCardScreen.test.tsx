import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Text } from "react-native";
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

  it("offline, «Mover a otro día» is disabled and says why", async () => {
    const calls = installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await screen.findByRole("button", { name: /^Mover a otro día/ });
    await setNetwork({ online: false });
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^Mover a otro día/ }).props.accessibilityState,
      ).toMatchObject({ disabled: true });
    });
    const row = screen.getByRole("button", { name: /^Mover a otro día/ });
    expect(row.props.accessibilityHint).toBe("Necesita conexión");
    expect(within(row).getByText("Necesita conexión")).toBeTruthy();
    await fireEvent.press(row);
    expect(screen.queryByRole("tab", { name: "Día 2" })).toBeNull();
    expect(calls.some((call) => call.key.endsWith("/mover"))).toBe(false);
  });

  // La parada es la segunda del día 2 y la única con hora de las dos.
  const before = stopFixture({ id: OTHER, dayNumber: 2, position: 0 });
  const second = { ...stop, dayNumber: 2, position: 1 };
  const moved = { ...second, dayNumber: 3, position: 0 };
  const at = (stops: (typeof stop)[]) => tripWithStops(stops, { dayCount: 3 });

  const moveToDay3 = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^Mover a otro día/ }));
    await fireEvent.press(screen.getByRole("tab", { name: "Día 3" }));
  };
  const moves = (calls: RecordedCall[]) =>
    calls.filter((c) => c.key === `POST /v1/viajes/${stopRoute}/mover`).map((c) => c.body);

  it("moves to the end of another day, and «Deshacer» returns it to its day and position", async () => {
    let call = 0;
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, at([before, second])),
      [`POST /v1/viajes/${stopRoute}/mover`]: () =>
        reply(200, at(call++ === 0 ? [before, moved] : [before, second])),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    expect(await screen.findByText("Ahora en el día 2")).toBeTruthy();
    await moveToDay3();
    expect(await screen.findByText("Parada movida al día 3")).toBeTruthy();
    expect(screen.getByText("Ahora en el día 3")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    expect(await screen.findByText("Día 2 · Parada 2 de 2")).toBeTruthy();
    expect(moves(calls)).toEqual([
      { dayNumber: 3, index: 0 },
      { dayNumber: 2, index: 1 },
    ]);
    expect(calls.some((c) => c.key === `PATCH /v1/viajes/${stopRoute}`)).toBe(false);
  });

  it("«Deshacer» also gives back the time the move took away", async () => {
    let call = 0;
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, at([before, second])),
      [`POST /v1/viajes/${stopRoute}/mover`]: () =>
        reply(
          200,
          at(
            call++ === 0
              ? [before, { ...moved, startTime: null }]
              : [before, { ...second, startTime: null }],
          ),
        ),
      [`PATCH /v1/viajes/${stopRoute}`]: () => reply(200, at([before, second])),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await moveToDay3();
    await fireEvent.press(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => {
      expect(callOf(calls, `PATCH /v1/viajes/${stopRoute}`)?.body).toEqual({ startTime: "15:30" });
    });
  });

  it("says so when it cannot be moved", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, at([before, second])),
      [`POST /v1/viajes/${stopRoute}/mover`]: () => reply(500, {}),
    });
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} />);
    await moveToDay3();
    expect(await screen.findByText(/No hemos podido mover la parada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  });

  it("paints the media section it receives, with the heading and the way back", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    await renderApp(
      <StopCardScreen
        tripId={TRIP_ID}
        stopId={STOP}
        media={({ dayNumber, back, heading }) => (
          <>
            {back}
            <Text>{`fotos del día ${String(dayNumber)}`}</Text>
            {heading}
          </>
        )}
      />,
    );
    expect(await screen.findByText("fotos del día 1")).toBeTruthy();
    expect(screen.getByText("Ceremonia del té en Gion")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Volver" })).toBeTruthy();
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

  it("pulling down also reloads what the route adds", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, trip()) });
    const reload = jest.fn(() => Promise.resolve());
    await renderApp(<StopCardScreen tripId={TRIP_ID} stopId={STOP} alsoRefresh={[reload]} />);
    await screen.findByText("Ceremonia del té en Gion");
    await pullToRefresh();
    expect(reload).toHaveBeenCalledTimes(1);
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
    expect(screen.queryByText(/Ahora en el día/)).toBeNull();
    expect(screen.queryByRole("tab", { name: /Día/ })).toBeNull();
  });
});
