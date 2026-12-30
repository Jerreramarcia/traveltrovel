import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { kvStore } from "../../sinconexion";
import type { Draft, DraftUpdate, MyPlan } from "../publish/api";
import { draftFixture, PLAN } from "../publish/testing";
import { renderApp, stopId } from "../testing";
import { FixPlanScreen } from "./FixPlanScreen";
import { photoFixHref } from "./state";
import { rejected, serveMine } from "./testing";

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
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePreventRemove: () => jest.fn(),
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  await Promise.all((await kvStore.getAllKeys()).map((key) => kvStore.removeItem(key)));
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

const at = "2026-11-03T12:00:00.000Z";
const rejectedFor = (
  reasons: NonNullable<MyPlan["rejection"]>["reasons"],
  note: string | null = null,
) => rejected({ rejection: { reasons, note, at } });

const prices = () => rejectedFor([{ reason: "missing_prices", stopIds: [stopId(1), stopId(2)] }]);

/** Un borrador al que no le falta nada para enviarse. */
const complete = (): Draft => {
  const draft = draftFixture();
  return {
    ...draft,
    details: {
      ...draft.details,
      summary: "Tres días tranquilos por Kioto y sus barrios.",
      categories: ["cultura"],
      tips: ["Uno", "Dos", "Tres"],
    },
    itinerary: draft.itinerary.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => ({ ...stop, priceLevel: "€" as const })),
    })),
  };
};

const serve = (plan = prices(), draft: Draft = draftFixture(), extra = {}) => {
  let stored = draft;
  const calls: ReturnType<typeof installFakeApi> = installFakeApi({
    ...serveMine(plan),
    [`GET /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, stored),
    [`PUT /v1/mis-planes/${PLAN}/borrador`]: () => {
      stored = { ...stored, ...(calls.at(-1)?.body as Partial<Draft>) };
      return reply(200, stored);
    },
    [`POST /v1/mis-planes/${PLAN}/enviar`]: () => reply(200, plan),
    ...extra,
  });
  return calls;
};

const show = async () => {
  const view = await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
  await screen.findByText("Corregir «Granada en un finde»");
  return view;
};

const send = () => screen.getByRole("button", { name: "Enviar a revisión" });
const CHECKBOX = /Confirmo que he estado/;

describe("Corregir plan", () => {
  it("shows the reviewer note and one point per stop", async () => {
    serve(
      rejectedFor(
        [{ reason: "missing_prices", stopIds: [stopId(1), stopId(2)] }],
        "Faltan precios.",
      ),
    );
    await show();
    expect(screen.getByText("Nota del revisor")).toBeTruthy();
    expect(screen.getByText("Faltan precios.")).toBeTruthy();
    expect(screen.getByText("0 de 2 puntos hechos")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Falta un precio, Día 1 · Desayuno en Nishiki" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Falta un precio, Día 1 · Santuario Yasaka" }),
    ).toBeTruthy();
  });

  it("opens the stop, saves it and marks the point done", async () => {
    const calls = serve();
    await show();
    await press("Falta un precio, Día 1 · Desayuno en Nishiki");
    expect(screen.getByTestId("stop-editor")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "€€" }));
    await press("Guardar parada");
    expect(await screen.findByText("1 de 2 puntos hechos")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Falta un precio, Día 1 · Desayuno en Nishiki, hecho" }),
    ).toBeTruthy();
    expect(screen.queryByTestId("stop-editor")).toBeNull();
    const put = calls.find((call) => call.key.startsWith("PUT"))?.body as DraftUpdate;
    expect(put.itinerary[0]?.stops[0]).toMatchObject({ id: stopId(1), priceLevel: "€€" });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("does not mark a point whose save failed, and lets me retry", async () => {
    serve(prices(), draftFixture(), {
      [`PUT /v1/mis-planes/${PLAN}/borrador`]: () => reply(500, {}),
    });
    await show();
    await press("Falta un precio, Día 1 · Desayuno en Nishiki");
    await fireEvent.press(screen.getByRole("radio", { name: "€€" }));
    await press("Guardar parada");
    expect(await screen.findByRole("button", { name: "Sin guardar · Reintentar" })).toBeTruthy();
    expect(screen.getByText("0 de 2 puntos hechos")).toBeTruthy();
  });

  it("does not reopen a stop while its save is on the way, so nothing is reverted", async () => {
    const plan = rejectedFor([
      { reason: "missing_prices", stopIds: [stopId(1)] },
      { reason: "personal_data", stopIds: [stopId(1)] },
    ]);
    let stored = draftFixture();
    let answer: () => void = () => undefined;
    const calls: ReturnType<typeof installFakeApi> = serve(plan, draftFixture(), {
      [`GET /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, stored),
      [`PUT /v1/mis-planes/${PLAN}/borrador`]: () =>
        new Promise<Response>((resolve) => {
          stored = { ...stored, ...(calls.at(-1)?.body as Partial<Draft>) };
          answer = () => {
            resolve(reply(200, stored));
          };
        }),
    });
    await show();
    const second = "Datos personales, Día 1 · Desayuno en Nishiki";
    await press("Falta un precio, Día 1 · Desayuno en Nishiki");
    await fireEvent.press(screen.getByRole("radio", { name: "€€" }));
    await press("Guardar parada");
    expect(screen.getByRole("button", { name: second })).toBeDisabled();
    await press(second);
    expect(screen.queryByTestId("stop-editor")).toBeNull();
    await press("Editar paradas");
    expect(mockRouter.push).not.toHaveBeenCalled();
    await act(async () => {
      answer();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: second })).toBeEnabled();
    });
    await press(second);
    expect(screen.getByRole("radio", { name: "€€" })).toBeChecked();
  });

  it("marks the point and drops the error when «Reintentar» gets the save through", async () => {
    let fail = true;
    let stored = draftFixture();
    const calls: ReturnType<typeof installFakeApi> = serve(prices(), draftFixture(), {
      [`GET /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, stored),
      [`PUT /v1/mis-planes/${PLAN}/borrador`]: () => {
        if (fail) return reply(500, {});
        stored = { ...stored, ...(calls.at(-1)?.body as Partial<Draft>) };
        return reply(200, stored);
      },
    });
    await show();
    await press("Falta un precio, Día 1 · Desayuno en Nishiki");
    await fireEvent.press(screen.getByRole("radio", { name: "€€" }));
    await press("Guardar parada");
    const failed = "No se ha podido guardar. Vuelve a intentarlo.";
    expect(await screen.findByText(failed)).toBeTruthy();
    fail = false;
    await press("Sin guardar · Reintentar");
    expect(await screen.findByText("1 de 2 puntos hechos")).toBeTruthy();
    expect(screen.queryByText(failed)).toBeNull();
  });

  it("marks «other» with its checkbox", async () => {
    serve(rejectedFor([{ reason: "other" }]));
    await show();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Lo he revisado: Otra cosa" }));
    expect(await screen.findByText("1 de 1 puntos hechos")).toBeTruthy();
  });

  it("opens the details for a general reason and marks it once they change", async () => {
    serve(rejectedFor([{ reason: "copied_content" }]));
    const { client } = await show();
    await press("Contenido copiado, Detalles del plan");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/detalles?volver=corregir`);
    expect(screen.getByText("0 de 1 puntos hechos")).toBeTruthy();
    await act(async () => {
      client.setQueriesData<Draft>(
        { predicate: (query) => query.queryKey[2] === "borrador" },
        (draft) => draft && { ...draft, details: { ...draft.details, summary: "Otro resumen." } },
      );
      await Promise.resolve();
    });
    expect(await screen.findByText("1 de 1 puntos hechos")).toBeTruthy();
  });

  it("opens the album of the stop of a rejected photo", async () => {
    const mediaId = "f6c00000-0001-4000-8000-000000000003";
    serve(
      rejectedFor([
        { reason: "photos_not_own", mediaIds: [mediaId], media: [{ mediaId, stopId: stopId(3) }] },
      ]),
    );
    await show();
    await press("Foto que no parece tuya, Día 2 · Cena en Pontocho, foto 1");
    expect(mockRouter.push).toHaveBeenLastCalledWith(photoFixHref(PLAN, stopId(3)));
  });

  it("keeps «Enviar a revisión» on with a point not done if the server lacks nothing", async () => {
    const calls = serve(prices(), complete());
    await show();
    expect(send()).toBeDisabled();
    expect(screen.getByText("Te falta: marcar la casilla")).toBeTruthy();
    await fireEvent.press(screen.getByRole("checkbox", { name: CHECKBOX }));
    expect(screen.getByText("0 de 2 puntos hechos")).toBeTruthy();
    expect(send()).toBeEnabled();
    await fireEvent.press(send());
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/enviado`);
    });
    expect(calls.map((call) => call.key)).toContain(`POST /v1/mis-planes/${PLAN}/enviar`);
    expect(mockRouter.dismissAll).toHaveBeenCalled();
  });

  it("is blocked by what the server would reject, and each lack opens its place", async () => {
    const draft = complete();
    const unpriced = draft.itinerary.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => ({ ...stop, priceLevel: null })),
    }));
    serve(prices(), { ...draft, itinerary: unpriced });
    await show();
    await fireEvent.press(screen.getByRole("checkbox", { name: CHECKBOX }));
    expect(send()).toBeDisabled();
    await press("precio en 3 paradas");
    expect(screen.getByTestId("stop-editor")).toBeTruthy();
  });

  it("says what the server still lacks", async () => {
    serve(prices(), complete(), {
      [`POST /v1/mis-planes/${PLAN}/enviar`]: () =>
        reply(422, {
          error: {
            code: "PLAN_NOT_SUBMITTABLE",
            message: "x",
            details: { missing: ["day:2:stops"] },
          },
        }),
    });
    await show();
    await fireEvent.press(screen.getByRole("checkbox", { name: CHECKBOX }));
    await fireEvent.press(send());
    expect(await screen.findByText("El día 2 no tiene paradas")).toBeTruthy();
  });

  it("goes to all the stops with «Editar paradas»", async () => {
    serve();
    await show();
    await press("Editar paradas");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/paradas`);
  });

  it("has nothing to fix once resent", async () => {
    serve(rejected({ rejection: null, status: "in_review" }));
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("No hay nada que corregir")).toBeTruthy();
    await press("Ver mis planes");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-planes");
  });
});
