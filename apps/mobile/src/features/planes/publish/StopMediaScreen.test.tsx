import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { listUploads, removeUpload, syncUploads } from "../../medios";
import type { Trip } from "../../viajes";
import { renderApp, stopId } from "../testing";
import type { Draft } from "./api";
import { PlanBlurScreen as BlurScreen } from "./PlanBlurScreen";
import { readDraftCopy, removeDraftCopy } from "./draftCopy";
import { StopMediaScreen } from "./StopMediaScreen";
import { draftFixture, myPlan, PLAN, TRIP_KYOTO } from "./testing";

jest.mock("../../../lib/api");
jest.mock("../../../lib/uploadFile");
jest.mock("../../medios/people/measureOrigin", () => ({
  measureOrigin: (_view: unknown, done: (x: number, y: number) => void) => {
    done(20, 120);
  },
}));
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
const mockPrevent: { leave: ((event: { repeat: () => void }) => void) | null } = { leave: null };
// «Volver a la pantalla»: el test lo llama como haría el navegador al cerrar la de difuminar.
const mockFocus = new Set<() => void>();
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => {
    mockFocus.add(effect);
  },
  usePreventRemove: (on: boolean, leave: (event: { repeat: () => void }) => void) => {
    mockPrevent.leave = on ? leave : null;
    return () => {
      mockPrevent.leave = null;
    };
  },
}));

const ME = sessionFixture().user.id;
const STOP = stopId(1);
const NEXT = stopId(2);
const LAST = stopId(3);
const TRIP_STOP = "a1000000-0000-4000-8000-000000000001";
const PHOTO = (n: number) => `f3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const VIDEO = "f4000000-0000-4000-8000-000000000001";
const BLURRED = "f5000000-0000-4000-8000-000000000001";
const COPY = { mediaId: BLURRED, blurredFrom: PHOTO(1) };
const BASE = `/v1/mis-planes/${PLAN}/borrador`;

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
  private: false,
  createdAt: "2026-10-14T10:00:00.000Z",
});
const video = { ...photo(9), id: VIDEO, memoryId: null, ready: true, durationSeconds: 24 };

type Item = Draft["selection"][number];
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

let uploadedCopies: NonNullable<Draft["blurredCopies"]> = [];

function serve(
  selection: Item[] = [],
  {
    photos = 3,
    videos = [video],
    secret = [],
    blurredCopies = [],
    extra = {},
    more = {},
  }: {
    photos?: number;
    videos?: (typeof video)[];
    /** Las fotos de un recuerdo «Solo tú» (por número). */
    secret?: number[];
    blurredCopies?: NonNullable<Draft["blurredCopies"]>;
    extra?: Parameters<typeof installFakeApi>[0];
    more?: Partial<Draft>;
  } = {},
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
    [`GET /v1/viajes/${TRIP_KYOTO}/medios-por-parada`]: () =>
      reply(200, {
        stops: [
          {
            stopId: TRIP_STOP,
            photos: Array.from({ length: photos }, (_, i) => ({
              ...photo(i + 1),
              private: secret.includes(i + 1),
            })),
            videos,
          },
        ],
      }),
    ...extra,
  });
  return calls;
}

type Calls = ReturnType<typeof installFakeApi>;
const puts = (calls: Calls) =>
  calls.filter((c) => c.key === `PUT ${BASE}`).map((c) => c.body as { selection: Item[] });
const saved = (calls: Calls) => puts(calls).at(-1)?.selection;
const sent = (calls: Calls) => puts(calls).flatMap((b) => b.selection.map((i) => i.source.mediaId));

beforeEach(async () => {
  jest.clearAllMocks();
  mockFocus.clear();
  for (const entry of await listUploads(ME)) await removeUpload(ME, entry.id);
  await removeDraftCopy(ME, PLAN);
  await setNetwork({ online: true });
});

const show = async (ui = <StopMediaScreen planId={PLAN} stopId={STOP} />) =>
  renderApp(ui, { signedIn: true });
const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const tick = async (name: string) => {
  await fireEvent.press(await screen.findByRole("checkbox", { name }));
};
const checked = () => screen.queryAllByRole("checkbox", { checked: true });
const sheet = () => within(screen.getByTestId("people-sheet"));
const QUESTION = "¿Sale alguien en estas fotos?";

const markForBlur = async () => {
  await tick("Foto 1");
  await press("Siguiente parada");
  await fireEvent.press(sheet().getByRole("checkbox", { name: "Foto 1: sale alguien" }));
  await press("Continuar con 1 marcada");
  await press("Difuminar");
  await waitFor(() => {
    expect(mockRouter.push).toHaveBeenCalled();
  });
};
const paint = async () => {
  const frame = await screen.findByTestId("blur-frame");
  await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
  await fireEvent(screen.getByTestId("blur-area"), "responderGrant", {
    nativeEvent: { pageX: 120, pageY: 220 },
  });
  await press("Guardar");
};
/** Vuelve a la pantalla, como al cerrar la de difuminar. */
const comeBack = async () => {
  await act(() => {
    for (const effect of mockFocus) effect();
  });
};

describe("Fotos de una parada", () => {
  it("has nothing ticked on entry and «Elegir todas» ticks the 6", async () => {
    serve([], { photos: 5 });
    await show();
    expect(await screen.findByText("Paso 3 de 4 · Día 1 · Parada 1 de 2")).toBeOnTheScreen();
    expect(
      screen.getByText("Las fotos nuevas también se guardan en el álbum del viaje."),
    ).toBeOnTheScreen();
    expect(await screen.findAllByRole("checkbox")).toHaveLength(6);
    expect(checked()).toHaveLength(0);
    await press("Elegir todas");
    expect(checked()).toHaveLength(6);
    expect(screen.getByText("6 elegidas")).toBeOnTheScreen();
  });

  it("asks only about the newly ticked ones and cannot be closed without answering", async () => {
    const calls = serve([chosen(3, 0)]);
    await show();
    await tick("Foto 1");
    await tick("Foto 2");
    await press("Siguiente parada");
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    expect(sheet().getAllByRole("checkbox")).toHaveLength(2);
    await fireEvent(screen.getByTestId("people-modal"), "requestClose");
    expect(screen.getByText(QUESTION)).toBeOnTheScreen();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(sent(calls)).not.toContain(PHOTO(1));
  });

  it("«No sale nadie» keeps them as none and goes to the next stop", async () => {
    const calls = serve([]);
    await show();
    await tick("Foto 1");
    await tick("Foto 2");
    await press("Siguiente parada");
    await press("No sale nadie");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(1, 0), chosen(2, 1)]);
    });
    expect(mockRouter.replace).toHaveBeenCalledWith(`/publicar/${PLAN}/fotos/${NEXT}`);
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it("keeps the one with permission and leaves out the one not to publish", async () => {
    const calls = serve([]);
    await show();
    await tick("Foto 1");
    await tick("Foto 2");
    await press("Siguiente parada");
    await fireEvent.press(sheet().getByRole("checkbox", { name: "Foto 1: sale alguien" }));
    await fireEvent.press(sheet().getByRole("checkbox", { name: "Foto 2: sale alguien" }));
    await press("Continuar con 2 marcadas");
    expect(screen.getByText("1 de 2 marcadas")).toBeOnTheScreen();
    expect(
      screen.getByText("Recomendado. Puedes difuminar las caras antes de publicarla."),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("radio", { name: /Tengo su permiso/ }));
    await press("Continuar");
    await fireEvent.press(screen.getByRole("radio", { name: /No publicar esta foto/ }));
    await press("No publicar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(1, 0, "permission")]);
    });
  });

  it("offers no blurring for a video", async () => {
    const calls = serve([], { photos: 0 });
    await show();
    await tick("Vídeo 1");
    await press("Siguiente parada");
    await fireEvent.press(sheet().getByRole("checkbox", { name: "Vídeo 1: sale alguien" }));
    await press("Continuar con 1 marcada");
    expect(screen.queryByRole("radio", { name: /Difuminar/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("radio", { name: /Tengo su permiso/ }));
    await press("Continuar");
    await waitFor(() => {
      expect(saved(calls)).toEqual([
        {
          stopId: STOP,
          source: { kind: "trip", mediaId: VIDEO },
          position: 0,
          people: "permission",
        },
      ]);
    });
  });

  // Foco de revisión 1.
  it("never autosaves nor keeps a ticked photo whose question is not answered", async () => {
    const calls = serve([chosen(3, 0), chosen(4, 1)], { photos: 4 });
    const view = await show();
    await tick("Foto 1");
    await tick("Foto 2");
    // Un cambio que sí se guarda, para que el autoguardado tenga que mandar algo.
    await tick("Foto 4");
    await waitFor(
      () => {
        expect(saved(calls)).toEqual([chosen(3, 0)]);
      },
      { timeout: 4000 },
    );
    expect(sent(calls)).toEqual([PHOTO(3)]);
    await view.unmount();
    expect(saved(calls)).toEqual([chosen(3, 0)]);
    expect(sent(calls)).not.toContain(PHOTO(1));
    expect(sent(calls)).not.toContain(PHOTO(2));
    expect(await readDraftCopy(ME, PLAN)).toBeNull();
  }, 10000);

  it("does not ask again about one ticked off and on again", async () => {
    const calls = serve([chosen(1, 0, "permission")]);
    await show();
    await tick("Foto 1");
    await tick("Foto 1");
    await press("Siguiente parada");
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(saved(calls) ?? [chosen(1, 0, "permission")]).toEqual([chosen(1, 0, "permission")]);
  });

  it("asks before leaving with unanswered ticks", async () => {
    serve([]);
    mockRouter.back.mockImplementation(() => {
      mockPrevent.leave?.({ repeat: jest.fn() });
    });
    await show();
    await tick("Foto 1");
    await press("Volver");
    expect(screen.getByText("¿Descartar las fotos marcadas?")).toBeOnTheScreen();
    await press("Seguir editando");
    expect(checked()).toHaveLength(1);
  });

  it("«No sale nadie» is off while someone is marked, and says why", async () => {
    serve([]);
    await show();
    await tick("Foto 1");
    await press("Siguiente parada");
    const nobody = () => sheet().getByRole("button", { name: "No sale nadie" });
    expect(nobody()).toBeEnabled();
    await fireEvent.press(sheet().getByRole("checkbox", { name: "Foto 1: sale alguien" }));
    expect(nobody()).toBeDisabled();
    expect(screen.getByText("Has marcado fotos con personas")).toBeOnTheScreen();
    await fireEvent.press(nobody());
    expect(screen.getByText(QUESTION)).toBeOnTheScreen();
  });

  it("never sends the original when blurring a marked photo fails", async () => {
    const calls = serve([], {
      extra: {
        [`POST ${BASE}/fotos`]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
      },
    });
    await show(
      <>
        <StopMediaScreen planId={PLAN} stopId={STOP} />
        <BlurScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(1)} />
      </>,
    );
    await markForBlur();
    await paint();
    expect(
      await screen.findByText("No se ha podido guardar. Vuelve a intentarlo."),
    ).toBeOnTheScreen();
    await comeBack();
    expect(sent(calls)).not.toContain(PHOTO(1));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("coming back without blurring leaves it unanswered and out of the selection", async () => {
    const calls = serve([]);
    await show();
    await markForBlur();
    await comeBack();
    expect(checked()).toHaveLength(1);
    expect(sent(calls)).not.toContain(PHOTO(1));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await press("Siguiente parada");
    expect(screen.getByText(QUESTION)).toBeOnTheScreen();
  });

  it("ignores «?pregunta» outside the maqueta", async () => {
    serve([]);
    await show(<StopMediaScreen planId={PLAN} stopId={STOP} ask="1" />);
    expect(await screen.findAllByRole("checkbox")).toHaveLength(4);
    expect(checked()).toHaveLength(0);
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it("«?pregunta» opens the question in the maqueta", async () => {
    process.env.EXPO_PUBLIC_MAQUETA = "1";
    try {
      serve([]);
      await show(<StopMediaScreen planId={PLAN} stopId={STOP} ask="1" />);
      expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    } finally {
      delete process.env.EXPO_PUBLIC_MAQUETA;
    }
  });

  it("the last stop says «Listo»", async () => {
    serve([]);
    await show(<StopMediaScreen planId={PLAN} stopId={LAST} />);
    await press("Listo");
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
  });

  it("changes the order and the cover touching one and then another", async () => {
    const calls = serve([chosen(1, 0), chosen(2, 1)]);
    await show();
    await press("Foto 2 en el orden");
    await press("Foto 1 en el orden, portada");
    await press("Siguiente parada");
    await waitFor(() => {
      expect(saved(calls)).toEqual([chosen(2, 0), chosen(1, 1)]);
    });
  });

  it("shows one «Difuminada» tile instead of the original and its copy", async () => {
    const calls = serve(
      [
        {
          stopId: STOP,
          source: { kind: "plan", mediaId: BLURRED },
          position: 0,
          people: "blurred",
        },
      ],
      { blurredCopies: [COPY] },
    );
    await show();
    expect(await screen.findByText("Difuminada")).toBeOnTheScreen();
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(checked()).toHaveLength(1);
    // Desmarcar y volver a marcar la difuminada no pregunta nada.
    await tick("Foto 1");
    await tick("Foto 1");
    await press("Siguiente parada");
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(sent(calls)).not.toContain(PHOTO(1));
  });

  it("«Ver en grande» and a long press open the viewer", async () => {
    serve([]);
    await show();
    await fireEvent(await screen.findByRole("checkbox", { name: "Foto 2" }), "longPress");
    expect(screen.getByTestId("media-pager")).toBeOnTheScreen();
    expect(screen.getByText("2 / 4")).toBeOnTheScreen();
    await press("Cerrar");
    expect(screen.queryByTestId("media-pager")).toBeNull();
    await press("Ver en grande");
    expect(screen.getByTestId("media-pager")).toBeOnTheScreen();
  });

  it("blurs the marked one and then goes on with it in its place", async () => {
    const calls = serve([], {
      extra: {
        [`POST ${BASE}/fotos`]: () => {
          uploadedCopies.push(COPY);
          return reply(201, { mediaId: BLURRED });
        },
      },
    });
    await show();
    await tick("Foto 1");
    await tick("Foto 2");
    await press("Siguiente parada");
    await fireEvent.press(sheet().getByRole("checkbox", { name: "Foto 1: sale alguien" }));
    await press("Continuar con 1 marcada");
    await press("Difuminar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        `/publicar/${PLAN}/difuminar/${PHOTO(1)}?parada=${STOP}`,
      );
    });
    expect(saved(calls)).toEqual([chosen(2, 0)]);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("after blurring, coming back saves the order and goes to the next stop", async () => {
    const calls = serve([], {
      extra: {
        [`POST ${BASE}/fotos`]: () => {
          uploadedCopies.push(COPY);
          return reply(201, { mediaId: BLURRED });
        },
      },
    });
    const screens = (
      <>
        <StopMediaScreen planId={PLAN} stopId={STOP} />
        <BlurScreen planId={PLAN} stopId={STOP} mediaId={PHOTO(1)} />
      </>
    );
    await show(screens);
    await tick("Foto 1");
    await tick("Foto 2");
    await press("Siguiente parada");
    await fireEvent.press(sheet().getByRole("checkbox", { name: "Foto 1: sale alguien" }));
    await press("Continuar con 1 marcada");
    await press("Difuminar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalled();
    });
    const frame = await screen.findByTestId("blur-frame");
    await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", {
      nativeEvent: { pageX: 120, pageY: 220 },
    });
    await press("Guardar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/publicar/${PLAN}/fotos/${STOP}`);
    });
    await act(() => {
      for (const effect of mockFocus) effect();
    });
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/publicar/${PLAN}/fotos/${NEXT}`);
    });
    expect(saved(calls)).toEqual([
      { stopId: STOP, source: { kind: "plan", mediaId: BLURRED }, position: 0, people: "blurred" },
      chosen(2, 1),
    ]);
  });

  const pick = () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///galeria.jpg", width: 4032, height: 3024, type: "image" }],
    });
  };
  const added = async () => {
    await press("Desde la galería");
    await waitFor(async () => {
      expect(await listUploads(ME)).toHaveLength(1);
    });
    const [entry] = await listUploads(ME);
    if (entry === undefined) throw new Error("sin subida");
    return entry;
  };

  it("a gallery photo still uploading is not asked about nor selected", async () => {
    const calls = serve([]);
    await show();
    pick();
    const entry = await added();
    expect(entry.target).toMatchObject({ kind: "tripPhoto", planId: PLAN, stopId: TRIP_STOP });
    expect(await screen.findByText("En cola")).toBeOnTheScreen();
    expect(checked()).toHaveLength(0);
    await press("Siguiente parada");
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(sent(calls)).not.toContain(entry.id);
  });

  it("once the queue is done with it, it is ticked and asked about", async () => {
    const calls = serve([], {
      extra: { [`POST /v1/viajes/${TRIP_KYOTO}/fotos`]: () => reply(201, {}) },
    });
    await show();
    pick();
    const entry = await added();
    await act(async () => {
      await syncUploads(ME);
    });
    await waitFor(() => {
      expect(checked()).toHaveLength(1);
    });
    expect(sent(calls)).not.toContain(entry.id);
    await press("Siguiente parada");
    await press("No sale nadie");
    await waitFor(() => {
      expect(saved(calls)?.map((i) => i.source.mediaId)).toEqual([entry.id]);
    });
    expect(await listUploads(ME)).toEqual([]);
  });

  it("an uploaded one left behind shows «Sin responder» on return", async () => {
    serve([], {
      extra: { [`POST /v1/viajes/${TRIP_KYOTO}/fotos`]: () => reply(201, {}) },
    });
    const view = await show();
    pick();
    const entry = await added();
    await view.unmount();
    await syncUploads(ME);
    await show();
    expect(await screen.findByText("Sin responder")).toBeOnTheScreen();
    expect(checked()).toHaveLength(1);
    expect((await listUploads(ME)).map((one) => one.id)).toEqual([entry.id]);
  });

  it("a failed one offers «Reintentar» and «Quitar»", async () => {
    serve([], {
      extra: {
        [`POST /v1/viajes/${TRIP_KYOTO}/fotos`]: () =>
          reply(415, { error: { code: "UNSUPPORTED_FILE_TYPE", message: "" } }),
      },
    });
    await show();
    pick();
    await added();
    await act(async () => {
      await syncUploads(ME);
    });
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeOnTheScreen();
    await press("Quitar");
    await waitFor(async () => {
      expect(await listUploads(ME)).toEqual([]);
    });
  });

  it("without the trip it shows what the plan had and says new ones cannot be added", async () => {
    serve(
      [{ stopId: STOP, source: { kind: "plan", mediaId: BLURRED }, position: 0, people: "none" }],
      {
        extra: {
          [`GET /v1/viajes/${TRIP_KYOTO}`]: () =>
            reply(404, { error: { code: "NOT_FOUND", message: "" } }),
        },
      },
    );
    await show();
    expect(await screen.findByRole("checkbox", { name: "Foto 1" })).toBeChecked();
    expect(
      screen.getByText(
        "Sin el viaje de este plan solo están las fotos y vídeos que el plan ya tenía: no se pueden añadir nuevos.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Desde la galería" })).toBeDisabled();
  });

  it("shows a published trip photo once, as the copy of the plan", async () => {
    const tripCopies = [
      { mediaId: BLURRED, sourceMediaId: PHOTO(2), kind: "photo" as const, durationSeconds: null },
    ];
    serve(
      [{ stopId: STOP, source: { kind: "plan", mediaId: BLURRED }, position: 0, people: "none" }],
      {
        more: { tripCopies },
      },
    );
    await show();
    expect(await screen.findByRole("checkbox", { name: "Foto 2" })).toBeChecked();
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
  });

  it("says «Sin guardar · Reintentar» when the autosave fails", async () => {
    serve([chosen(1, 0)], {
      extra: { [`PUT ${BASE}`]: () => reply(500, { error: { code: "INTERNAL", message: "" } }) },
    });
    await show();
    await tick("Foto 1");
    expect(
      await screen.findByRole("button", { name: "Sin guardar · Reintentar" }, { timeout: 4000 }),
    ).toBeOnTheScreen();
  }, 10000);
});

describe("Fotos de una parada · lo que es «Solo tú»", () => {
  const TITLE = "¿Publicar algo de «Solo tú»?";
  const secretBox = "Foto 2, Solo tú";

  it("se ve con su candado y «Elegir todas» no lo marca", async () => {
    serve([], { secret: [2] });
    await show();
    expect(await screen.findByRole("checkbox", { name: secretBox })).toBeOnTheScreen();
    expect(screen.getByText("Solo tú")).toBeOnTheScreen();
    await press("Elegir todas");
    expect(checked()).toHaveLength(3);
    expect(screen.getByRole("checkbox", { name: secretBox, checked: false })).toBeOnTheScreen();
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("marcarlo a mano pregunta antes y solo entra si se confirma", async () => {
    serve([], { secret: [2] });
    await show();
    await tick(secretBox);
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByText(/lo verá cualquiera/)).toBeOnTheScreen();
    expect(checked()).toHaveLength(0);
    await press("No marcarlo");
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(checked()).toHaveLength(0);
    await tick(secretBox);
    await press("Marcarlo");
    expect(screen.getByRole("checkbox", { name: secretBox, checked: true })).toBeOnTheScreen();
    // En la fila del orden también se ve que era solo suya.
    expect(screen.getByRole("button", { name: /Solo tú.*portada|portada.*Solo tú/i })).toBeTruthy();
    // Desmarcar no pregunta.
    await tick(secretBox);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(checked()).toHaveLength(0);
  });

  it("confirmado, se guarda como confirmado y la hoja de personas lo enseña con su candado", async () => {
    const calls = serve([], { secret: [2] });
    await show();
    await tick(secretBox);
    await press("Marcarlo");
    await press("Siguiente parada");
    expect(sheet().getByText("Solo tú")).toBeOnTheScreen();
    await fireEvent.press(sheet().getByRole("button", { name: "No sale nadie" }));
    await waitFor(() => {
      expect(saved(calls)?.[0]).toMatchObject({ people: "none", privateConfirmed: true });
    });
  });

  it("en el visor se ve que es «Solo tú»", async () => {
    serve([], { secret: [2] });
    await show();
    await fireEvent(await screen.findByRole("checkbox", { name: secretBox }), "longPress");
    expect(within(screen.getByTestId("viewer-private")).getByText("Solo tú")).toBeOnTheScreen();
    await press("Cerrar");
    await fireEvent(screen.getByRole("checkbox", { name: "Foto 1" }), "longPress");
    expect(screen.queryByTestId("viewer-private")).toBeNull();
  });
});
