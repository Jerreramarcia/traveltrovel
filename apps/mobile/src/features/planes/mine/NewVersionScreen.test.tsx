import { fireEvent, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import type { MyPlan } from "../publish/api";
import { draftFixture, myPlan, PLAN } from "../publish/testing";
import { planDetailFixture, renderApp } from "../testing";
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

const serve = (plan: MyPlan) =>
  installFakeApi({
    ...serveMine(plan),
    [`GET /v1/planes/${PLAN}`]: () => reply(200, planDetailFixture()),
    [`POST /v1/mis-planes/${PLAN}/nueva-version`]: () => reply(201, draftFixture({ version: 2 })),
    [`POST /v1/mis-planes/${PLAN}/ocultar`]: () => reply(200, published({ status: "hidden" })),
    [`POST /v1/mis-planes/${PLAN}/mostrar`]: () => reply(200, published()),
  });

const show = async () => {
  await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
  await screen.findByText("Revisar plan");
};

const WARNING = "La versión publicada sigue a la vista hasta que aprobemos la nueva.";

describe("Revisar plan", () => {
  it("a stop only informs: «Editar paradas» is what starts the new version", async () => {
    const calls = serve(published({ id: PLAN }));
    await show();
    expect(screen.getByText("Kioto en 3 días · versión 1")).toBeTruthy();
    expect(screen.getByText(WARNING)).toBeTruthy();
    await fireEvent.press(await screen.findByText("Café en Baixa · día 1"));
    expect(screen.queryByRole("button", { name: "Café en Baixa, día 1" })).toBeNull();
    expect(calls.some((call) => call.key.endsWith("/nueva-version"))).toBe(false);
    await press("Editar paradas");
    expect(calls.map((call) => call.key)).toContain(`POST /v1/mis-planes/${PLAN}/nueva-version`);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/paradas`);
  });

  it("publishes version 2 through step 4 and edits the details", async () => {
    serve(published({ id: PLAN }));
    await show();
    await press("Publicar versión 2");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/revisar`);
    await press("Editar los detalles");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/detalles`);
    await press("Ver el plan");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${PLAN}`);
  });

  it("goes on with a version already started, without asking for another", async () => {
    const calls = serve(published({ id: PLAN, hasDraftVersion: true, draftStep: 3 }));
    await show();
    await press("Publicar versión 2");
    expect(calls.some((call) => call.key.endsWith("/nueva-version"))).toBe(false);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/revisar`);
  });

  it("cannot edit while the new version is in review", async () => {
    serve(published({ id: PLAN, hasDraftVersion: true }));
    await show();
    expect(
      screen.getByText(
        "La versión 2 está en revisión. La publicada sigue a la vista hasta que la aprobemos.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Publicar versión/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar los detalles" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ocultar" })).toBeTruthy();
  });

  it("hides a published plan and asks the list again", async () => {
    const calls = serve(published({ id: PLAN }));
    await show();
    await press("Ocultar");
    expect(calls.map((call) => call.key)).toContain(`POST /v1/mis-planes/${PLAN}/ocultar`);
    expect(calls.filter((call) => call.key === "GET /v1/mis-planes")).toHaveLength(2);
  });

  it.each([
    [false, "El plan seguirá oculto aunque aprobemos la versión nueva."],
    [true, "La versión 2 está en revisión. El plan seguirá oculto cuando la aprobemos."],
  ])("a hidden plan is not said to stay in sight (in review: %s)", async (inReview, notice) => {
    serve(published({ id: PLAN, status: "hidden", hasDraftVersion: inReview }));
    await show();
    expect(screen.getByText(notice)).toBeTruthy();
    expect(screen.queryByText(/sigue a la vista/)).toBeNull();
  });

  it("shows a hidden plan again", async () => {
    const calls = serve(published({ id: PLAN, status: "hidden" }));
    await show();
    await press("Mostrar");
    expect(calls.map((call) => call.key)).toContain(`POST /v1/mis-planes/${PLAN}/mostrar`);
  });

  it("needs connection for the actions", async () => {
    serve(published({ id: PLAN }));
    await show();
    await setNetwork({ online: false });
    expect(screen.getByRole("button", { name: "Ocultar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicar versión 2" })).toBeDisabled();
  });

  it("a plan in review only waits, and can be deleted", async () => {
    serve(myPlan({ id: PLAN, status: "in_review", draftStep: null }));
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Estamos revisando este plan.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Eliminar plan" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ocultar" })).toBeNull();
  });
});

describe("Un plan retirado", () => {
  const removed = (overrides: Partial<MyPlan> = {}) =>
    published({
      id: PLAN,
      status: "removed",
      removal: { reason: "photos", at: "2026-11-03T12:00:00.000Z" },
      ...overrides,
    });

  it("says why, has no «Mostrar» and offers to send a new version", async () => {
    const calls = serve(removed());
    await show();
    expect(screen.getByText("Lo retiramos por usar fotos que no son tuyas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mostrar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ocultar" })).toBeNull();
    expect(screen.queryByText(WARNING)).toBeNull();
    await press("Ver las normas de la comunidad");
    expect(mockRouter.push).toHaveBeenLastCalledWith("/mis-planes/normas");
    await press("Enviar una versión nueva");
    expect(calls.map((call) => call.key)).toContain(`POST /v1/mis-planes/${PLAN}/nueva-version`);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/revisar`);
  });

  it("with the new version in review it only waits", async () => {
    serve(removed({ hasDraftVersion: true }));
    await show();
    expect(
      screen.getByText(
        "La versión 2 está en revisión. El plan volverá a estar a la vista cuando la aprobemos.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enviar una versión nueva" })).toBeNull();
  });

  it("with its new version rejected it has no «Ocultar» nor says it is still visible", async () => {
    const { rejection } = rejected();
    serve(removed({ hasDraftVersion: true, draftStep: 4, rejection }));
    await renderApp(<PlanStatusScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Lo retiramos por usar fotos que no son tuyas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ocultar" })).toBeNull();
    expect(screen.queryByText(/La versión publicada sigue a la vista/)).toBeNull();
  });
});
