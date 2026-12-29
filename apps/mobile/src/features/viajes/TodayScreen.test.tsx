import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Sentry from "@sentry/react-native";
import * as Location from "expo-location";
import { Linking, Text } from "react-native";
import "../../lib/i18n";
import { apiError, installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { setNetwork } from "../../lib/offlineTesting";
import { openInMaps } from "./openInMaps";
import { pullToRefresh, renderApp, stopFixture, TRIP_ID, tripWithStops } from "./testing";
import { TodayScreen } from "./TodayScreen";

jest.mock("../../lib/api");
jest.mock("@sentry/react-native", () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  addBreadcrumb: jest.fn(),
  setContext: jest.fn(),
  setExtra: jest.fn(),
}));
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

const PHONE_ZONE = process.env["TZ"];
const permission = (granted: boolean, canAskAgain: boolean) => ({
  granted,
  canAskAgain,
  status: granted ? "granted" : "denied",
  expires: "never",
});
const mockPermission = (granted: boolean, canAskAgain: boolean) => {
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue(permission(granted, canAskAgain) as never);
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue(permission(granted, canAskAgain) as never);
};

beforeEach(() => {
  jest.clearAllMocks();
  // El teléfono está en Madrid; el viaje, en Tokio.
  process.env["TZ"] = "Europe/Madrid";
  mockPermission(false, true);
  jest
    .mocked(Location.getCurrentPositionAsync)
    .mockResolvedValue({ coords: { latitude: 35.011634, longitude: 135.768099 } } as never);
});

afterEach(() => {
  jest.useRealTimers();
  if (PHONE_ZONE === undefined) delete process.env["TZ"];
  else process.env["TZ"] = PHONE_ZONE;
});

const at = (iso: string) => {
  jest.useFakeTimers({ now: new Date(iso), advanceTimers: true });
};

const id = (n: number) => `0190a000-0000-7000-8000-0000000000c${String(n)}`;
const named = (n: number, name: string, lat: number) => ({
  id: id(n),
  place: { ...stopFixture().place, name, lat, lng: 135.76 },
});
const museo = stopFixture({
  ...named(1, "Santuario Yasaka", 35.0037),
  startTime: "10:30",
  durationMinutes: 120,
});
const hotel = stopFixture({
  ...named(2, "Check-in en el hotel", 35.0116),
  startTime: "13:30",
  durationMinutes: 60,
  travelFromPrevious: {
    distanceMeters: 900,
    minutes: 12,
    mode: "walk",
    estimator: "straight-line",
  },
});
const te = stopFixture({
  ...named(3, "Ceremonia del té", 35.0042),
  startTime: "15:30",
  travelFromPrevious: { distanceMeters: 600, minutes: 8, mode: "walk", estimator: "straight-line" },
});
const dayTwo = stopFixture({ ...named(4, "Fushimi Inari", 34.9671), dayNumber: 2 });

const tokyoTrip = () =>
  tripWithStops([museo, hotel, te, dayTwo], {
    timeZone: "Asia/Tokyo",
    startDate: "2026-10-14",
    endDate: "2026-10-17",
    dayCount: 4,
  });
const route = `GET /v1/viajes/${TRIP_ID}`;
const travelRoute = "POST /v1/lugares/traslado";
const travelCalls = (calls: RecordedCall[]) => calls.filter((c) => c.key === travelRoute);
const walk = (minutes: number) => ({
  distanceMeters: 800,
  minutes,
  mode: "walk",
  estimator: "straight-line",
});

describe("TodayScreen · hora del destino", () => {
  it("uses the trip's clock, not the phone's: 13:22 in Tokyo is 04:22Z with the phone in Madrid", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    expect(await screen.findByText("Ahora · 13:22")).toBeTruthy();
    // La de las 10:30 acabó a las 12:30: nada «Ahora».
    expect(screen.getByText("No hay ninguna parada ahora mismo.")).toBeTruthy();
    expect(screen.getByText("Check-in en el hotel")).toBeTruthy();
    expect(screen.queryByText("Ceremonia del té")).toBeNull();
    expect(screen.queryByText("Santuario Yasaka")).toBeNull();
  });

  it("at 13:45 the 13:30 stop is «Ahora» and the 15:30 one is «Después»", async () => {
    at("2026-10-14T04:45:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    expect(await screen.findByText("Ahora · 13:45")).toBeTruthy();
    expect(screen.getByText("Check-in en el hotel")).toBeTruthy();
    expect(screen.getByText("Ceremonia del té")).toBeTruthy();
    expect(screen.queryByText("No hay ninguna parada ahora mismo.")).toBeNull();
  });

  it("explains that «Hoy» starts with the trip when it is not ongoing", async () => {
    at("2026-10-14T04:22:00Z"); // 14 oct en Tokio; el viaje empieza el 15
    installFakeApi({ [route]: () => reply(200, { ...tokyoTrip(), startDate: "2026-10-15" }) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("«Hoy» empieza con el viaje")).toBeTruthy();
    expect(screen.queryByText(/Ahora ·/)).toBeNull();
  });
});

describe("TodayScreen · sin conexión", () => {
  const offline = {
    savedRow: (stop: { id: string; time: string; name: string }) => (
      <Text key={stop.id}>{`guardada ${stop.time} ${stop.name}`}</Text>
    ),
    onlineOnly: <Text>tarjeta con conexión</Text>,
    onRetry: jest.fn(),
  };

  it("offline, lists the day's stops as saved, the online-only card and «Reintentar»", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await setNetwork({ online: false });
    await renderApp(<TodayScreen tripId={TRIP_ID} offline={offline} />);

    expect(await screen.findByRole("header", { name: /^Hoy · / })).toBeTruthy();
    expect(screen.getByText("guardada 10:30 Santuario Yasaka")).toBeTruthy();
    expect(screen.getByText("guardada 13:30 Check-in en el hotel")).toBeTruthy();
    expect(screen.getByText("guardada 15:30 Ceremonia del té")).toBeTruthy();
    expect(screen.queryByText(/Fushimi Inari/)).toBeNull();
    expect(screen.queryByText(/Ahora ·/)).toBeNull();
    expect(screen.getByText("tarjeta con conexión")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(offline.onRetry).toHaveBeenCalled();
  });

  it("online, the slot changes nothing", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await setNetwork({ online: true });
    await renderApp(<TodayScreen tripId={TRIP_ID} offline={offline} />);
    expect(await screen.findByText("Ahora · 13:22")).toBeTruthy();
    expect(screen.queryByText("tarjeta con conexión")).toBeNull();
  });
});

describe("TodayScreen · traslado y salida", () => {
  it("without location it uses the travel from the previous stop and warns the person is late", async () => {
    at("2026-10-14T04:22:00Z");
    const calls = installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    expect(await screen.findByText("Ya deberías haber salido")).toBeTruthy();
    expect(screen.getByText("≈ 900 m · 12 min a pie")).toBeTruthy();
    expect(travelCalls(calls)).toHaveLength(0);
  });

  it("with permission it asks `traslado` from the phone's rounded position", async () => {
    mockPermission(true, true);
    at("2026-10-14T04:22:00Z");
    const calls = installFakeApi({
      [route]: () => reply(200, tokyoTrip()),
      [travelRoute]: () => reply(200, walk(5)),
    });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    expect(await screen.findByText("Sal en 3 min para llegar a las 13:30")).toBeTruthy();
    const [call] = travelCalls(calls);
    expect(call?.search).toBe("");
    expect(call?.body).toEqual({
      fromLat: 35.012,
      fromLng: 135.768,
      toLat: 35.0116,
      toLng: 135.76,
    });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("asks for the permission only when the person allows it", async () => {
    at("2026-10-14T04:22:00Z");
    const calls = installFakeApi({
      [route]: () => reply(200, tokyoTrip()),
      [travelRoute]: () => reply(200, walk(5)),
    });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    await screen.findByText("Cuánto falta para la siguiente parada");
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(travelCalls(calls)).toHaveLength(0);

    mockPermission(true, true);
    await fireEvent.press(screen.getByRole("button", { name: "Permitir ubicación" }));
    expect(await screen.findByText("Sal en 3 min para llegar a las 13:30")).toBeTruthy();
    expect(screen.queryByText("Cuánto falta para la siguiente parada")).toBeNull();
  });

  it("when denied it keeps the previous-stop travel and shows the card with «Abrir Ajustes»", async () => {
    mockPermission(false, false);
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    at("2026-10-14T04:22:00Z");
    const calls = installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    expect(await screen.findByText("Sin ubicación, sin problema")).toBeTruthy();
    expect(screen.getByText("Ya deberías haber salido")).toBeTruthy();
    expect(travelCalls(calls)).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Abrir Ajustes" }));
    expect(openSettings).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole("button", { name: "Seguir sin ubicación" }));
    expect(screen.queryByText("Sin ubicación, sin problema")).toBeNull();
  });

  it("falls back to the travel from the previous stop when the phone's `traslado` fails", async () => {
    mockPermission(true, true);
    at("2026-10-14T04:45:00Z");
    const calls = installFakeApi({
      [route]: () => reply(200, tokyoTrip()),
      [travelRoute]: () => apiError(503, "PLACES_UNAVAILABLE"),
    });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    // Ceremonia del té (15:30, 8 min desde la anterior): salir a las 15:22, dentro de 97 min.
    expect(await screen.findByText("Sal en 97 min para llegar a las 15:30")).toBeTruthy();
    expect(screen.getByText("≈ 600 m · 8 min a pie")).toBeTruthy();
    expect(screen.getByText("Check-in en el hotel")).toBeTruthy();
    expect(travelCalls(calls)).toHaveLength(1);
  });

  it("shows no travel line when `traslado` fails and the next stop has no travel either", async () => {
    mockPermission(true, true);
    at("2026-10-14T04:45:00Z");
    const bare = tripWithStops([museo, hotel, { ...te, travelFromPrevious: null }, dayTwo], {
      timeZone: "Asia/Tokyo",
      startDate: "2026-10-14",
      endDate: "2026-10-17",
      dayCount: 4,
    });
    installFakeApi({
      [route]: () => reply(200, bare),
      [travelRoute]: () => apiError(503, "PLACES_UNAVAILABLE"),
    });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);

    expect(await screen.findByText("Ceremonia del té")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText(/Sal en|Ya deberías/)).toBeNull();
    });
  });
});

describe("TodayScreen · cabecera", () => {
  it("has a single header with the title and shows the trip and day in the top row", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    await screen.findByText("Ahora · 13:22");
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByRole("header").props.children).toBe("Hoy");
    expect(screen.getByRole("button", { name: "Volver" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("has a single header before the trip starts", async () => {
    at("2026-09-01T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    await screen.findByText("«Hoy» empieza con el viaje");
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });
});

describe("TodayScreen · acciones", () => {
  it("«Saltar» removes the «Ahora» stop only in local state", async () => {
    at("2026-10-14T04:45:00Z");
    const calls = installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Check-in en el hotel")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Saltar" }));

    expect(screen.queryByText("Check-in en el hotel")).toBeNull();
    expect(screen.getByText("No hay ninguna parada ahora mismo.")).toBeTruthy();
    expect(screen.getByText("Ceremonia del té")).toBeTruthy();
    expect(calls.map((c) => c.key)).toEqual([route]);
  });

  it("opens the next stop in Maps", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir en Mapas" }));
    expect(openInMaps).toHaveBeenCalledWith(hotel.place);
  });

  it("offline, «Abrir en Mapas» is disabled with its reason", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await setNetwork({ online: false });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    const open = await screen.findByRole("button", { name: "Abrir en Mapas" });
    expect(open.props.accessibilityState).toMatchObject({ disabled: true });
    expect(open.props.accessibilityHint).toBe("Necesita conexión");
    await fireEvent.press(open);
    expect(openInMaps).not.toHaveBeenCalled();
    await setNetwork({ online: true });
  });

  it("moves on by itself when the clock passes the next stop's time", async () => {
    at("2026-10-14T04:29:00Z"); // 13:29
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ahora · 13:29")).toBeTruthy();
    expect(screen.getByText("No hay ninguna parada ahora mismo.")).toBeTruthy();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(61_000);
    });

    expect(screen.getByText("Ahora · 13:30")).toBeTruthy();
    expect(screen.queryByText("No hay ninguna parada ahora mismo.")).toBeNull();
  });
});

describe("TodayScreen · paradas sin hora", () => {
  it("shows an untimed stop as «Después» without «Sal en»", async () => {
    at("2026-10-14T04:22:00Z");
    const free = stopFixture({ ...named(5, "Paseo libre", 35.01), startTime: null });
    installFakeApi({
      [route]: () =>
        reply(
          200,
          tripWithStops([museo, free, te], {
            timeZone: "Asia/Tokyo",
            startDate: "2026-10-14",
            endDate: "2026-10-17",
            dayCount: 4,
          }),
        ),
    });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Paseo libre")).toBeTruthy();
    expect(screen.queryByText(/Sal en|Ya deberías/)).toBeNull();
  });
});

describe("TodayScreen · privacidad", () => {
  it("never passes the phone's position to the console or to Sentry", async () => {
    mockPermission(true, true);
    at("2026-10-14T04:22:00Z");
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation(() => undefined),
    );
    installFakeApi({
      [route]: () => reply(200, tokyoTrip()),
      [travelRoute]: () => apiError(503, "PLACES_UNAVAILABLE"),
    });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    await screen.findByText("Ahora · 13:22");
    await waitFor(() => {
      expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
    });

    const sentryCalls: unknown[][] = [
      Sentry.captureException,
      Sentry.captureMessage,
      Sentry.addBreadcrumb,
    ].flatMap((fn) => jest.mocked(fn as jest.Mock).mock.calls as unknown[][]);
    const logged = JSON.stringify([...spies.flatMap((spy) => spy.mock.calls), ...sentryCalls]);
    expect(logged).not.toMatch(/35\.01|135\.76/);
    spies.forEach((spy) => {
      spy.mockRestore();
    });
  });
});

describe("TodayScreen · deslizar para recargar", () => {
  it("pulling down requests the trip again", async () => {
    at("2026-10-14T04:22:00Z");
    const calls = installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    await screen.findByText("Ahora · 13:22");
    const before = calls.filter((c) => c.key === route).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === route)).toHaveLength(before + 1);
    });
  });
});

describe("TodayScreen · extra", () => {
  it("muestra `extra` debajo de las paradas", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} extra={<Text>Reservas del día</Text>} />);
    expect(await screen.findByText("Ahora · 13:22")).toBeTruthy();
    expect(screen.getByText("Reservas del día")).toBeTruthy();
  });

  it("sin `extra` se ve como antes", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ahora · 13:22")).toBeTruthy();
    expect(screen.queryByText("Reservas del día")).toBeNull();
  });

  it("fuera del viaje no muestra `extra`", async () => {
    at("2026-09-01T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} extra={<Text>Reservas del día</Text>} />);
    expect(await screen.findByText("«Hoy» empieza con el viaje")).toBeTruthy();
    expect(screen.queryByText("Reservas del día")).toBeNull();
  });
});

describe("TodayScreen · «Añadir»", () => {
  it("shows in its header the button that the route hands in", async () => {
    at("2026-10-14T04:22:00Z");
    installFakeApi({ [route]: () => reply(200, tokyoTrip()) });
    await renderApp(<TodayScreen tripId={TRIP_ID} addButton={<Text>anadir-aqui</Text>} />);
    expect(await screen.findByText("anadir-aqui")).toBeTruthy();
  });
});
