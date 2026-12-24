import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { planKey } from "../planes";
import { PlanSavedScreen } from "./PlanSavedScreen";
import { placeFixture, planDetailFixture, planId, renderApp, stopId } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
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

const OWNER = "5b0f2a0e-0000-4000-8000-000000000001";
const plan = planDetailFixture();

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await setNetwork({ online: true });
});

describe("PlanSavedScreen", () => {
  it("saves the plan and shows «Plan guardado» with its two actions", async () => {
    const calls = installFakeApi({
      [`PUT /v1/guardados/planes/${planId(1)}`]: () => reply(204),
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, { ...plan, saved: true }),
    });
    await renderApp(<PlanSavedScreen planId={planId(1)} stopId={undefined} />, { signedIn: true });
    expect(await screen.findByText("Plan guardado")).toBeTruthy();
    expect(
      screen.getByText(
        "«Lisboa a pie, 1 día» ya está en Mis planes. Puedes usarlo sin conexión cuando quieras.",
      ),
    ).toBeTruthy();
    expect(calls.map((call) => call.key)).toContain(`PUT /v1/guardados/planes/${planId(1)}`);

    await fireEvent.press(screen.getByRole("button", { name: "Ver en Mis planes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados");
    await fireEvent.press(screen.getByRole("button", { name: "Seguir explorando" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
  });

  it("marks the plan as saved in the plans cache", async () => {
    let saved = false;
    installFakeApi({
      [`PUT /v1/guardados/planes/${planId(1)}`]: () => {
        saved = true;
        return reply(204);
      },
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, { ...plan, saved }),
    });
    const { client } = await renderApp(<PlanSavedScreen planId={planId(1)} stopId={undefined} />, {
      signedIn: true,
    });
    await screen.findByText("Plan guardado");
    await waitFor(() => {
      expect(client.getQueryData<{ saved: boolean }>(planKey(OWNER, planId(1)))?.saved).toBe(true);
    });
  });

  it("with a stop it saves the place and says so", async () => {
    const calls = installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan),
      "POST /v1/guardados/lugares": () =>
        reply(201, placeFixture(1, { name: "Miradouro da Graça", planId: planId(1) })),
    });
    await renderApp(<PlanSavedScreen planId={planId(1)} stopId={stopId(2)} />, {
      signedIn: true,
    });
    expect(await screen.findByText("Lugar guardado")).toBeTruthy();
    expect(screen.getByText("«Miradouro da Graça» ya está en tus lugares guardados.")).toBeTruthy();
    expect(calls.find((call) => call.key === "POST /v1/guardados/lugares")?.body).toEqual({
      planId: planId(1),
      stopId: stopId(2),
    });
    await fireEvent.press(screen.getByRole("button", { name: "Ver en Guardados" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=lugares");
  });

  it("when saving fails it says so and retries", async () => {
    let attempts = 0;
    installFakeApi({
      [`PUT /v1/guardados/planes/${planId(1)}`]: () =>
        ++attempts === 1 ? reply(500, { error: { code: "INTERNAL", message: "" } }) : reply(204),
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan),
    });
    await renderApp(<PlanSavedScreen planId={planId(1)} stopId={undefined} />, { signedIn: true });
    expect(await screen.findByText("No hemos podido guardarlo")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Plan guardado")).toBeTruthy();
  });

  it("does not wait for the plan's page: if it never arrives it says «este plan»", async () => {
    installFakeApi({
      [`PUT /v1/guardados/planes/${planId(1)}`]: () => reply(204),
      [`GET /v1/planes/${planId(1)}`]: () =>
        reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<PlanSavedScreen planId={planId(1)} stopId={undefined} />, { signedIn: true });
    expect(await screen.findByText("Plan guardado")).toBeTruthy();
    expect(screen.getByText(/«Este plan» ya está en Mis planes/)).toBeTruthy();
  });

  it("a plan that is gone (404) says so", async () => {
    installFakeApi({
      [`PUT /v1/guardados/planes/${planId(1)}`]: () =>
        reply(404, { error: { code: "NOT_FOUND", message: "" } }),
    });
    await renderApp(<PlanSavedScreen planId={planId(1)} stopId={undefined} />, { signedIn: true });
    expect(await screen.findByText("Este plan ya no está")).toBeTruthy();
  });
});
