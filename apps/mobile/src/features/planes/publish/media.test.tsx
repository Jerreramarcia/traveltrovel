import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import * as ImagePicker from "expo-image-picker";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { putFile } from "../../../lib/uploadFile";
import type { Trip } from "../../viajes";
import { renderApp, stopId } from "../testing";
import type { Draft } from "./api";
import { BlurScreen } from "./BlurScreen";
import { ChooseMediaScreen } from "./ChooseMediaScreen";
import { PeopleScreen } from "./PeopleScreen";
import { StopAlbumScreen } from "./StopAlbumScreen";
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
const chosenVideo = (position: number): Item => ({
  stopId: STOP,
  source: { kind: "trip", mediaId: VIDEO },
  position,
  people: "none",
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

describe("Álbum de la parada", () => {
  const album = () => <StopAlbumScreen planId={PLAN} stopId={STOP} />;

  it("says what is published and marks the first one as the cover", async () => {
    serve([chosen(2, 0), chosen(1, 1)]);
    await show(album());
    expect(
      await screen.findByText(
        "Hasta 12 fotos y 1 vídeo de 30 s por parada. Solo se publica lo que eliges: tus demás fotos siguen privadas.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText("Día 1 · Parada 1")).toBeOnTheScreen();
    expect(await screen.findByLabelText("Foto 1, portada")).toBeOnTheScreen();
    expect(screen.getByLabelText("Foto 2")).toBeOnTheScreen();
  });

  it("moves a photo to the place of the one touched next, and removes one", async () => {
    const calls = serve([chosen(1, 0), chosen(2, 1)]);
    await show(album());
    await press("Foto 2");
    await press("Foto 1, portada");
    await press("Guardar álbum");
    await waitFor(() => {
      expect(saved(calls)?.map((i) => i.source.mediaId)).toEqual([PHOTO(2), PHOTO(1)]);
    });
    await press("Quitar la foto 1");
    await press("Guardar álbum");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(1, 0)]);
    });
  });

  it("opens the choosing screen", async () => {
    serve();
    await show(album());
    await press("Añadir");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/elegir/${STOP}`);
    });
  });

  it("refuses a video over 30 s with its text", async () => {
    serve();
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///v.mp4", width: 1280, height: 720, duration: 45_000 }],
    });
    await show(album());
    await press("Añadir vídeo");
    expect(
      await screen.findByText("El vídeo dura más de 30 segundos. Elige uno más corto."),
    ).toBeOnTheScreen();
  });

  it("refuses a video over 50 MB with its text", async () => {
    const { __setSize } = jest.requireMock<{ __setSize: (uri: string, size: number) => void }>(
      "expo-file-system",
    );
    __setSize("file:///grande.mp4", 60_000_000);
    serve();
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///grande.mp4", width: 3840, height: 2160, duration: 20_000 }],
    });
    await show(album());
    await press("Añadir vídeo");
    expect(
      await screen.findByText(
        "El vídeo pesa más de 50 MB. Elige uno más corto o grábalo con menos calidad.",
      ),
    ).toBeOnTheScreen();
  });

  it("offers to retry a video that did not get through, without picking it again", async () => {
    serve([], { [`POST /v1/viajes/${TRIP_KYOTO}/videos`]: () => reply(201, {}) });
    jest
      .mocked(putFile)
      .mockResolvedValueOnce({ ok: false, status: 0 })
      .mockResolvedValueOnce({ ok: false, status: 0 });
    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockClear()
      .mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: "file:///corto.mp4", width: 1280, height: 720, duration: 5000 }],
      });
    await show(album());
    await press("Añadir vídeo");
    await press("Reintentar el vídeo");
    await waitFor(() => {
      expect(putFile).toHaveBeenCalledTimes(2);
    });
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });
});

describe("Elegir qué se publica", () => {
  const choose = () => <ChooseMediaScreen planId={PLAN} stopId={STOP} />;

  it("filters all, chosen, not chosen and with people, and counts what will be published", async () => {
    serve([chosen(1, 0), chosen(2, 1, "permission")]);
    await show(choose());
    expect(await screen.findByRole("button", { name: "Publicar 2 fotos" })).toBeOnTheScreen();
    const tiles = () => screen.queryAllByRole("checkbox").length;
    expect(tiles()).toBe(4);
    await press("Elegidas · 2");
    expect(tiles()).toBe(2);
    await press("Sin elegir");
    expect(tiles()).toBe(2);
    await press("Personas · 1");
    expect(tiles()).toBe(1);
    expect(screen.getByText("1 foto elegida tiene personas.")).toBeOnTheScreen();
  });

  it("publishes only what is ticked", async () => {
    const calls = serve([chosen(1, 0)]);
    await show(choose());
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Foto 2" }));
    await press("Publicar 2 fotos");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(1, 0), chosen(2, 1)]);
    });
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/publicar/${PLAN}/parada/${STOP}`);
  });

  it("opens the people screen when a photo is marked", async () => {
    serve([chosen(1, 0)]);
    await show(choose());
    await press("Marcar personas en la foto 1");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        `/publicar/${PLAN}/personas/${PHOTO(1)}?parada=${STOP}`,
      );
    });
  });

  const marked = async (calls: ReturnType<typeof installFakeApi>, n: number) => {
    await press(`Marcar personas en la foto ${String(n)}`);
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        `/publicar/${PLAN}/personas/${PHOTO(n)}?parada=${STOP}`,
      );
    });
    return saved(calls);
  };
  const published = (calls: ReturnType<typeof installFakeApi>) =>
    calls
      .filter((c) => c.key === `PUT ${BASE}`)
      .flatMap((c) => (c.body as { selection: Item[] }).selection.map((i) => i.source.mediaId));

  it("does not choose a photo just because it is marked, also after going back", async () => {
    const calls = serve([chosen(1, 0)]);
    const view = await show(choose());
    await marked(calls, 2);
    await view.unmount();
    expect(published(calls)).not.toContain(PHOTO(2));
  });

  it("takes an already chosen photo out until what to do with its people is saved", async () => {
    const calls = serve([chosen(1, 0), chosen(2, 1)]);
    await show(choose());
    expect(await marked(calls, 2)).toEqual([chosen(1, 0)]);
    expect(await screen.findByRole("checkbox", { name: "Foto 2" })).not.toBeChecked();
  });

  it("never sends the original when blurring a marked photo fails", async () => {
    const calls = serve([chosen(1, 0)], {
      [`POST ${BASE}/fotos`]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    const view = await show(choose());
    await marked(calls, 2);
    await view.unmount();
    await show(<BlurScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(2)} />);
    const frame = await screen.findByTestId("blur-frame");
    await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", {
      nativeEvent: { pageX: 120, pageY: 220 },
    });
    await press("Guardar");
    expect(
      await screen.findByText("No se ha podido guardar. Vuelve a intentarlo."),
    ).toBeOnTheScreen();
    expect(published(calls)).not.toContain(PHOTO(2));
  });
});

describe("Original ya difuminada", () => {
  const choose = () => <ChooseMediaScreen planId={PLAN} stopId={STOP} />;
  const blurred: Item = {
    stopId: STOP,
    source: { kind: "plan", mediaId: BLURRED },
    position: 0,
    people: "blurred",
  };

  it("says so and asks about its people again instead of ticking it", async () => {
    const calls = serve([blurred], {}, [COPY]);
    await show(choose());
    expect(await screen.findByText("Ya difuminada")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 1" }));
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        `/publicar/${PLAN}/personas/${PHOTO(1)}?parada=${STOP}`,
      );
    });
    expect(saved(calls)).toBeUndefined();
  });

  it("replaces the blurred copy when the original is published with permission", async () => {
    const calls = serve([blurred], {}, [COPY]);
    await show(<PeopleScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(1)} />);
    await fireEvent.press(await screen.findByRole("radio", { name: /Publicar tal cual/ }));
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(1, 0, "permission")]);
    });
  });

  const copyOf = (mediaId: string): Item => ({ ...blurred, source: { kind: "plan", mediaId } });
  const paint = async () => {
    const frame = await screen.findByTestId("blur-frame");
    await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", {
      nativeEvent: { pageX: 120, pageY: 220 },
    });
    await press("Guardar");
  };
  const uploadTo = (mediaId: string) => ({
    [`POST ${BASE}/fotos`]: () => {
      uploadedCopies.push({ mediaId, blurredFrom: PHOTO(1) });
      return reply(201, { mediaId });
    },
  });
  const uploadBody = (calls: ReturnType<typeof installFakeApi>) =>
    String(calls.find((c) => c.key === `POST ${BASE}/fotos`)?.body);

  it.each([
    ["the draft is saved", {}],
    [
      "saving the draft fails",
      { [`PUT ${BASE}`]: () => reply(500, { error: { code: "INTERNAL", message: "" } }) },
    ],
  ])("is known right after blurring with the grid still open, when %s", async (_name, extra) => {
    const calls = serve([], { ...uploadTo(BLURRED), ...extra });
    await show(
      <>
        {choose()}
        <BlurScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(1)} />
      </>,
    );
    await screen.findByRole("checkbox", { name: "Foto 1" });
    await paint();
    expect(await screen.findByText("Ya difuminada")).toBeOnTheScreen();
    // Si el guardado falla, la difuminada sigue elegida (se mandará): se quita antes de volver a
    // marcarla, y sin guardar no se pasa a la pantalla de personas.
    const failing = `PUT ${BASE}` in extra;
    if (failing) await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 1" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 1" }));
    if (failing) {
      // El error lo dicen las dos pantallas montadas.
      expect(
        await screen.findAllByText("No se ha podido guardar. Vuelve a intentarlo."),
      ).not.toHaveLength(0);
      expect(mockRouter.push).not.toHaveBeenCalled();
    } else {
      await waitFor(() => {
        expect(mockRouter.push).toHaveBeenCalledWith(
          `/publicar/${PLAN}/personas/${PHOTO(1)}?parada=${STOP}`,
        );
      });
    }
    expect(saved(calls)?.map((i) => i.source.mediaId) ?? []).not.toContain(PHOTO(1));
  });

  it.each([
    ["the original", PHOTO(1)],
    ["the copy", BLURRED],
  ])("blurring again from %s replaces the chosen copy", async (_name, from) => {
    const calls = serve([copyOf(BLURRED), chosen(2, 1)], uploadTo(BLURRED_AGAIN), [COPY]);
    await show(<BlurScreen planId={PLAN} stopId={STOP} mediaId={from} />);
    await paint();
    await waitFor(() => {
      expect(saved(calls)).toEqual([copyOf(BLURRED_AGAIN), chosen(2, 1)]);
    });
    expect(uploadBody(calls)).toContain(PHOTO(1));
  });

  it("keeps a marked photo that left this stop in the grid", async () => {
    serve([chosen(7, 0)]);
    await show(choose());
    await press("Marcar personas en la foto 5");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalled();
    });
    expect(await screen.findByRole("checkbox", { name: "Foto 5" })).not.toBeChecked();
  });
});

describe("Foto con personas", () => {
  const people = (mediaId = PHOTO(1)) => (
    <PeopleScreen planId={PLAN} stopId={STOP} mediaId={mediaId} />
  );

  it("offers blurring, not publishing or publishing as it is", async () => {
    serve([chosen(1, 0)]);
    await show(people());
    expect(await screen.findByText("Hay personas en esta foto")).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: /Difuminar caras/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /No publicar esta foto/ })).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: /Publicar tal cual/ })).toBeOnTheScreen();
    await press("Guardar");
    expect(mockRouter.replace).toHaveBeenCalledWith(
      `/publicar/${PLAN}/difuminar/${PHOTO(1)}?parada=${STOP}`,
    );
  });

  it("takes the photo out of the selection", async () => {
    const calls = serve([chosen(1, 0), chosen(2, 1)]);
    await show(people());
    await fireEvent.press(await screen.findByRole("radio", { name: /No publicar esta foto/ }));
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(2, 0)]);
    });
  });

  it("publishes it as it is with permission", async () => {
    const calls = serve([chosen(1, 0)]);
    await show(people());
    await fireEvent.press(await screen.findByRole("radio", { name: /Publicar tal cual/ }));
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(1, 0, "permission")]);
    });
  });

  it("only offers not publishing or having permission for a video", async () => {
    const calls = serve([chosenVideo(0)]);
    await show(people(VIDEO));
    expect(await screen.findByText("Hay personas en este vídeo")).toBeOnTheScreen();
    expect(screen.queryByRole("radio", { name: /Difuminar/ })).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    await fireEvent.press(screen.getByRole("radio", { name: /Tengo permiso/ }));
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([{ ...chosenVideo(0), people: "permission" }]);
    });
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
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/publicar/${PLAN}/elegir/${STOP}`);
    // Lo que `preparePhoto` dejó en el móvil se borra.
    expect(deleted()).toContain("file:///reducida.jpg");
  });
});

describe("Una versión nueva: lo que el plan ya publicó", () => {
  const CARRIED = "f6000000-0000-4000-8000-000000000001";
  const CARRIED_VIDEO = "f6000000-0000-4000-8000-000000000002";
  const tripCopies = [
    { mediaId: CARRIED, sourceMediaId: PHOTO(2), kind: "photo" as const, durationSeconds: null },
    { mediaId: CARRIED_VIDEO, sourceMediaId: VIDEO, kind: "video" as const, durationSeconds: 24 },
  ];
  const carried = (mediaId: string, position: number, people: Item["people"] = "none"): Item => ({
    stopId: STOP,
    source: { kind: "plan", mediaId },
    position,
    people,
  });

  it("shows a published trip photo once, as the copy of the plan, and keeps it as such when ticked again", async () => {
    const calls = serve([carried(CARRIED, 0)], {}, [], { tripCopies });
    await show(<ChooseMediaScreen planId={PLAN} stopId={STOP} />);
    expect(await screen.findByRole("checkbox", { name: "Foto 2" })).toBeChecked();
    // Tres fotos y un vídeo del viaje: ni una casilla de más por la copia.
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 2" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Vídeo 4" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 2" }));
    await press(/Publicar/);
    await waitFor(() => {
      expect(saved(calls)).toEqual([carried(CARRIED_VIDEO, 0), carried(CARRIED, 1)]);
    });
  });

  it("without the trip, the stop album still shows what the plan had and says new ones cannot be added", async () => {
    serve(
      [carried(CARRIED, 0), carried(CARRIED_VIDEO, 1)],
      {
        [`GET /v1/viajes/${TRIP_KYOTO}`]: () =>
          reply(404, { error: { code: "NOT_FOUND", message: "" } }),
      },
      [],
      { tripCopies },
    );
    await show(<StopAlbumScreen planId={PLAN} stopId={STOP} />);
    expect(
      await screen.findByText(
        "Sin el viaje de este plan solo están las fotos y vídeos que el plan ya tenía: no se pueden añadir nuevos.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText("0:24")).toBeOnTheScreen();
  });

  it("a published trip photo can still be published as it is, with permission", async () => {
    const calls = serve([carried(CARRIED, 0)], {}, [], { tripCopies });
    await show(<PeopleScreen planId={PLAN} stopId={STOP} mediaId={CARRIED} />);
    await fireEvent.press(await screen.findByRole("radio", { name: /Publicar tal cual/ }));
    await press("Guardar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([carried(CARRIED, 0, "permission")]);
    });
  });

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

  it("when the API refuses an original of a blurred photo, it names the stop where it is", async () => {
    serve(
      [{ ...chosen(1, 0), stopId: stopId(2) }],
      {
        [`PUT ${BASE}`]: () =>
          reply(422, {
            error: {
              code: "PLAN_ORIGINAL_BLURRED",
              message: "",
              details: { mediaIds: [PHOTO(1)] },
            },
          }),
      },
      [COPY],
    );
    await show(<ChooseMediaScreen planId={PLAN} stopId={STOP} />);
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Foto 2" }));
    await press(/Publicar/);
    expect(
      await screen.findByText(
        "En «Santuario Yasaka» hay una foto que ya está difuminada en el plan: publica la difuminada, quítala o márcala como publicada con permiso.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/No se ha podido guardar/)).toBeNull();
  });
});

describe("guardado que falla al elegir fotos", () => {
  it.each([
    ["el álbum de la parada", StopAlbumScreen],
    ["«Elige qué se publica»", ChooseMediaScreen],
  ])(
    "%s dice «Sin guardar · Reintentar»",
    async (_name, Screen) => {
      serve([chosen(1, 0), chosen(2, 1)], {
        [`PUT ${BASE}`]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
      });
      await show(<Screen planId={PLAN} stopId={STOP} />);
      await fireEvent.press(
        Screen === StopAlbumScreen
          ? await screen.findByRole("button", { name: "Quitar la foto 2" })
          : await screen.findByRole("checkbox", { name: "Foto 2" }),
      );
      expect(
        await screen.findByRole("button", { name: "Sin guardar · Reintentar" }, { timeout: 4000 }),
      ).toBeOnTheScreen();
    },
    10000,
  );
});
