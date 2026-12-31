import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import {
  LIST_ID,
  moderationItemFixture,
  PLAN_ID,
  planReply,
  renderApp,
  reviewId,
} from "../testing";
import { ModerationItemScreen } from "./ModerationItemScreen";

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
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const QUEUE = "GET /v1/revision/denuncias";
const REVIEW_KEY = `review:${reviewId(1)}`;
const PLAN_KEY = `plan:${PLAN_ID}`;
const planItem = moderationItemFixture({
  targetKey: PLAN_KEY,
  targetType: "plan",
  targetId: PLAN_ID,
  preview: "Kioto en 3 días",
  reasons: [{ reason: "not_own_photos", count: 2 }],
  texts: ["Las fotos son de un blog"],
});

function serve(overrides: Record<string, () => Response> = {}) {
  return installFakeApi({
    [QUEUE]: () =>
      reply(200, {
        items: [
          moderationItemFixture({ texts: ["Es publicidad de un hotel", "Copia otra reseña"] }),
          planItem,
        ],
        nextCursor: null,
      }),
    [`GET /v1/planes/${PLAN_ID}`]: () => reply(200, planReply({ verified: true })),
    [`POST /v1/revision/denuncias/${encodeURIComponent(REVIEW_KEY)}`]: () => reply(204),
    [`POST /v1/revision/denuncias/${encodeURIComponent(PLAN_KEY)}`]: () => reply(204),
    ...overrides,
  });
}

const body = (calls: ReturnType<typeof serve>, key: string) =>
  calls.find((call) => call.key === `POST /v1/revision/denuncias/${encodeURIComponent(key)}`)?.body;

describe("ModerationItemScreen", () => {
  it("shows the reports with their reasons and texts, and «Ver en su sitio» opens the reviews", async () => {
    serve();
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    expect(await screen.findByText("Los horarios están clavados.")).toBeTruthy();
    expect(screen.getByText("Reseña · 2 denuncias")).toBeTruthy();
    expect(screen.getByText("Spam o publicidad (2)")).toBeTruthy();
    expect(screen.getByText("Es publicidad de un hotel")).toBeTruthy();
    expect(screen.getByText("Copia otra reseña")).toBeTruthy();
    // Una reseña no tiene insignia.
    expect(screen.queryByRole("button", { name: "Quitar la insignia" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Ver en su sitio" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN_ID}/resenas`);
  });

  it("«Ocultar» is off until a rule is chosen, and then hides with it", async () => {
    const calls = serve();
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    const hide = await screen.findByRole("button", { name: "Ocultar" });
    expect(hide).toBeDisabled();
    expect(screen.getAllByText("Elige la norma que incumple")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("radio", { name: /^Sin datos personales/ }));
    expect(screen.getByRole("button", { name: "Ocultar" })).toBeEnabled();
    await fireEvent.press(screen.getByRole("button", { name: "Ocultar" }));
    await waitFor(() => {
      expect(body(calls, REVIEW_KEY)).toEqual({ action: "hide", reason: "personal" });
    });
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision/denuncias");
  });

  it("«Descartar» needs no rule", async () => {
    const calls = serve();
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => {
      expect(body(calls, REVIEW_KEY)).toEqual({ action: "dismiss" });
    });
  });

  it("a verified plan can lose its badge, with a rule too", async () => {
    const calls = serve();
    await renderApp(<ModerationItemScreen targetKey={PLAN_KEY} />, { signedIn: true });
    const revoke = await screen.findByRole("button", { name: "Quitar la insignia" });
    expect(revoke).toBeDisabled();
    // Las dos acciones dicen por qué están apagadas.
    expect(screen.getAllByText("Elige la norma que incumple")).toHaveLength(2);
    expect(screen.getByText("Fotos que no son suyas (2)")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: /^Fotos propias/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Quitar la insignia" }));
    await waitFor(() => {
      expect(body(calls, PLAN_KEY)).toEqual({ action: "revoke_badge", reason: "photos" });
    });
  });

  it("a plan without the badge has no «Quitar la insignia»", async () => {
    serve({ [`GET /v1/planes/${PLAN_ID}`]: () => reply(200, planReply({ verified: false })) });
    await renderApp(<ModerationItemScreen targetKey={PLAN_KEY} />, { signedIn: true });
    await screen.findByText("Kioto en 3 días");
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Quitar la insignia" })).toBeNull();
    });
    await fireEvent.press(screen.getByRole("button", { name: "Ver en su sitio" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN_ID}`);
  });

  it("already decided by someone else it says so", async () => {
    serve({
      [`POST /v1/revision/denuncias/${encodeURIComponent(REVIEW_KEY)}`]: () =>
        reply(404, { error: { code: "NOT_FOUND", message: "", details: null } }),
    });
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Descartar" }));
    expect(await screen.findByText("Otra persona ya lo ha decidido.")).toBeTruthy();
  });

  it("a thing no longer in the queue says it was decided", async () => {
    serve();
    await renderApp(<ModerationItemScreen targetKey={`list:${LIST_ID}`} />, { signedIn: true });
    expect(await screen.findByText("Ya se ha decidido")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver a la bandeja" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision/denuncias");
  });

  it("deciding toasts and leaves before the queue refetch can say «Ya se ha decidido»", async () => {
    let served = 0;
    serve({
      [QUEUE]: () =>
        reply(200, { items: served++ === 0 ? [moderationItemFixture()] : [], nextCursor: null }),
    });
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision/denuncias");
    });
    await waitFor(() => {
      expect(served).toBe(2);
    });
    expect(screen.queryByText("Ya se ha decidido")).toBeNull();
    expect(screen.getByText("Los horarios están clavados.")).toBeTruthy();
  });

  it("someone who is not a reviewer gets «Esta página no existe»", async () => {
    serve({
      [QUEUE]: () => reply(404, { error: { code: "NOT_FOUND", message: "", details: null } }),
    });
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    expect(await screen.findByText("Esta página no existe")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Ir a Perfil" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/perfil");
  });

  it("a later page that fails stops the search and offers a retry that asks once", async () => {
    let served = 0;
    const calls = serve({
      [QUEUE]: () =>
        served++ === 0
          ? reply(200, { items: [planItem], nextCursor: "c2" })
          : reply(500, { error: { code: "INTERNAL", message: "", details: null } }),
    });
    const pages = () =>
      calls.filter((call) => call.key === QUEUE && call.search.includes("cursor=c2"));
    await renderApp(<ModerationItemScreen targetKey={REVIEW_KEY} />, { signedIn: true });
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
    expect(pages()).toHaveLength(1);
    await fireEvent.press(retry);
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
    expect(pages()).toHaveLength(2);
  });
});
