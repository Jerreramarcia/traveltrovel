import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import type { Trip } from "../../viajes";
import { renderApp, stopId } from "../testing";
import type { Draft } from "./api";
import { BlurScreen } from "./BlurScreen";
import { draftFixture, myPlan, PLAN, TRIP_KYOTO } from "./testing";

jest.mock("../../../lib/api");
jest.mock("../../../lib/uploadFile");
// Dónde está el lienzo en la página: en jest no se puede medir.
// Con `hold`, la medida se queda pendiente, como en el móvil, hasta que el test la suelta.
const mockMeasure: { hold: boolean; waiting: (() => void)[] } = { hold: false, waiting: [] };
jest.mock("./measureOrigin", () => ({
  measureOrigin: (_view: unknown, done: (x: number, y: number) => void) => {
    const measured = () => {
      done(20, 120);
    };
    if (mockMeasure.hold) mockMeasure.waiting.push(measured);
    else measured();
  },
}));
// El disco falso no guarda imágenes de verdad: quitar metadatos se prueba en `preparePhoto`.
jest.mock("@app/shared", () => ({
  ...jest.requireActual<typeof import("@app/shared")>("@app/shared"),
  stripJpegMetadata: (bytes: Uint8Array) => bytes,
  inspectJpegMetadata: () => "none",
}));
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
  canDismiss: () => true,
};
// Lo que haría el navegador: con cambios sin guardar, «volver» no sale y avisa a quien lo frena.
const mockPrevent: { leave: ((event: { repeat: () => void }) => void) | null } = { leave: null };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: jest.fn(),
  usePreventRemove: (on: boolean, leave: (event: { repeat: () => void }) => void) => {
    mockPrevent.leave = on ? leave : null;
    return () => {
      mockPrevent.leave = null;
    };
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const ORIGIN = { x: 20, y: 120 };
const STOP = stopId(1);
const TRIP_STOP = "a1000000-0000-4000-8000-000000000001";
const PHOTO = (n: number) => `f3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const VIDEO = "f4000000-0000-4000-8000-000000000001";
const BLURRED = "f5000000-0000-4000-8000-000000000001";
const BLURRED_AGAIN = "f5000000-0000-4000-8000-000000000002";
const COPY = { mediaId: BLURRED, blurredFrom: PHOTO(1) };
const BASE = `/v1/mis-planes/${PLAN}/borrador`;
const BY_STOP = `GET /v1/viajes/${TRIP_KYOTO}/medios-por-parada`;

const photo = (n: number) => ({
  id: PHOTO(n),
  tripId: TRIP_KYOTO,
  dayNumber: 1,
  stopId: TRIP_STOP,
  takenAt: null,
  width: 4032,
  height: 3024,
  uploadedBy: { name: "Ana" },
  mine: false,
  createdAt: "2026-10-14T10:00:00.000Z",
});
const video = {
  ...photo(9),
  id: VIDEO,
  memoryId: null,
  ready: true,
  durationSeconds: 24,
};

type Item = Draft["selection"][number];
/** El viaje de Kioto con la parada de la que sale la primera del borrador. */
const trip = {
  id: TRIP_KYOTO,
  days: [
    {
      dayNumber: 1,
      date: "2026-10-14",
      stops: [{ id: TRIP_STOP, place: { name: "Desayuno en Nishiki", lat: 35, lng: 135.7 } }],
    },
  ],
} as unknown as Trip;

const chosen = (n: number, position: number, people: Item["people"] = "none"): Item => ({
  stopId: STOP,
  source: { kind: "trip", mediaId: PHOTO(n) },
  position,
  people,
});

// Las copias que se suben: el servidor de verdad las da después en el borrador.
let uploadedCopies: NonNullable<Draft["blurredCopies"]> = [];

/** El servidor falso: guarda lo que se le manda, como el de verdad. */
function serve(
  selection: Item[] = [],
  extra: Parameters<typeof installFakeApi>[0] = {},
  blurredCopies: NonNullable<Draft["blurredCopies"]> = [],
  more: Partial<Draft> = {},
) {
  let draft = draftFixture({ step: 3, selection, blurredCopies, ...more });
  uploadedCopies = [];
  const calls = installFakeApi({
    [`GET ${BASE}`]: () => reply(200, draft),
    [`PUT ${BASE}`]: () => {
      draft = { ...draft, ...(calls.at(-1)?.body as Partial<Draft>) };
      draft = { ...draft, blurredCopies: [...blurredCopies, ...uploadedCopies] };
      return reply(200, draft);
    },
    "GET /v1/mis-planes": () => reply(200, { plans: [myPlan()] }),
    [`GET /v1/viajes/${TRIP_KYOTO}`]: () => reply(200, trip),
    [BY_STOP]: () =>
      reply(200, {
        stops: [{ stopId: TRIP_STOP, photos: [photo(1), photo(2), photo(3)], videos: [video] }],
      }),
    ...extra,
  });
  return calls;
}

const saved = (calls: ReturnType<typeof installFakeApi>) =>
  (calls.filter((c) => c.key === `PUT ${BASE}`).at(-1)?.body as { selection: Item[] } | undefined)
    ?.selection;

const { File } = jest.requireMock<{ File: { prototype: { delete: () => void } } }>(
  "expo-file-system",
);
let removed: string[] = [];
beforeEach(() => {
  removed = [];
  jest.spyOn(File.prototype, "delete").mockImplementation(function (this: { uri: string }) {
    removed.push(this.uri);
  });
  jest
    .spyOn(File.prototype as unknown as { exists: boolean }, "exists", "get")
    .mockReturnValue(true);
});
const deleted = () => removed;

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

const show = (ui: React.ReactElement) => renderApp(ui, { signedIn: true });

const skia = jest.requireMock<{ __mock: { addCircle: jest.Mock } }>(
  "@shopify/react-native-skia",
).__mock;

describe("Difuminar de nuevo", () => {
  const copyOf = (mediaId: string): Item => ({
    stopId: STOP,
    source: { kind: "plan", mediaId },
    position: 0,
    people: "blurred",
  });

  it.each([
    ["the original", PHOTO(1)],
    ["the copy", BLURRED],
  ])("blurring again from %s replaces the chosen copy", async (_name, from) => {
    const calls = serve(
      [copyOf(BLURRED), chosen(2, 1)],
      {
        [`POST ${BASE}/fotos`]: () => {
          uploadedCopies.push({ mediaId: BLURRED_AGAIN, blurredFrom: PHOTO(1) });
          return reply(201, { mediaId: BLURRED_AGAIN });
        },
      },
      [COPY],
    );
    await show(<BlurScreen planId={PLAN} stopId={STOP} mediaId={from} />);
    const frame = await screen.findByTestId("blur-frame");
    await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", {
      nativeEvent: { pageX: 120, pageY: 220 },
    });
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([copyOf(BLURRED_AGAIN), chosen(2, 1)]);
    });
    expect(String(calls.find((c) => c.key === `POST ${BASE}/fotos`)?.body)).toContain(PHOTO(1));
  });
});

describe("Difuminar", () => {
  const blur = () => <BlurScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(1)} />;
  const touch = (x: number, y: number) => ({
    nativeEvent: { pageX: ORIGIN.x + x, pageY: ORIGIN.y + y },
  });

  const ready = async () => {
    const frame = await screen.findByTestId("blur-frame");
    await fireEvent(frame, "layout", {
      nativeEvent: { layout: { width: 400, height: 600 } },
    });
    return screen.getByTestId("blur-area");
  };
  const circles = () => screen.queryAllByTestId("blur-outline").length;

  const release = () => fireEvent(screen.getByTestId("blur-area"), "responderRelease");

  it("paints the outline of a stroke only until the finger lifts, undoes it and previews", async () => {
    serve([chosen(1, 0)]);
    await show(blur());
    const area = await ready();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await fireEvent(area, "responderGrant", touch(100, 100));
    expect(circles()).toBe(1);
    await release();
    expect(circles()).toBe(0);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
    await fireEvent(area, "responderGrant", touch(200, 100));
    await fireEvent(area, "responderMove", touch(228, 100));
    expect(circles()).toBeGreaterThan(1);
    await press("Vista previa");
    expect(circles()).toBe(0);
    await press("Seguir difuminando");
    await release();
    await press("Deshacer");
    await press("Deshacer");
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeDisabled();
  });

  it("«Ampliar» enlarges the photo, keeps the brush size on screen and paints on the right spot", async () => {
    skia.addCircle.mockClear();
    serve([chosen(1, 0)], { [`POST ${BASE}/fotos`]: () => reply(201, { mediaId: BLURRED }) });
    await show(blur());
    const area = await ready();
    expect(area).toHaveStyle({ width: 400, height: 300 });
    await press("Ampliar");
    expect(screen.getByTestId("blur-area")).toHaveStyle({ width: 800, height: 600 });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", touch(200, 200));
    expect(screen.getByTestId("blur-outline")).toHaveStyle({ width: 56, height: 56 });
    await release();
    await press("Guardar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    const painted = (skia.addCircle.mock.calls as number[][]).filter(
      (c) => Math.abs((c[2] ?? 0) - 71.68) < 0.01,
    );
    expect(painted[0]?.map((v) => Math.round(v * 100) / 100)).toEqual([512, 512, 71.68]);
  });

  it("zooms with a pinch, and «Reducir» goes back", async () => {
    serve([chosen(1, 0)]);
    await show(blur());
    await ready();
    await act(() => {
      fireGestureHandler(getByGestureTestId("blur-pinch"), [
        { state: State.BEGAN, scale: 1 },
        { state: State.ACTIVE, scale: 1 },
        { scale: 3 },
        { state: State.END },
      ]);
    });
    expect(screen.getByTestId("blur-area")).toHaveStyle({ width: 1200, height: 900 });
    await press("Reducir");
    expect(screen.getByTestId("blur-area")).toHaveStyle({ width: 400, height: 300 });
  });

  it("«Guardar» shows that it is loading", async () => {
    serve([chosen(1, 0)], { [`POST ${BASE}/fotos`]: () => new Promise<Response>(() => {}) });
    await show(blur());
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await press("Guardar");
    expect(await screen.findByTestId("button-loading")).toBeOnTheScreen();
  });

  it("going back with strokes asks before discarding them", async () => {
    serve([chosen(1, 0)]);
    mockRouter.back.mockImplementation(() => {
      mockPrevent.leave?.({ repeat: jest.fn() });
    });
    await show(blur());
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await release();
    await press("Volver");
    expect(screen.getByText("¿Descartar el difuminado?")).toBeOnTheScreen();
    await press("Seguir editando");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("turns touches and drags on the screen into circles in the photo's pixels", async () => {
    skia.addCircle.mockClear();
    serve([chosen(1, 0)], { [`POST ${BASE}/fotos`]: () => reply(201, { mediaId: BLURRED }) });
    await show(blur());
    const area = await ready();
    await fireEvent(area, "responderGrant", touch(100, 100));
    await fireEvent(area, "responderMove", touch(128, 100));
    await press("Guardar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    // 400 puntos de ancho para una foto de 4032 px, que sale a 2048: cada punto son 5,12 px.
    // La pantalla dibuja los suyos (radio 28); los del fichero miden 28 × 5,12.
    const circles = (skia.addCircle.mock.calls as number[][]).filter((c) => (c[2] ?? 0) > 100);
    expect(circles[0]?.map((v) => Math.round(v * 100) / 100)).toEqual([512, 512, 143.36]);
    expect(circles.at(-1)?.map((v) => Math.round(v * 100) / 100)).toEqual([655.36, 512, 143.36]);
  });

  it("a second finger drops only the stroke being started, even before it is measured", async () => {
    skia.addCircle.mockClear();
    serve([chosen(1, 0)], { [`POST ${BASE}/fotos`]: () => reply(201, { mediaId: BLURRED }) });
    await show(blur());
    const area = await ready();
    await fireEvent(area, "responderGrant", touch(100, 100));
    await release();
    mockMeasure.hold = true;
    await fireEvent(area, "responderGrant", touch(200, 200));
    await fireEvent(area, "responderMove", {
      nativeEvent: { ...touch(210, 200).nativeEvent, touches: [{}, {}] },
    });
    await fireEvent(area, "responderTerminate");
    mockMeasure.hold = false;
    await act(() => {
      for (const measured of mockMeasure.waiting.splice(0)) measured();
    });
    await press("Guardar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    const painted = (skia.addCircle.mock.calls as number[][]).filter((c) => (c[2] ?? 0) > 100);
    expect(new Set(painted.map((c) => Math.round(c[0] ?? 0)))).toEqual(new Set([512]));
  });

  it("says why «Guardar» is off until something is painted", async () => {
    serve([chosen(1, 0)]);
    await show(blur());
    const area = await ready();
    const why = "Toca o arrastra sobre la foto para poder guardar.";
    expect(screen.getByText(why)).toBeOnTheScreen();
    await fireEvent(area, "responderGrant", touch(100, 100));
    expect(screen.queryByText(why)).toBeNull();
  });

  it("uses the chosen brush size", async () => {
    serve([chosen(1, 0)]);
    await show(blur());
    const area = await ready();
    await fireEvent.press(screen.getByRole("radio", { name: "Grande" }));
    await fireEvent(area, "responderGrant", touch(100, 100));
    expect(screen.getByTestId("blur-outline")).toHaveStyle({ width: 88, height: 88 });
  });

  it("uploads the blurred photo and leaves it selected as blurred, in the same place", async () => {
    const calls = serve([chosen(1, 0), chosen(2, 1)], {
      [`POST ${BASE}/fotos`]: () => reply(201, { mediaId: BLURRED }),
    });
    await show(blur());
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([
        {
          stopId: STOP,
          source: { kind: "plan", mediaId: BLURRED },
          position: 0,
          people: "blurred",
        },
        chosen(2, 1),
      ]);
    });
    expect(calls.map((c) => c.key)).toContain(`POST ${BASE}/fotos`);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/publicar/${PLAN}/fotos/${STOP}`);
    // Lo que `preparePhoto` dejó en el móvil se borra.
    expect(deleted()).toContain("file:///reducida.jpg");
  });
});

describe("Difuminar: las demás paradas", () => {
  it("blurring a photo takes its original (not the ones with permission) out of the other stops too", async () => {
    const elsewhere = (stop: number, people: Item["people"]): Item => ({
      ...chosen(1, 0, people),
      stopId: stopId(stop),
    });
    const calls = serve([chosen(1, 0), elsewhere(2, "none"), elsewhere(3, "permission")], {
      [`POST ${BASE}/fotos`]: () => {
        uploadedCopies.push({ mediaId: BLURRED, blurredFrom: PHOTO(1) });
        return reply(201, { mediaId: BLURRED });
      },
    });
    await show(<BlurScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(1)} />);
    const frame = await screen.findByTestId("blur-frame");
    await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", {
      nativeEvent: { pageX: 120, pageY: 220 },
    });
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([
        elsewhere(3, "permission"),
        { ...chosen(1, 0, "blurred"), source: { kind: "plan", mediaId: BLURRED } },
      ]);
    });
  });
});
