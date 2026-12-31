import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import type { Trip } from "../../viajes";
import { renderApp, stopId } from "../testing";
import type { Draft } from "./api";
import { PlanBlurScreen as BlurScreen } from "./PlanBlurScreen";
import { draftFixture, myPlan, PLAN, TRIP_KYOTO } from "./testing";

jest.mock("../../../lib/api");
jest.mock("../../../lib/uploadFile");
// Dónde está el lienzo en la página: en jest no se puede medir.
// Con `hold`, la medida se queda pendiente, como en el móvil, hasta que el test la suelta.
const mockMeasure: { hold: boolean; waiting: (() => void)[] } = { hold: false, waiting: [] };
jest.mock("../../medios/people/measureOrigin", () => ({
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
  it("«Guardar» shows that it is loading", async () => {
    serve([chosen(1, 0)], { [`POST ${BASE}/fotos`]: () => new Promise<Response>(() => {}) });
    await show(blur());
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await press("Guardar");
    expect(await screen.findByTestId("button-loading")).toBeOnTheScreen();
  });

  it("if saving the draft fails, retrying does not upload the photo again", async () => {
    let fail = true;
    const calls = serve([chosen(1, 0)], {
      [`POST ${BASE}/fotos`]: () => reply(201, { mediaId: BLURRED }),
      [`PUT ${BASE}`]: () =>
        fail
          ? apiError(500, "INTERNAL_ERROR")
          : reply(200, draftFixture({ step: 3, selection: saved(calls) ?? [] })),
    });
    await show(blur());
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await press("Guardar");
    expect(
      await screen.findByText("No se ha podido guardar. Vuelve a intentarlo."),
    ).toBeOnTheScreen();
    fail = false;
    await press("Guardar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    expect(calls.filter((c) => c.key === `POST ${BASE}/fotos`)).toHaveLength(1);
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
