import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import { Text } from "react-native";
import { refocus } from "../../lib/focusEffectMock";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { openDirections } from "./openInMaps";
import type { Stop } from "./api";
import {
  dayFromToday,
  pullToRefresh,
  renderApp,
  stopFixture,
  TRIP_ID,
  tripWithStops,
} from "./testing";
import { TimelineScreen } from "./TimelineScreen";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("./openInMaps", () => ({
  openDirections: jest.fn(() => Promise.resolve()),
  openInMaps: jest.fn(() => Promise.resolve()),
}));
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
  await Storage.clear();
  await setNetwork({ online: true });
});

const A = "0190a000-0000-7000-8000-0000000000a1";
const B = "0190a000-0000-7000-8000-0000000000a2";
const C = "0190a000-0000-7000-8000-0000000000a3";
const D = "0190a000-0000-7000-8000-0000000000a4";
const PLAN = "0190a000-0000-7000-8000-0000000000f1";
const walk = (distanceMeters: number, minutes: number) => ({
  distanceMeters,
  minutes,
  mode: "walk" as const,
  estimator: "straight-line",
});
const fromPlan = (version: number, stopId: string) => ({ planId: PLAN, version, stopId });

const fushimi = stopFixture({
  id: A,
  startTime: "08:30",
  durationMinutes: 120,
  estimatedCost: { amountMinor: 0, currency: "EUR" },
  place: { ...stopFixture().place, name: "Fushimi Inari-taisha", lat: 34.9671, lng: 135.7727 },
  travelNote: "JR Nara desde la estación de Kioto · 150 ¥",
  sourcePlan: fromPlan(2, A),
});
const kinkakuji = stopFixture({
  id: B,
  startTime: "11:00",
  durationMinutes: 60,
  estimatedCost: { amountMinor: 300, currency: "EUR" },
  place: { ...stopFixture().place, name: "Kinkaku-ji", lat: 35.0394, lng: 135.7292 },
  travelFromPrevious: walk(6300, 80),
  travelNote: "Bus 205 hasta Shijo",
  sourcePlan: fromPlan(2, B),
});
const nishiki = stopFixture({
  id: C,
  startTime: "13:00",
  durationMinutes: 90,
  estimatedCost: { amountMinor: 3000, currency: "JPY" },
  place: { ...stopFixture().place, name: "Mercado Nishiki", lat: 35.005, lng: 135.7649 },
  travelFromPrevious: walk(2700, 34),
  // Copiada de otra versión del plan: la nota de Kinkaku-ji ya no vale para este tramo.
  sourcePlan: fromPlan(3, C),
});
const gion = stopFixture({
  id: D,
  dayNumber: 2,
  place: { ...stopFixture().place, name: "Gion" },
});
const route = `GET /v1/viajes/${TRIP_ID}`;
// Próximo: el plan abre en el día 1 (en curso abriría en el día de hoy).
const trip = (stops: Stop[] = [fushimi, kinkakuji, nishiki, gion], over = {}) =>
  tripWithStops(stops, {
    dayCount: 3,
    startDate: dayFromToday(5),
    endDate: dayFromToday(7),
    status: "upcoming",
    ...over,
  });
const serve = (body = trip()) => installFakeApi({ [route]: () => reply(200, body) });

const slot = (photos: number, name: string, tip: string | null = null) => ({
  photos,
  videos: 0,
  tip,
  render: (badge: React.ReactNode) => (
    <>
      {badge}
      <Text>{name}</Text>
    </>
  ),
});

describe("TimelineScreen · cabecera de foto", () => {
  it("has exactly one header: the trip name, which opens the ficha", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("header", { name: "Kioto" })).toBeTruthy();
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("link", { name: "Kioto" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/ficha`);
  });

  it("says the dates and how many travel, and links the photos and the diary", async () => {
    serve();
    await renderApp(
      <TimelineScreen tripId={TRIP_ID} mediaCount={{ photos: 34, videos: 0 }} travelerCount={4} />,
    );
    expect(await screen.findByText(/ · 4 viajeros$/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "34 fotos" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos`);
    await fireEvent.press(screen.getByRole("link", { name: "Diario" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/diario`);
  });

  it("offers «Añadir» only when the route gives it", async () => {
    serve();
    const onAdd = jest.fn();
    const view = await renderApp(<TimelineScreen tripId={TRIP_ID} onAdd={onAdd} />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Añadir fotos o un recuerdo" }),
    );
    expect(onAdd).toHaveBeenCalled();
    await view.unmount();
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await screen.findByRole("header");
    expect(screen.queryByRole("button", { name: "Añadir fotos o un recuerdo" })).toBeNull();
  });

  it("the cover is the first photo of the first stop of the day that has photos", async () => {
    serve();
    const cover = { uri: "https://api/fotos/1/imagen", headers: { Authorization: "Bearer x" } };
    await renderApp(
      <TimelineScreen tripId={TRIP_ID} covers={{ [B]: cover, [C]: { uri: "otra" } }} />,
    );
    const image = await screen.findByTestId("timeline-cover");
    expect(image.props.source).toMatchObject(cover);
    expect(screen.queryByTestId("timeline-cover-gradient")).toBeNull();
  });

  it("without photos on the day, the cover is the gradient", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} covers={{ [D]: { uri: "dia-2" } }} />);
    expect(await screen.findByTestId("timeline-cover-gradient")).toBeTruthy();
    expect(screen.queryByTestId("timeline-cover")).toBeNull();
  });

  it("the days ride on a card with name and date, and switching day switches the stops", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    const tabs = await screen.findAllByRole("tab");
    expect(tabs).toHaveLength(3);
    const day2 = screen.getByRole("tab", { name: /^Día 2, / });
    expect(within(day2).getByText("Día 2")).toBeTruthy();
    await fireEvent.press(day2);
    expect(screen.queryByText("Fushimi Inari-taisha")).toBeNull();
    expect(screen.getByText("Gion")).toBeTruthy();
  });
});

describe("TimelineScreen · paradas y tramos", () => {
  it("says how many stops and what the day costs", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("3 paradas · ≈ 3,00 € + ≈ 3.000 ¥")).toBeTruthy();
  });

  it("lists the stops with time, name and duration and cost, and opens one", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    const stops = await screen.findAllByRole("button", { name: /^\d\d:\d\d, / });
    expect(stops.map((s) => s.props.accessibilityLabel as string)).toEqual([
      "08:30, Fushimi Inari-taisha, 2 h · gratis",
      "11:00, Kinkaku-ji, 1 h · ≈ 3,00 €",
      "13:00, Mercado Nishiki, 1 h 30 · ≈ 3.000 ¥",
    ]);
    await fireEvent.press(stops[1] as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/parada/${B}`);
  });

  it("a leg says what the app computes, and the last stop of the day has no leg", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("≈ 6,3 km")).toBeTruthy();
    expect(screen.getByText("≈ 2,7 km · 34 min a pie")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Cómo ir/ })).toHaveLength(2);
  });

  it("shows the author's note when both stops come from the same plan and version", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("JR Nara desde la estación de Kioto · 150 ¥")).toBeTruthy();
    // Kinkaku-ji (versión 2) → Nishiki (versión 3): la nota puede haber caducado.
    expect(screen.queryByText("Bus 205 hasta Shijo")).toBeNull();
  });

  it("hides the note when the next stop does not come from a plan", async () => {
    serve(trip([fushimi, { ...kinkakuji, sourcePlan: null }]));
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("≈ 6,3 km")).toBeTruthy();
    expect(screen.queryByText("JR Nara desde la estación de Kioto · 150 ¥")).toBeNull();
  });

  it("a stop saved on the phone before 6c (plan but no travelNote) shows no note", async () => {
    const legacy: Partial<Stop> = { ...fushimi };
    delete legacy.travelNote;
    serve(trip([legacy as Stop, kinkakuji]));
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("≈ 6,3 km")).toBeTruthy();
    expect(screen.queryByText("JR Nara desde la estación de Kioto · 150 ¥")).toBeNull();
  });

  it("the rows use each stop's thumbnail and the header its full photo", async () => {
    serve();
    await renderApp(
      <TimelineScreen
        tripId={TRIP_ID}
        covers={{ [A]: { uri: "foto-a/imagen" } }}
        thumbs={{ [A]: { uri: "foto-a/miniatura" } }}
      />,
    );
    expect((await screen.findByTestId("timeline-cover")).props.source).toMatchObject({
      uri: "foto-a/imagen",
    });
    expect(screen.getByTestId(`timeline-thumb-${A}`).props.source).toMatchObject({
      uri: "foto-a/miniatura",
    });
  });

  it("«Cómo ir» opens the transit route between the two stops", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cómo ir a Kinkaku-ji" }));
    expect(openDirections).toHaveBeenCalledWith(
      { lat: 34.9671, lng: 135.7727 },
      { lat: 35.0394, lng: 135.7292 },
      "transit",
    );
  });

  it("says an empty day has no stops", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: /^Día 3, / }));
    expect(screen.getByText("Este día aún no tiene paradas.")).toBeTruthy();
  });

  it("opens on the day the route asks for", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} initialDay={2} />);
    expect(await screen.findByText("Gion")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Día 2, / }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });
});

describe("TimelineScreen · Plan sin fichas «Plan / Hoy»", () => {
  it("an ongoing trip has no «Plan» or «Hoy» chips: the trip tabs do that", async () => {
    serve(
      trip(undefined, { startDate: dayFromToday(-1), endDate: dayFromToday(1), status: "ongoing" }),
    );
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await screen.findByRole("header");
    expect(screen.queryByRole("button", { name: "Hoy" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Plan" })).toBeNull();
  });
});

describe("TimelineScreen · Editar itinerario", () => {
  it("the link at the end of the list goes to the editor", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Editar itinerario" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/itinerario`);
  });

  it("offline, «Editar itinerario» is disabled with its reason", async () => {
    serve();
    await setNetwork({ online: false });
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    const edit = await screen.findByRole("button", { name: "Editar itinerario" });
    expect(edit.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
    await fireEvent.press(edit);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("a viewer sees the plan but not «Editar itinerario» nor «Añadir»", async () => {
    serve({ ...trip(), myRole: "viewer" });
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Fushimi Inari-taisha")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Editar|Añadir|Mover|Eliminar/ })).toBeNull();
  });
});

describe("TimelineScreen · Compacto / Con fotos", () => {
  const media = { [A]: slot(2, "carrusel Fushimi"), [B]: slot(3, "carrusel Kinkaku-ji") };

  it("switches with the two icons and paints each stop with its carousel", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} mediaByStop={media} />);
    const compact = await screen.findByRole("button", { name: "Vista compacta" });
    expect(compact.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("button", { name: "Vista con fotos" }));
    expect(screen.getByText("carrusel Fushimi")).toBeTruthy();
    expect(screen.getByText("carrusel Kinkaku-ji")).toBeTruthy();
    expect(screen.getByText("≈ 6,3 km")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Vista compacta" }));
    expect(screen.queryByText("carrusel Fushimi")).toBeNull();
  });

  it("remembers «Con fotos» when the screen opens again", async () => {
    serve();
    const first = await renderApp(<TimelineScreen tripId={TRIP_ID} mediaByStop={media} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Vista con fotos" }));
    await waitFor(async () => {
      expect(await Storage.getItem(`timelineView.${TRIP_ID}`)).toBe("photos");
    });
    await first.unmount();
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} mediaByStop={media} />);
    expect(await screen.findByText("carrusel Fushimi")).toBeTruthy();
  });

  it("puts the day's photos without a stop at the end, in «Más fotos de este día»", async () => {
    serve();
    await renderApp(
      <TimelineScreen
        tripId={TRIP_ID}
        mediaByStop={media}
        initialView="photos"
        moreForDay={(day) => (day === 1 ? <Text>sueltas del día 1</Text> : null)}
      />,
    );
    expect(await screen.findByText("Más fotos de este día")).toBeTruthy();
    expect(screen.getByText("sueltas del día 1")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: /^Día 2, / }));
    expect(screen.queryByText("Más fotos de este día")).toBeNull();
  });

  it("prefers the tip of the plan the stop was copied from over the notes", async () => {
    serve(trip([{ ...fushimi, notes: "Llega antes de las 9." }]));
    await renderApp(
      <TimelineScreen
        tripId={TRIP_ID}
        initialView="photos"
        mediaByStop={{ [A]: slot(0, "nada", "Ve temprano.") }}
      />,
    );
    expect(await screen.findByText("Ve temprano.")).toBeTruthy();
    expect(screen.queryByText("Llega antes de las 9.")).toBeNull();
  });

  it("has no switch without photos to show", async () => {
    serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Fushimi Inari-taisha")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Vista con fotos" })).toBeNull();
  });
});

describe("TimelineScreen · recargar", () => {
  it("pulling down requests the trip again", async () => {
    const calls = serve();
    await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await screen.findByRole("header");
    const before = calls.filter((c) => c.key === route).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === route)).toHaveLength(before + 1);
    });
  });

  it("after a child screen invalidated the trip, refocusing adds no second request", async () => {
    let release: () => void = () => undefined;
    let hold = false;
    const calls = installFakeApi({
      [route]: async () => {
        if (hold) await new Promise<void>((resolve) => (release = resolve));
        return reply(200, trip());
      },
    });
    const { client } = await renderApp(<TimelineScreen tripId={TRIP_ID} />);
    await screen.findByRole("header");
    const count = () => calls.filter((c) => c.key === route).length;
    const before = count();
    hold = true;
    await act(async () => {
      void client.invalidateQueries({ queryKey: ["viajes", TRIP_ID] });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(count()).toBe(before + 1);
    });
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    release();
    await waitFor(() => {
      expect(count()).toBe(before + 1);
    });
  });
});

describe("invitación a publicar el viaje", () => {
  const show = async (overrides: Parameters<typeof tripWithStops>[1], onPublish = jest.fn()) => {
    installFakeApi({
      [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripWithStops([stopFixture()], overrides)),
    });
    await renderApp(<TimelineScreen tripId={TRIP_ID} onPublish={onPublish} />);
    await screen.findByRole("button", { name: /Editar itinerario/ });
    return onPublish;
  };
  const past = { startDate: dayFromToday(-6), endDate: dayFromToday(-3) };

  it("sin red, la invitación dice por qué está apagada", async () => {
    await show(past);
    await setNetwork({ online: false });
    const button = screen.getByRole("button", { name: "Publicar como plan" });
    expect(button).toBeDisabled();
    expect(button.props["accessibilityHint"]).toBe("Necesita conexión");
  });

  it("con el viaje terminado invita a quien organiza", async () => {
    const onPublish = await show(past);
    expect(screen.getByText("¿Lo compartes como plan?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Publicar como plan" }));
    expect(onPublish).toHaveBeenCalled();
  });

  it("no con el viaje en curso", async () => {
    await show({});
    expect(screen.queryByText("¿Lo compartes como plan?")).toBeNull();
  });

  it("ni a un viajero", async () => {
    await show({ ...past, myRole: "traveler" });
    expect(screen.queryByText("¿Lo compartes como plan?")).toBeNull();
  });
});
