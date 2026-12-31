import { colors } from "@app/ui";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { renderApp, stopId } from "../testing";

jest.mock("../../../lib/api");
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
  dismissAll: jest.fn(),
  canGoBack: () => true,
  canDismiss: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  // La cola de subidas vive en memoria: que no pase de un test a otro.
  seedUploads(ME, { entries: [], waitUntil: null });
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
import { seedUploads, type UploadEntry } from "../../medios";
import type { Draft } from "./api";
import { useMyPlans } from "./hooks";
import { ReviewScreen } from "./ReviewScreen";
import { SentScreen } from "./SentScreen";
import { draftFixture, myPlan, PLAN, TRIP_KYOTO, tripSummary } from "./testing";

const BASE = `/v1/mis-planes/${PLAN}/borrador`;
const SEND = `POST /v1/mis-planes/${PLAN}/enviar`;
// El texto exacto de la casilla (`PLAN_PUBLISH_CHECKBOX` de los contratos).
const CHECKBOX =
  "Confirmo que he estado en estos lugares y que las fotos son mías o de mi grupo de viaje, con su permiso.";

/** Un borrador al que no le falta nada para enviarse. */
const complete = (overrides: Partial<Draft> = {}): Draft => {
  const draft = draftFixture({ step: 4, ...overrides });
  return {
    ...draft,
    details: {
      ...draft.details,
      summary: "Tres días tranquilos por Kioto y sus barrios.",
      categories: ["cultura"],
      tips: ["Uno", "Dos", "Tres"],
    },
  };
};

function serve(
  send: () => Response = () => reply(200, myPlan({ status: "in_review" })),
  draft: Draft = complete(),
  extra: Parameters<typeof installFakeApi>[0] = {},
) {
  return installFakeApi({
    [`GET ${BASE}`]: () => reply(200, draft),
    [`PUT ${BASE}`]: () => reply(200, draft),
    [SEND]: send,
    ...extra,
  });
}

const ME = sessionFixture().user.id;
const STOP_MEDIA = `GET /v1/viajes/${TRIP_KYOTO}/medios-por-parada`;
const source = stopId(50);
const queued = (id: string, status: UploadEntry["status"], stop = source): UploadEntry => ({
  id,
  target: {
    kind: "tripPhoto",
    tripId: TRIP_KYOTO,
    planId: PLAN,
    dayNumber: 1,
    stopId: stop,
    photoId: id,
    memoryId: null,
    takenAt: null,
    width: 10,
    height: 10,
  },
  fileUri: null,
  thumbUri: null,
  status,
  progress: 0,
  failures: 0,
  queuedAt: "2026-11-03T12:00:00.000Z",
});

/** Lo que hace falta para saber de qué viaje salen las fotos; sin paradas ni medios. */
const tripRoutes = (): Parameters<typeof installFakeApi>[0] => ({
  "GET /v1/mis-planes": () => reply(200, { plans: [myPlan()] }),
  [`GET /v1/viajes/${TRIP_KYOTO}`]: () =>
    reply(200, { ...tripSummary(TRIP_KYOTO, "Kioto"), days: [] }),
  [STOP_MEDIA]: () => reply(200, { stops: [] }),
});

/** El viaje del plan, con la parada de la que sale la primera del borrador. */
function serveWithTrip(extra: Parameters<typeof installFakeApi>[0] = {}) {
  const draft = complete();
  const first = draft.itinerary[0]?.stops[0];
  if (first !== undefined) first.sourceStopId = source;
  // De la parada del viaje solo hace falta lo que la empareja con la del borrador.
  const at = { id: source, place: { name: "Desayuno en Nishiki", lat: 35, lng: 135.7 } };
  return serve(undefined, draft, {
    "GET /v1/mis-planes": () => reply(200, { plans: [myPlan()] }),
    [`GET /v1/viajes/${TRIP_KYOTO}`]: () =>
      reply(200, {
        ...tripSummary(TRIP_KYOTO, "Kioto"),
        days: [{ dayNumber: 1, stops: [at] }],
      }),
    [STOP_MEDIA]: () => reply(200, { stops: [] }),
    ...extra,
  });
}

const show = () => renderApp(<ReviewScreen planId={PLAN} />, { signedIn: true });

const confirm = async () => {
  await fireEvent.press(await screen.findByRole("checkbox", { name: CHECKBOX }));
};

/** Con fotos del viaje elegidas el botón se enciende cuando se sabe de qué viaje son. */
const sendWhenReady = async () => {
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Enviar a revisión" })).toBeEnabled();
  });
  await press("Enviar a revisión");
};

describe("Publicar 4: revisar y publicar", () => {
  it("shows the preview, the notices and the checkbox, unchecked", async () => {
    serve();
    await show();
    expect(await screen.findByText("Así lo verán los viajeros")).toBeOnTheScreen();
    expect(screen.getByText("Kioto en 3 días")).toBeOnTheScreen();
    expect(screen.getByText("Por Tú")).toBeOnTheScreen();
    expect(screen.getByText("Desayuno en Nishiki")).toBeOnTheScreen();
    expect(screen.getByText("3 paradas en 2 días, todas con precio")).toBeOnTheScreen();
    expect(screen.getByText("2 paradas sin consejo: puedes añadirlos después")).toBeOnTheScreen();
    expect(screen.queryByText("Personas revisadas en las fotos elegidas")).toBeNull();
    expect(screen.getByRole("checkbox", { name: CHECKBOX })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Enviar a revisión" })).toBeDisabled();
    expect(screen.getByText("Marca la casilla para enviar")).toBeOnTheScreen();
    // Sin pedir la insignia, el resumen no la nombra.
    expect(screen.queryByText(/Plan probado/)).toBeNull();
  });

  it("recuerda en el resumen que se ha pedido «Plan probado»", async () => {
    serve(undefined, complete({ badgeRequested: true }));
    await show();
    expect(
      await screen.findByText(
        "Has pedido la insignia «Plan probado»: la revisión la decide aparte del plan.",
      ),
    ).toBeOnTheScreen();
  });

  it("opens the full preview, without use or save and without public reads", async () => {
    const calls = serve();
    await show();
    await press("Ver la vista previa completa");
    expect(await screen.findByText("Itinerario")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Usar este plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Guardar|Guardado)$/ })).toBeNull();
    expect(calls.some((call) => call.key.includes("/v1/planes/"))).toBe(false);
    await press("Volver a la revisión");
    expect(screen.queryByText("Itinerario")).toBeNull();
  });

  it("with 2 photos in the queue says «Te falta: 2 fotos subiendo» and cannot send", async () => {
    serveWithTrip();
    await show();
    await confirm();
    await act(async () => {
      seedUploads(ME, {
        entries: [queued("u1", "queued"), queued("u2", "uploading")],
        waitUntil: null,
      });
      await Promise.resolve();
    });
    expect(await screen.findByRole("button", { name: "2 fotos subiendo" })).toBeOnTheScreen();
    expect(screen.getByText("Te falta: ")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Enviar a revisión" })).toBeDisabled();
    await press("2 fotos subiendo");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/fotos/${stopId(1)}`);
  });

  it("an uploaded photo without answer blocks and leads to its stop", async () => {
    serveWithTrip();
    await show();
    await confirm();
    await act(async () => {
      seedUploads(ME, { entries: [queued("u1", "done")], waitUntil: null });
      await Promise.resolve();
    });
    await press("1 foto sin responder");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/fotos/${stopId(1)}`);
  });

  it("never blocks on uploads of stops that are no longer in the plan", async () => {
    serveWithTrip();
    await show();
    await confirm();
    await act(async () => {
      seedUploads(ME, {
        entries: [queued("u1", "done", stopId(77)), queued("u2", "failed", stopId(77))],
        waitUntil: null,
      });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enviar a revisión" })).toBeEnabled();
    });
  });

  it("what the draft lacks is listed and leads to its step", async () => {
    serve(undefined, draftFixture({ step: 4 }));
    await show();
    await confirm();
    expect(screen.getByRole("button", { name: "Enviar a revisión" })).toBeDisabled();
    await press("resumen");
    expect(mockRouter.dismissTo).toHaveBeenLastCalledWith(
      `/publicar/${PLAN}/detalles?faltan=summary`,
    );
  });

  it("«Enviar a revisión» sends it and goes to the sent screen", async () => {
    const calls = serve();
    await show();
    await confirm();
    await press("Enviar a revisión");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/enviado`);
    });
    expect(mockRouter.dismissAll).toHaveBeenCalled();
    expect(calls.find((c) => c.key === SEND)?.body).toEqual({ confirmed: true });
    expect(calls.find((c) => c.key === `PUT ${BASE}`)?.body).toMatchObject({ step: 4 });
  });

  it("offline, «Enviar a revisión» waits for the connection", async () => {
    serve();
    await show();
    await confirm();
    await setNetwork({ online: false });
    expect(screen.getByRole("button", { name: "Enviar a revisión" })).toBeDisabled();
    expect(screen.getByText("Necesita conexión")).toBeOnTheScreen();
  });

  it("asks for my plans again after sending it", async () => {
    const calls = serve();
    function Below() {
      useMyPlans();
      return <Text>debajo</Text>;
    }
    await renderApp(
      <>
        <Below />
        <ReviewScreen planId={PLAN} />
      </>,
      { signedIn: true },
    );
    await confirm();
    await press("Enviar a revisión");
    await waitFor(() => {
      const keys = calls.map((c) => c.key);
      expect(keys.lastIndexOf("GET /v1/mis-planes")).toBeGreaterThan(keys.indexOf(SEND));
    });
  });

  it("«Guardar como borrador» saves and goes back to my plans", async () => {
    const calls = serve();
    await show();
    await press("Guardar como borrador");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes");
    });
    // Los pasos del asistente no quedan debajo.
    expect(mockRouter.dismissAll).toHaveBeenCalled();
    expect(calls.some((c) => c.key === SEND)).toBe(false);
  });

  it("links the community rules", async () => {
    serve();
    await show();
    await press("Normas de la comunidad");
    expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes/normas");
  });

  it("says what is missing and takes you to the step that fixes it", async () => {
    serve(() =>
      reply(422, {
        error: {
          code: "PLAN_NOT_SUBMITTABLE",
          message: "",
          details: {
            missing: ["summary", "categories", `stop:${stopId(1)}:priceLevel`, "day:2:stops"],
          },
        },
      }),
    );
    await show();
    await confirm();
    await press("Enviar a revisión");
    expect(await screen.findByText("El resumen (mínimo 20 caracteres)")).toBeOnTheScreen();
    expect(screen.getByText("Al menos una categoría")).toBeOnTheScreen();
    expect(screen.getByText("Desayuno en Nishiki: el nivel de precio")).toBeOnTheScreen();
    expect(screen.getByText("El día 2 no tiene paradas")).toBeOnTheScreen();
    await press("Completar los detalles");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(
      `/publicar/${PLAN}/detalles?faltan=summary,categories`,
    );
    await press("Completar las paradas");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/publicar/${PLAN}/paradas`);
  });

  it("when trip photos are gone, drops them and sends again", async () => {
    let sends = 0;
    const gone = stopId(91);
    const draft = complete({
      selection: [
        { stopId: stopId(1), source: { kind: "trip", mediaId: gone }, position: 0, people: "none" },
      ],
    });
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, draft),
      [`PUT ${BASE}`]: () => reply(200, draft),
      ...tripRoutes(),
      [SEND]: () =>
        ++sends === 1
          ? reply(409, {
              error: { code: "PLAN_MEDIA_MISSING", message: "", details: { mediaIds: [gone] } },
            })
          : reply(200, myPlan({ status: "in_review" })),
    });
    await show();
    await confirm();
    await sendWhenReady();
    await press("Quitarlas y publicar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/enviado`);
    });
    const puts = calls.filter((c) => c.key === `PUT ${BASE}`);
    expect(puts.at(-1)?.body).toMatchObject({ selection: [] });
  });

  it("someone who no longer organises the trip is told the new trip photos cannot go, and can drop them and send", async () => {
    const PLAN_PHOTO = "f6c00000-0001-4000-8000-0000000000a1";
    const TRIP_PHOTO = "f6c00000-0001-4000-8000-0000000000a2";
    const draft = complete({
      selection: [
        {
          stopId: stopId(1),
          source: { kind: "plan", mediaId: PLAN_PHOTO },
          position: 0,
          people: "none",
        },
        {
          stopId: stopId(1),
          source: { kind: "trip", mediaId: TRIP_PHOTO },
          position: 1,
          people: "none",
        },
      ],
    });
    let sends = 0;
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, draft),
      [`PUT ${BASE}`]: () => reply(200, draft),
      ...tripRoutes(),
      [SEND]: () =>
        ++sends === 1 ? apiError(403, "FORBIDDEN") : reply(200, myPlan({ status: "in_review" })),
    });
    await show();
    await confirm();
    await sendWhenReady();
    expect(
      await screen.findByText(
        "Ya no organizas el viaje de este plan: no se pueden publicar sus fotos y vídeos nuevos. Las que el plan ya tenía, sí.",
      ),
    ).toBeOnTheScreen();
    await press("Quitar las nuevas y publicar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/enviado`);
    });
    const puts = calls.filter((c) => c.key === `PUT ${BASE}`);
    expect((puts[puts.length - 1]?.body as { selection: unknown[] }).selection).toEqual([
      expect.objectContaining({ source: { kind: "plan", mediaId: PLAN_PHOTO } }),
    ]);
  });

  it("if the trip is gone, it says so (only the new trip photos are a problem)", async () => {
    serve(() => apiError(404, "NOT_FOUND"), complete(), tripRoutes());
    await show();
    await confirm();
    await sendWhenReady();
    expect(
      await screen.findByText(
        "El viaje de este plan ya no existe: no se pueden publicar sus fotos y vídeos nuevos. Las que el plan ya tenía, sí.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Quitar las nuevas y publicar" })).toBeNull();
  });
});

const submit = () => screen.getByRole("button", { name: "Enviar a revisión" });
const FAILED = "No se han podido cargar las fotos del viaje.";
const LOADING = "Cargando las fotos del viaje…";
const never = () => new Promise<Response>(() => undefined);

const seed = async (entries: UploadEntry[]) => {
  await act(async () => {
    seedUploads(ME, { entries, waitUntil: null });
    await Promise.resolve();
  });
};

describe("Publicar 4: sin saber aún las fotos del viaje no se envía", () => {
  it.each([
    ["mis planes", "GET /v1/mis-planes"],
    ["el viaje", `GET /v1/viajes/${TRIP_KYOTO}`],
    ["las fotos por parada", STOP_MEDIA],
  ])("mientras carga %s, con subidas", async (_, route) => {
    serveWithTrip({ [route]: never });
    await show();
    await confirm();
    await seed([queued("u1", "queued")]);
    expect(await screen.findByText(LOADING)).toBeOnTheScreen();
    expect(submit()).toBeDisabled();
  });

  it.each([
    ["mis planes", "GET /v1/mis-planes", () => reply(200, { plans: [myPlan()] })],
    [
      "el viaje",
      `GET /v1/viajes/${TRIP_KYOTO}`,
      () => reply(200, { ...tripSummary(TRIP_KYOTO, "Kioto"), days: [] }),
    ],
    ["las fotos por parada", STOP_MEDIA, () => reply(200, { stops: [] })],
  ])("si falla %s lo dice y deja reintentar", async (_, route, ok) => {
    let fail = true;
    serveWithTrip({ [route]: () => (fail ? apiError(500, "INTERNAL") : ok()) });
    await show();
    await confirm();
    await seed([queued("u1", "queued")]);
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    expect(submit()).toBeDisabled();
    fail = false;
    await press("Reintentar");
    await waitFor(() => {
      expect(screen.queryByText(FAILED)).toBeNull();
    });
  });

  it("con fotos del viaje elegidas y sin subidas tampoco, ni las pinta vacías", async () => {
    const draft = complete({
      selection: [
        { stopId: stopId(1), source: { kind: "trip", mediaId: "t1" }, position: 0, people: "none" },
      ],
    });
    serve(undefined, draft, { ...tripRoutes(), [STOP_MEDIA]: () => apiError(500, "INTERNAL") });
    await show();
    await confirm();
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    expect(submit()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Ver la vista previa completa" })).toBeNull();
  });

  it("sin subidas ni fotos del viaje un fallo no bloquea", async () => {
    serve(undefined, complete(), { "GET /v1/mis-planes": () => apiError(500, "INTERNAL") });
    await show();
    await confirm();
    await waitFor(() => {
      expect(submit()).toBeEnabled();
    });
  });

  it("las subidas fallidas se cuentan aparte y llevan a su parada", async () => {
    serveWithTrip();
    await show();
    await confirm();
    await seed([queued("u1", "failed"), queued("u2", "queued")]);
    expect(await screen.findByRole("button", { name: "1 foto subiendo" })).toBeOnTheScreen();
    await press("1 no se ha podido subir");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/fotos/${stopId(1)}`);
  });
});

/** Todas las direcciones de imagen que hay pintadas. */
function paintedUris(node: unknown, found: string[] = []): string[] {
  if (typeof node === "string" || node === null || typeof node !== "object") return found;
  for (const [key, value] of Object.entries(node)) {
    if (key === "uri" && typeof value === "string") found.push(value);
    else if (key !== "parent") paintedUris(value, found);
  }
  return found;
}

describe("Publicar 4: de dónde salen las fotos de la vista previa", () => {
  const ORIGINAL = "f6c00000-0001-4000-8000-0000000000b1";
  const COPY = "f6c00000-0001-4000-8000-0000000000b2";
  const VIDEO = "f6c00000-0001-4000-8000-0000000000b3";
  const PHOTO = "f6c00000-0001-4000-8000-0000000000b4";
  const LEFT = "f6c00000-0001-4000-8000-0000000000b5";

  const open = async () => {
    const draft = complete({
      selection: [
        {
          stopId: stopId(1),
          source: { kind: "plan", mediaId: COPY },
          position: 0,
          people: "blurred",
        },
        {
          stopId: stopId(1),
          source: { kind: "trip", mediaId: VIDEO },
          position: 1,
          people: "none",
        },
        {
          stopId: stopId(2),
          source: { kind: "trip", mediaId: PHOTO },
          position: 0,
          people: "none",
        },
      ],
      blurredCopies: [{ mediaId: COPY, blurredFrom: ORIGINAL }],
    });
    serve(undefined, draft, {
      ...tripRoutes(),
      [STOP_MEDIA]: () =>
        reply(200, {
          stops: [
            {
              stopId: source,
              photos: [{ id: ORIGINAL }, { id: PHOTO }, { id: LEFT }],
              videos: [{ id: VIDEO, durationSeconds: 24, ready: true }],
            },
          ],
        }),
    });
    await show();
    await screen.findByRole("button", { name: "Ver la vista previa completa" });
    await seed([queued(LEFT, "done")]);
  };

  const check = () => {
    const uris = paintedUris(screen.toJSON());
    const has = (part: string) => uris.some((uri) => uri.includes(part));
    expect(has(`/medios/${COPY}/`)).toBe(true);
    expect(has(ORIGINAL)).toBe(false);
    expect(has(`/videos/${VIDEO}/portada`)).toBe(true);
    expect(has(`/fotos/${VIDEO}`)).toBe(false);
    expect(has(`/fotos/${PHOTO}/`)).toBe(true);
    expect(has(LEFT)).toBe(false);
  };

  it("en la tarjeta: la difuminada es la copia, el vídeo su portada y lo sin responder no está", async () => {
    await open();
    check();
  });

  it("en la ficha completa, igual, y sus fotos no son botones", async () => {
    await open();
    await press("Ver la vista previa completa");
    await screen.findByText("Itinerario");
    check();
    expect(screen.queryAllByRole("imagebutton")).toEqual([]);
  });
});

describe("Enviado a revisión", () => {
  it("names the plan and leads to my plans", async () => {
    installFakeApi({
      "GET /v1/mis-planes": () => reply(200, { plans: [myPlan({ status: "in_review" })] }),
    });
    await renderApp(<SentScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Plan enviado a revisión")).toBeOnTheScreen();
    expect(
      await screen.findByText("Revisaremos «Kioto en 3 días» y te avisaremos del resultado."),
    ).toBeOnTheScreen();
    await press("Ver mis planes");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-planes");
  });
});

describe("Publicar 4: avisos y fotos del viaje que ya no están", () => {
  const GONE = "Las fotos de este viaje ya no están disponibles: la vista previa no las enseña.";
  const withTripPhoto = () =>
    complete({
      selection: [
        {
          stopId: stopId(1),
          source: { kind: "trip", mediaId: "f6c00000-0001-4000-8000-0000000000a2" },
          position: 0,
          people: "none",
        },
      ],
    });

  it("las paradas sin consejo avisan en ocre, no en rojo", async () => {
    serve(undefined, complete(), tripRoutes());
    await show();
    const text = await screen.findByText(/sin consejo/);
    const icon = text.parent?.children[0];
    expect(icon).toHaveStyle({ backgroundColor: colors.warningLight });
  });

  it.each([
    ["el viaje responde 403", `GET /v1/viajes/${TRIP_KYOTO}`, 403],
    ["el viaje responde 404", `GET /v1/viajes/${TRIP_KYOTO}`, 404],
    ["las fotos por parada responden 403", STOP_MEDIA, 403],
    ["las fotos por parada responden 404", STOP_MEDIA, 404],
  ])("si %s, lo dice y deja enviar", async (_, route, status) => {
    serve(undefined, withTripPhoto(), {
      ...tripRoutes(),
      [route]: () => apiError(status, status === 403 ? "FORBIDDEN" : "NOT_FOUND"),
    });
    await show();
    expect(await screen.findByText(GONE)).toBeOnTheScreen();
    await confirm();
    expect(submit()).toBeEnabled();
  });

  it("con el viaje en su sitio no dice nada", async () => {
    serve(undefined, withTripPhoto(), tripRoutes());
    await show();
    await confirm();
    await waitFor(() => {
      expect(submit()).toBeEnabled();
    });
    expect(screen.queryByText(GONE)).toBeNull();
  });
});

describe("Publicar 4: lo de «Solo tú» elegido sin confirmar", () => {
  const SECRET = "f6c00000-0001-4000-8000-0000000000c1";
  const TITLE = "¿Publicar algo de «Solo tú»?";

  function serveSecret(confirmed: boolean) {
    let draft = complete({
      selection: [
        {
          stopId: stopId(1),
          source: { kind: "trip", mediaId: SECRET },
          position: 0,
          people: "none",
          ...(confirmed ? { privateConfirmed: true } : {}),
        },
      ],
    });
    const calls = installFakeApi({
      ...tripRoutes(),
      [STOP_MEDIA]: () =>
        reply(200, {
          stops: [{ stopId: source, photos: [{ id: SECRET, private: true }], videos: [] }],
        }),
      [`GET ${BASE}`]: () => reply(200, draft),
      [`PUT ${BASE}`]: () => {
        draft = { ...draft, ...(calls.at(-1)?.body as Partial<Draft>) };
        return reply(200, draft);
      },
    });
    const lastPut = () =>
      calls.filter((call) => call.key === `PUT ${BASE}`).at(-1)?.body as Draft | undefined;
    return { lastPut };
  }

  it("un borrador de antes con algo de «Solo tú» elegido lo lista en «Te falta», y confirmarlo lo guarda", async () => {
    const { lastPut } = serveSecret(false);
    await show();
    await press("1 de «Solo tú» sin confirmar");
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByText(/lo verá cualquiera/)).toBeOnTheScreen();
    await press("Marcarlo");
    await waitFor(() => {
      expect(lastPut()?.selection[0]).toMatchObject({ privateConfirmed: true });
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "1 de «Solo tú» sin confirmar" })).toBeNull();
    });
  });

  it("«No marcarlo» lo quita de lo elegido", async () => {
    const { lastPut } = serveSecret(false);
    await show();
    await press("1 de «Solo tú» sin confirmar");
    await press("No marcarlo");
    await waitFor(() => {
      expect(lastPut()?.selection).toEqual([]);
    });
  });

  it("ya confirmado no falta nada, y la tarjeta lo enseña con su candado", async () => {
    serveSecret(true);
    await show();
    const card = await screen.findByRole("button", { name: "Ver la vista previa completa" });
    await waitFor(() => {
      expect(within(card).getByText("Solo tú")).toBeOnTheScreen();
    });
    expect(screen.queryByRole("button", { name: "1 de «Solo tú» sin confirmar" })).toBeNull();
  });
});
