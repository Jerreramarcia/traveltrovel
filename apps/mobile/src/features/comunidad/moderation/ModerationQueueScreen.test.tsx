import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { LIST_ID, moderationItemFixture, PLAN_ID, renderApp } from "../testing";
import { ModerationQueueScreen } from "./ModerationQueueScreen";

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

describe("ModerationQueueScreen", () => {
  it("lists each reported thing with its preview, how many reports and their reasons", async () => {
    installFakeApi({
      [QUEUE]: () =>
        reply(200, {
          items: [
            moderationItemFixture({
              count: 3,
              reasons: [
                { reason: "spam", count: 2 },
                { reason: "other", count: 1 },
              ],
            }),
            moderationItemFixture({
              targetKey: `list:${LIST_ID}`,
              targetType: "list",
              targetId: LIST_ID,
              planId: null,
              preview: "Roma en tres cafés",
              count: 1,
              reasons: [{ reason: "offensive", count: 1 }],
            }),
          ],
          nextCursor: null,
        }),
    });
    await renderApp(<ModerationQueueScreen />, { signedIn: true });
    expect(await screen.findByRole("header", { name: "Denuncias" })).toBeTruthy();
    expect(screen.getByText("Los horarios están clavados.")).toBeTruthy();
    expect(screen.getByText("Reseña · 3 denuncias")).toBeTruthy();
    expect(screen.getByText("Spam o publicidad (2) · Otro motivo (1)")).toBeTruthy();
    expect(screen.getByText("Lista · 1 denuncia")).toBeTruthy();
    expect(screen.getByText("Contenido ofensivo (1)")).toBeTruthy();
    // Nunca quién denunció.
    expect(screen.queryByText(/Ana|Tom/)).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Revisar Roma en tres cafés" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/revision/denuncias/${encodeURIComponent(`list:${LIST_ID}`)}`,
    );
  });

  it("with nothing open it says so", async () => {
    installFakeApi({ [QUEUE]: () => reply(200, { items: [], nextCursor: null }) });
    await renderApp(<ModerationQueueScreen />, { signedIn: true });
    expect(await screen.findByText("No hay denuncias por revisar.")).toBeTruthy();
  });

  it("asks for the next page with «Ver más»", async () => {
    const calls = installFakeApi({
      [QUEUE]: () => {
        const cursor = new URLSearchParams(calls.at(-1)?.search ?? "").get("cursor");
        return cursor === null
          ? reply(200, { items: [moderationItemFixture()], nextCursor: "c1" })
          : reply(200, {
              items: [
                moderationItemFixture({
                  targetKey: `plan:${PLAN_ID}`,
                  targetType: "plan",
                  targetId: PLAN_ID,
                  preview: "Kioto en 3 días",
                }),
              ],
              nextCursor: null,
            });
      },
    });
    await renderApp(<ModerationQueueScreen />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Ver más" }));
    expect(await screen.findByText("Kioto en 3 días")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Ver más" })).toBeNull();
    });
  });

  it("to someone who is not a reviewer it does not exist (404)", async () => {
    installFakeApi({
      [QUEUE]: () => reply(404, { error: { code: "NOT_FOUND", message: "", details: null } }),
    });
    await renderApp(<ModerationQueueScreen />, { signedIn: true });
    expect(await screen.findByText("Esta página no existe")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ir a Perfil" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/perfil");
  });
});
