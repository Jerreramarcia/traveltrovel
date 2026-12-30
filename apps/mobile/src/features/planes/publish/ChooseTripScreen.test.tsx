import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import { renderApp } from "../testing";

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
import { ChooseTripScreen } from "./ChooseTripScreen";
import { draftFixture, myPlan, PLAN, TRIP_KYOTO, TRIP_LISBOA, tripSummary } from "./testing";

const EXTRA = "b1000000-0000-4000-8000-00000000000c";
const OTHER = "b1000000-0000-4000-8000-00000000000d";

function serve(plans: unknown[] = [], extra: Parameters<typeof installFakeApi>[0] = {}) {
  return installFakeApi({
    "GET /v1/viajes": () =>
      reply(200, {
        trips: [
          tripSummary(TRIP_KYOTO, "Kioto"),
          tripSummary(TRIP_LISBOA, "Lisboa"),
          tripSummary(EXTRA, "Oporto", { stopCount: 0 }),
          tripSummary(OTHER, "Roma", { myRole: "traveler" }),
        ],
      }),
    "GET /v1/mis-planes": () => reply(200, { plans }),
    ...extra,
  });
}

const show = () => renderApp(<ChooseTripScreen />, { signedIn: true });

describe("Publicar 1: elegir viaje", () => {
  it("lists only the trips I organise that have stops", async () => {
    serve();
    await show();
    expect(await screen.findByRole("radio", { name: /^Kioto/ })).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: /^Lisboa/ })).toBeOnTheScreen();
    expect(screen.queryByRole("radio", { name: /^Oporto/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /^Roma/ })).toBeNull();
  });

  it("does not paint the tax data notice and keeps the privacy line", async () => {
    serve();
    await show();
    expect(
      await screen.findByText(
        "Nunca publicamos localizadores ni datos personales de tus reservas.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/datos fiscales/)).toBeNull();
    expect(screen.queryByText(/Reservas de la cartera/)).toBeNull();
  });

  it("creates the draft of the chosen trip and goes to its details", async () => {
    const calls = serve([], {
      "POST /v1/mis-planes": () => reply(201, draftFixture({ step: 1 })),
    });
    await show();
    await fireEvent.press(await screen.findByRole("radio", { name: /^Lisboa/ }));
    await press("Continuar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/detalles`);
    });
    expect(calls.find((c) => c.key === "POST /v1/mis-planes")?.body).toEqual({
      tripId: TRIP_LISBOA,
    });
  });

  it("a trip with a draft says «Editar el plan» and resumes it where it was left", async () => {
    const calls = serve([myPlan({ draftStep: 3 })]);
    await show();
    await fireEvent.press(await screen.findByRole("radio", { name: /^Kioto.*Editar el plan/ }));
    await press("Editar el plan");
    expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/paradas`);
    expect(calls.some((c) => c.key === "POST /v1/mis-planes")).toBe(false);
  });

  it("editing a published plan starts its next version", async () => {
    serve([myPlan({ status: "published", publishedVersion: 1, draftStep: null })], {
      [`POST /v1/mis-planes/${PLAN}/nueva-version`]: () => reply(201, draftFixture({ version: 2 })),
    });
    await show();
    await fireEvent.press(await screen.findByRole("radio", { name: /^Kioto.*Editar el plan/ }));
    await press("Editar el plan");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/detalles`);
    });
  });

  it("a plan in review cannot be edited", async () => {
    serve([myPlan({ status: "in_review", draftStep: null })]);
    await show();
    const card = await screen.findByRole("radio", { name: /^Kioto.*En revisión/ });
    expect(card).toBeDisabled();
  });

  it("another organiser already published that trip", async () => {
    serve([], { "POST /v1/mis-planes": () => apiError(409, "PLAN_ALREADY_EXISTS") });
    await show();
    await fireEvent.press(await screen.findByRole("radio", { name: /^Kioto/ }));
    await press("Continuar");
    expect(await screen.findByText(/Otra persona ya hizo un plan/)).toBeOnTheScreen();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("offline with nothing loaded, it says there is no connection", async () => {
    const never = () => new Promise<Response>(() => undefined);
    installFakeApi({ "GET /v1/viajes": never, "GET /v1/mis-planes": never });
    await setNetwork({ online: false });
    await show();
    expect(await screen.findByText("Sin conexión")).toBeOnTheScreen();
  });

  it("offline with the trips loaded, «Continuar» waits for the connection", async () => {
    serve();
    await show();
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("without a trip to choose, «Continuar» says why", async () => {
    installFakeApi({
      "GET /v1/viajes": () => reply(200, { trips: [] }),
      "GET /v1/mis-planes": () => reply(200, { plans: [] }),
    });
    await show();
    expect(await screen.findByText("Elige un viaje")).toBeOnTheScreen();
  });

  it("offline, «Continuar» is off until the connection is back", async () => {
    serve();
    await show();
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeEnabled();
    await setNetwork({ online: false });
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    expect(screen.getByText("Necesita conexión")).toBeOnTheScreen();
  });

  it("«Añadir viaje» goes to creating a trip", async () => {
    serve();
    await show();
    await press(/¿Un viaje de hace tiempo/);
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/nuevo");
  });
});

describe("Publicar desde un viaje", () => {
  it("llega con ese viaje elegido", async () => {
    serve();
    await renderApp(<ChooseTripScreen tripId={TRIP_LISBOA} />, { signedIn: true });
    expect(await screen.findByRole("radio", { name: /Lisboa/ })).toBeChecked();
  });
});

describe("Publicar desde un viaje con su plan en revisión", () => {
  it("no elige otro viaje: lo dice y lleva a ese plan", async () => {
    serve([myPlan({ sourceTripId: TRIP_LISBOA, status: "in_review", draftStep: null })]);
    await renderApp(<ChooseTripScreen tripId={TRIP_LISBOA} />, { signedIn: true });
    expect(
      await screen.findByText(
        "El plan de «Lisboa» está en revisión: podrás cambiarlo cuando se resuelva.",
      ),
    ).toBeOnTheScreen();
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await press("Ver el plan");
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/mis-planes/${PLAN}`);
  });
});
