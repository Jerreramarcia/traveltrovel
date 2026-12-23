import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Text } from "react-native";
import { refocus } from "../../lib/focusEffectMock";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { ItineraryEditScreen } from "./ItineraryEditScreen";
import { ItineraryScreen } from "./ItineraryScreen";
import {
  dayFromToday,
  pullToRefresh,
  renderApp,
  stopFixture,
  TRIP_ID,
  tripWithStops,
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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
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
      "09:00, Café en la Baixa, 1 h · ≈ 6,00 €",
      "11:00, Paseo por Alfama, 2 h · gratis",
      "Museo del Azulejo",
    ]);
    expect(screen.getByText("≈ 1,2 km · 15 min a pie")).toBeTruthy();
  });

  it("has exactly one header, in the reader and in the editor", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    const reader = await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await screen.findAllByRole("tab");
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await reader.unmount();
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    await screen.findAllByRole("tab");
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });

  it("switches day and opens the stop card", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    expect(screen.queryByText("Café en la Baixa")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /Torre de Belém/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/parada/${D}`);
  });

  it("offline, «Editar itinerario» is disabled with its reason", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await setNetwork({ online: false });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    const edit = await screen.findByRole("button", { name: "Editar itinerario" });
    expect(edit.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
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

  it("paints the photos entry the route gives it", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(
      <ItineraryScreen tripId={TRIP_ID} photosEntry={<Text>Entrada a Fotos</Text>} />,
    );
    expect(await screen.findByText("Entrada a Fotos")).toBeTruthy();
  });
});

describe("ItineraryScreen · Plan y Hoy", () => {
  it("offers «Hoy» only while the trip is ongoing and opens it", async () => {
    installFakeApi({
      [route]: () => reply(200, tripWithStops([cafe], { dayCount: 3, status: "ongoing" })),
    });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Hoy" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/hoy`);
  });

  it("does not offer «Hoy» before the trip starts", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await screen.findAllByRole("tab");
    expect(screen.queryByRole("button", { name: "Hoy" })).toBeNull();
  });

  it("opens the timeline of the selected day", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    await fireEvent.press(screen.getByRole("button", { name: "Ver el timeline del día" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/dia/2`);
  });
});

describe("ItineraryEditScreen", () => {
  const moveRoute = `POST /v1/viajes/${TRIP_ID}/paradas/${A}/mover`;
  const find = (calls: RecordedCall[], key: string) => calls.find((c) => c.key === key);

  it("offline, «Añadir parada» is disabled with its reason", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await setNetwork({ online: false });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    const add = await screen.findByRole("button", { name: "Añadir parada" });
    expect(add.props.accessibilityState).toMatchObject({ disabled: true });
    expect(add.props.accessibilityHint).toBe("Necesita conexión");
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
    await fireEvent.press(add);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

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
      expect(rows[2]?.props.accessibilityLabel).toBe("Café en la Baixa, 1 h · ≈ 6,00 €");
      return rows.map((r) => r.props.accessibilityLabel as string);
    });
    expect(labels[0]).toMatch(/^11:00, Paseo/);
  });

  it("applies a second drop to the order the person sees while the first move is pending", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const final = tripWithStops([paseo, museo, cafe, dayTwo], {
      dayCount: 3,
      startDate: dayFromToday(5),
      endDate: dayFromToday(7),
      status: "upcoming",
    });
    const moves = installFakeApi({
      [route]: () => reply(200, trip()),
      // La primera respuesta no llega hasta `release`: la segunda suelta ocurre con ella en vuelo.
      [`POST /v1/viajes/${TRIP_ID}/paradas/${A}/mover`]: async () => {
        await gate;
        return reply(200, final);
      },
      [`POST /v1/viajes/${TRIP_ID}/paradas/${B}/mover`]: () => reply(200, final),
    });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    const list = await screen.findByTestId("draggable-list");
    // Café (0) -> final; luego, en el orden provisional [Paseo, Museo, Café], Paseo (0) -> 1.
    await fireEvent(list, "dragEnd", { from: 0, to: 2, data: [] });
    await fireEvent(list, "dragEnd", { from: 0, to: 1, data: [] });
    await waitFor(() => {
      expect(moves.filter((c) => c.key.endsWith("/mover"))).toHaveLength(2);
    });
    release();
    const [first, second] = moves.filter((c) => c.key.endsWith("/mover"));
    expect(first).toMatchObject({
      key: `POST /v1/viajes/${TRIP_ID}/paradas/${A}/mover`,
      body: { dayNumber: 1, index: 2 },
    });
    // El segundo toma la parada del orden mostrado (Paseo), no la de la posición 0 del servidor (Café).
    expect(second).toMatchObject({
      key: `POST /v1/viajes/${TRIP_ID}/paradas/${B}/mover`,
      body: { dayNumber: 1, index: 1 },
    });
  });

  it("moves a stop with the «Subir» and «Bajar» accessibility actions and ignores the edges", async () => {
    const calls = installFakeApi({
      [route]: () => reply(200, trip()),
      [`POST /v1/viajes/${TRIP_ID}/paradas/${B}/mover`]: () => reply(200, trip()),
    });
    await renderApp(<ItineraryEditScreen tripId={TRIP_ID} />);
    const handles = await screen.findAllByRole("button", { name: "Reordenar" });
    expect(handles[1]?.props.accessibilityActions).toEqual([
      { name: "moveUp", label: "Subir" },
      { name: "moveDown", label: "Bajar" },
    ]);
    await fireEvent(handles[0] as never, "accessibilityAction", {
      nativeEvent: { actionName: "moveUp" },
    });
    await fireEvent(handles[2] as never, "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    expect(calls.filter((c) => c.key.endsWith("/mover"))).toHaveLength(0);
    await fireEvent(handles[1] as never, "accessibilityAction", {
      nativeEvent: { actionName: "moveUp" },
    });
    await waitFor(() => {
      expect(calls.find((c) => c.key.endsWith(`/${B}/mover`))?.body).toEqual({
        dayNumber: 1,
        index: 0,
      });
    });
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

describe("ItineraryScreen · deslizar para recargar", () => {
  it("pulling down requests the trip again", async () => {
    const calls = installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await screen.findByText("Kioto");
    const before = calls.filter((c) => c.key === route).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === route)).toHaveLength(before + 1);
    });
  });
});

describe("ItineraryScreen · recargar al volver", () => {
  it("after a child screen invalidated the trip, refocusing adds no second request", async () => {
    let release: () => void = () => undefined;
    let hold = false;
    const calls = installFakeApi({
      [route]: async () => {
        if (hold) await new Promise<void>((resolve) => (release = resolve));
        return reply(200, trip());
      },
    });
    const { client } = await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await screen.findByText("Kioto");
    const count = () => calls.filter((c) => c.key === route).length;
    const before = count();

    // El hijo edita: invalida y la consulta activa se pide al momento.
    hold = true;
    await act(async () => {
      void client.invalidateQueries({ queryKey: ["viajes", TRIP_ID] });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(count()).toBe(before + 1);
    });
    // Al volver la pantalla recupera el foco: no repite la petición en curso.
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    release();
    await waitFor(() => {
      expect(count()).toBe(before + 1);
    });

    // Un foco sin nada en curso sí pide.
    hold = false;
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(count()).toBe(before + 2);
    });
  });
});

describe("ItineraryScreen · rol «Solo ver»", () => {
  it("a viewer sees the plan but not «Editar itinerario»", async () => {
    installFakeApi({
      [route]: () => reply(200, { ...trip(), myRole: "viewer" }),
    });
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Café/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Editar|Añadir|Mover|Eliminar/ })).toBeNull();
  });
});
