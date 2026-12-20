import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { ItineraryEditScreen } from "./ItineraryEditScreen";
import { ItineraryScreen } from "./ItineraryScreen";
import { dayFromToday, renderApp, stopFixture, TRIP_ID, tripWithStops } from "./testing";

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
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
});

const A = "0190a000-0000-7000-8000-0000000000a1";
const B = "0190a000-0000-7000-8000-0000000000a2";
const C = "0190a000-0000-7000-8000-0000000000a3";
const D = "0190a000-0000-7000-8000-0000000000a4";

const cafe = stopFixture({
  id: A,
  startTime: "09:00",
  durationMinutes: 60,
  estimatedCost: { amountMinor: 600, currency: "EUR" },
  place: { ...stopFixture().place, name: "Café en la Baixa" },
});
const paseo = stopFixture({
  id: B,
  startTime: "11:00",
  durationMinutes: 120,
  estimatedCost: { amountMinor: 0, currency: "EUR" },
  place: { ...stopFixture().place, name: "Paseo por Alfama" },
  travelFromPrevious: {
    distanceMeters: 1200,
    minutes: 15,
    mode: "walk",
    estimator: "straight-line",
  },
});
const museo = stopFixture({
  id: C,
  place: { ...stopFixture().place, name: "Museo del Azulejo" },
});
const dayTwo = stopFixture({
  id: D,
  dayNumber: 2,
  startTime: "10:00",
  place: { ...stopFixture().place, name: "Torre de Belém" },
});
// Próximo: el itinerario abre en el día 1 (en curso abriría en el día de hoy).
const trip = () =>
  tripWithStops([cafe, paseo, museo, dayTwo], {
    dayCount: 3,
    startDate: dayFromToday(5),
    endDate: dayFromToday(7),
    status: "upcoming",
  });
const route = `GET /v1/viajes/${TRIP_ID}`;

describe("ItineraryScreen (lectura)", () => {
  it("shows a tab per day and the stops of the day in order with time, duration and cost", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    expect(await screen.findAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Día 3" })).toBeTruthy();
    const stops = screen.getAllByRole("button", { name: /Café|Paseo|Museo/ });
    expect(stops.map((s) => s.props.accessibilityLabel as string)).toEqual([
      "09:00, Café en la Baixa, 1 h · ≈ 6 €",
      "11:00, Paseo por Alfama, 2 h · gratis",
      "Museo del Azulejo",
    ]);
    expect(screen.getByText("≈ 1,2 km · 15 min a pie")).toBeTruthy();
  });

  it("switches day and opens the stop card", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    expect(screen.queryByText("Café en la Baixa")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /Torre de Belém/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/parada/${D}`);
  });

  it("says an empty day has no stops", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 3" }));
    expect(screen.getByText("Este día aún no tiene paradas.")).toBeTruthy();
  });

  it("goes to the editor and to the ficha", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Editar itinerario" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/itinerario`);
    await fireEvent.press(screen.getByRole("button", { name: "Ficha del viaje" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/ficha`);
  });
});

describe("ItineraryEditScreen", () => {
  const moveRoute = `POST /v1/viajes/${TRIP_ID}/paradas/${A}/mover`;
  const find = (calls: RecordedCall[], key: string) => calls.find((c) => c.key === key);

  it("drops a dragged stop by calling `mover` and paints the returned trip (the API cleared its time)", async () => {
    const moved = tripWithStops([paseo, museo, { ...cafe, startTime: null }, dayTwo], {
      dayCount: 3,
    });
    const calls = installFakeApi({
      [route]: () => reply(200, trip()),
      [moveRoute]: () => reply(200, moved),
    });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    const list = await screen.findByTestId("draggable-list");
    expect(screen.getByRole("button", { name: /^09:00, Café/ })).toBeTruthy();

    await fireEvent(list, "dragEnd", { from: 0, to: 2, data: [] });

    await waitFor(() => {
      expect(find(calls, moveRoute)?.body).toEqual({ dayNumber: 1, index: 2 });
    });
    const labels = await waitFor(() => {
      const rows = screen.getAllByRole("button", { name: /Café|Paseo|Museo/ });
      expect(rows[2]?.props.accessibilityLabel).toBe("Café en la Baixa, 1 h · ≈ 6 €");
      return rows.map((r) => r.props.accessibilityLabel as string);
    });
    expect(labels[0]).toMatch(/^11:00, Paseo/);
  });

  it("does not call the API when a stop is dropped where it was", async () => {
    const calls = installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    await fireEvent(await screen.findByTestId("draggable-list"), "dragEnd", {
      from: 1,
      to: 1,
      data: [],
    });
    expect(calls.filter((c) => c.key.includes("mover"))).toHaveLength(0);
  });

  it("shows an error and restores the order when the move fails", async () => {
    installFakeApi({
      [route]: () => reply(200, trip()),
      [moveRoute]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    await fireEvent(await screen.findByTestId("draggable-list"), "dragEnd", {
      from: 0,
      to: 2,
      data: [],
    });
    expect(
      await screen.findByText("No hemos podido mover la parada. Inténtalo de nuevo."),
    ).toBeTruthy();
    const rows = screen.getAllByRole("button", { name: /Café|Paseo|Museo/ });
    expect(rows[0]?.props.accessibilityLabel).toMatch(/^09:00, Café/);
  });

  it("adds a stop to the day being edited and finishes with «Listo»", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    const list = screen.getByTestId("draggable-list");
    expect(within(list).getByText("Torre de Belém")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/sitio?dia=2`);
    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
