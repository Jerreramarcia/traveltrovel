import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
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

/** El viaje del plan, con la parada de la que sale la primera del borrador. */
function serveWithTrip() {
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
    [`GET /v1/viajes/${TRIP_KYOTO}/medios-por-parada`]: () => reply(200, { stops: [] }),
  });
}

const show = () => renderApp(<ReviewScreen planId={PLAN} />, { signedIn: true });

const confirm = async () => {
  await fireEvent.press(await screen.findByRole("checkbox", { name: CHECKBOX }));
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
          details: { missing: ["summary", "tips", `stop:${stopId(1)}:priceLevel`, "day:2:stops"] },
        },
      }),
    );
    await show();
    await confirm();
    await press("Enviar a revisión");
    expect(await screen.findByText("El resumen (mínimo 20 caracteres)")).toBeOnTheScreen();
    expect(screen.getByText("Al menos 3 consejos generales")).toBeOnTheScreen();
    expect(screen.getByText("Desayuno en Nishiki: el nivel de precio")).toBeOnTheScreen();
    expect(screen.getByText("El día 2 no tiene paradas")).toBeOnTheScreen();
    await press("Completar los detalles");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(
      `/publicar/${PLAN}/detalles?faltan=summary,tips`,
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
      [SEND]: () =>
        ++sends === 1
          ? reply(409, {
              error: { code: "PLAN_MEDIA_MISSING", message: "", details: { mediaIds: [gone] } },
            })
          : reply(200, myPlan({ status: "in_review" })),
    });
    await show();
    await confirm();
    await press("Enviar a revisión");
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
      [SEND]: () =>
        ++sends === 1 ? apiError(403, "FORBIDDEN") : reply(200, myPlan({ status: "in_review" })),
    });
    await show();
    await confirm();
    await press("Enviar a revisión");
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
    serve(() => apiError(404, "NOT_FOUND"));
    await show();
    await confirm();
    await press("Enviar a revisión");
    expect(
      await screen.findByText(
        "El viaje de este plan ya no existe: no se pueden publicar sus fotos y vídeos nuevos. Las que el plan ya tenía, sí.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Quitar las nuevas y publicar" })).toBeNull();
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
