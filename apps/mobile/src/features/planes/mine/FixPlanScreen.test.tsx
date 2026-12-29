import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import type { DraftUpdate } from "../publish/api";
import { draftFixture, PLAN } from "../publish/testing";
import { renderApp, stopId } from "../testing";
import { FixPlanScreen } from "./FixPlanScreen";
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
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

const serve = (plan = rejected()) =>
  installFakeApi({
    ...serveMine(plan),
    [`GET /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, draftFixture()),
    [`PUT /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, draftFixture()),
  });

describe("Corregir plan", () => {
  it("puts the missing price, saves it and resends through step 4", async () => {
    const calls = serve();
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Corregir «Granada en un finde»")).toBeTruthy();
    expect(screen.getByText("Arregla estas 2 cosas y lo volvemos a revisar.")).toBeTruthy();
    expect(screen.getByText("Precios que faltan")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Desayuno en Nishiki: €€" }));
    await press("Reenviar a revisión");
    const put = calls.find((call) => call.key.startsWith("PUT"))?.body as DraftUpdate;
    expect(put.itinerary[0]?.stops[0]).toMatchObject({ id: stopId(1), priceLevel: "€€" });
    expect(put.itinerary[0]?.stops[1]?.priceLevel).toBe("€");
    // La casilla está en el paso 4: aquí no se envía nada.
    expect(calls.some((call) => call.key.endsWith("/enviar"))).toBe(false);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/revisar`);
  });

  it("changes a photo at the stops step", async () => {
    serve();
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Fotos que no parecen tuyas")).toBeTruthy();
    expect(screen.getByText("Cámbiala por una tuya")).toBeTruthy();
    await press("Cambiar Foto 1");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/paradas`);
  });

  it("sends the other reasons to the step that fixes them", async () => {
    serve(
      rejected({
        rejection: {
          reasons: [
            { reason: "personal_data", stopIds: [stopId(3)] },
            { reason: "copied_content" },
          ],
          note: null,
          at: "2026-11-03T12:00:00.000Z",
        },
      }),
    );
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    await press("Corregir Cena en Pontocho");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/paradas`);
    await press("Revisar los textos");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/detalles`);
  });

  it("keeps a way to fix a reason whose stops were removed", async () => {
    serve(
      rejected({
        rejection: {
          reasons: [{ reason: "personal_data", stopIds: [stopId(99)] }],
          note: null,
          at: "2026-11-03T12:00:00.000Z",
        },
      }),
    );
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    await press("Revisar los textos");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/detalles`);
  });

  it("does not open a second step while saving", async () => {
    let answer: (response: Response) => void = () => undefined;
    const calls = installFakeApi({
      ...serveMine(rejected()),
      [`GET /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, draftFixture()),
      [`PUT /v1/mis-planes/${PLAN}/borrador`]: () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("radio", { name: "Desayuno en Nishiki: €€" }));
    await press("Cambiar Foto 1");
    await press("Cambiar Foto 1");
    await act(async () => {
      answer(reply(200, draftFixture()));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalled();
    });
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(calls.filter((call) => call.key.startsWith("PUT"))).toHaveLength(1);
  });

  it("lets me try again when saving throws", async () => {
    serve();
    const { client } = await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("radio", { name: "Desayuno en Nishiki: €€" }));
    jest.spyOn(client, "setQueryData").mockImplementationOnce(() => {
      throw new Error("disco lleno");
    });
    await press("Cambiar Foto 1");
    expect(await screen.findByText("No se ha podido guardar. Vuelve a intentarlo.")).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await press("Cambiar Foto 1");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/paradas`);
    });
  });

  it("has nothing to fix once resent", async () => {
    serve(rejected({ rejection: null, status: "in_review" }));
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("No hay nada que corregir")).toBeTruthy();
    await press("Ver mis planes");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-planes");
  });

  it("opens the album of the stop when the rejected photo is in the selection", async () => {
    const plan = rejected();
    const mediaId = plan.rejection?.reasons.flatMap((r) => r.mediaIds ?? [])[0] ?? "";
    installFakeApi({
      ...serveMine(plan),
      [`GET /v1/mis-planes/${PLAN}/borrador`]: () =>
        reply(
          200,
          draftFixture({
            selection: [
              {
                stopId: stopId(3),
                source: { kind: "plan", mediaId },
                position: 0,
                people: "blurred",
              },
            ],
          }),
        ),
    });
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    await press("Cambiar Foto 1");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/parada/${stopId(3)}`);
  });

  it("opens the album of the stop a photo reason names", async () => {
    serve(
      rejected({
        rejection: {
          reasons: [{ reason: "photos_not_own", stopIds: [stopId(2)] }],
          note: null,
          at: "2026-11-03T12:00:00.000Z",
        },
      }),
    );
    await renderApp(<FixPlanScreen planId={PLAN} />, { signedIn: true });
    await press("Corregir Santuario Yasaka");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/parada/${stopId(2)}`);
  });
});
