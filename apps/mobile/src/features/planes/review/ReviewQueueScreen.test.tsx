import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { resetDisk, setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import { planId, renderApp } from "../testing";
import { ReviewQueueScreen } from "./ReviewQueueScreen";
import { queued } from "./testing";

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

const QUEUE = "GET /v1/revision/planes";

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

describe("ReviewQueueScreen", () => {
  it("la cola va del más antiguo al más nuevo, y cada plan se abre", async () => {
    installFakeApi({
      [QUEUE]: () =>
        reply(200, {
          plans: [
            queued(2, { title: "El primero que llegó" }),
            queued(1, { title: "El segundo", publishedVersion: 1, status: "published" }),
          ],
        }),
    });
    await renderApp(<ReviewQueueScreen />, { signedIn: true });
    await screen.findByText("El primero que llegó");
    const rows = screen.getAllByRole("button", { name: /^Revisar «/ });
    expect(rows.map((row) => row.props["accessibilityLabel"] as string)).toEqual([
      "Revisar «El primero que llegó»",
      "Revisar «El segundo»",
    ]);
    // La versión nueva de uno ya publicado se distingue.
    expect(screen.getByText("Versión nueva")).toBeTruthy();
    await fireEvent.press(rows[0] as ReturnType<typeof screen.getByRole>);
    expect(mockRouter.push).toHaveBeenCalledWith(`/revision/${planId(2)}`);
  });

  it("sin planes, lo dice", async () => {
    installFakeApi({ [QUEUE]: () => reply(200, { plans: [] }) });
    await renderApp(<ReviewQueueScreen />, { signedIn: true });
    expect(await screen.findByText("No hay planes por revisar.")).toBeTruthy();
  });

  it("a quien no revisa no le enseña nada", async () => {
    installFakeApi({ [QUEUE]: () => apiError(404, "NOT_FOUND") });
    await renderApp(<ReviewQueueScreen />, { signedIn: true });
    expect(await screen.findByText("Esta página no existe")).toBeTruthy();
  });
});
