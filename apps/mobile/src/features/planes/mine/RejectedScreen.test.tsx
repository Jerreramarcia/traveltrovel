import { fireEvent, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { draftFixture, PLAN } from "../publish/testing";
import { mediaId, renderApp, stopId } from "../testing";
import { PlanStatusScreen } from "./PlanStatusScreen";
import { published, rejected, serveMine } from "./testing";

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

const draft = () => ({
  [`GET /v1/mis-planes/${PLAN}/borrador`]: () => reply(200, draftFixture()),
});

describe("Plan rechazado", () => {
  it("shows the reasons with their stops and photos, the note and what to do", async () => {
    installFakeApi({ ...serveMine(rejected()), ...draft() });
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Qué hay que corregir")).toBeTruthy();
    expect(screen.getByText("Faltan precios")).toBeTruthy();
    expect(await screen.findByText("Desayuno en Nishiki")).toBeTruthy();
    expect(screen.getByText("Hay 1 foto que no parece tuya.")).toBeTruthy();
    expect(screen.getByLabelText("Foto 1")).toBeTruthy();
    expect(screen.getByText("La entrada cuesta dinero.")).toBeTruthy();
    expect(screen.getByText("Revisado el 3 nov")).toBeTruthy();
    expect(screen.queryByText(/venta|reseña/i)).toBeNull();
    await press("Ver las normas de la comunidad");
    expect(mockRouter.push).toHaveBeenLastCalledWith("/mis-planes/normas");
    await press("Corregir y reenviar");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/mis-planes/${PLAN}/corregir`);
  });

  it("says which stop each marked photo belongs to", async () => {
    const base = rejected();
    installFakeApi({
      ...serveMine(
        rejected({
          rejection: {
            reasons: [
              {
                reason: "photos_not_own",
                mediaIds: [mediaId(3), mediaId(4)],
                media: [
                  { mediaId: mediaId(3), stopId: stopId(1) },
                  { mediaId: mediaId(4), stopId: null },
                ],
              },
            ],
            note: base.rejection?.note ?? null,
            at: "2026-11-03T12:00:00.000Z",
          },
        }),
      ),
      ...draft(),
    });
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Desayuno en Nishiki")).toBeTruthy();
    expect(screen.getAllByText("Desayuno en Nishiki")).toHaveLength(1);
    expect(screen.getByLabelText("Foto 1, Desayuno en Nishiki")).toBeTruthy();
    expect(screen.getByLabelText("Foto 2")).toBeTruthy();
  });

  it("deletes a plan that was never published and goes back to the list", async () => {
    const calls = installFakeApi({
      ...serveMine(rejected()),
      ...draft(),
      [`DELETE /v1/mis-planes/${PLAN}`]: () => reply(204),
    });
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    await press("Eliminar plan");
    await press("Eliminar");
    expect(calls.map((call) => call.key)).toContain(`DELETE /v1/mis-planes/${PLAN}`);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-planes");
  });

  it("a rejected new version keeps the published one in sight and cannot be deleted", async () => {
    installFakeApi({
      ...serveMine(published({ rejection: rejected().rejection, hasDraftVersion: true })),
      ...draft(),
    });
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText(/La versión publicada sigue a la vista/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Eliminar plan" })).toBeNull();
  });

  it("a published plan with a rejected new version can still be hidden", async () => {
    const calls = installFakeApi({
      ...serveMine(published({ rejection: rejected().rejection, hasDraftVersion: true })),
      ...draft(),
      [`POST /v1/mis-planes/${PLAN}/ocultar`]: () => reply(200, published({ status: "hidden" })),
    });
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    await press("Ocultar");
    expect(calls.map((call) => call.key)).toContain(`POST /v1/mis-planes/${PLAN}/ocultar`);
  });

  it("says so when the plan is not mine", async () => {
    installFakeApi(serveMine());
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Este plan no está disponible")).toBeTruthy();
  });
});
