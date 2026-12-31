import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { StopNoticeAction } from "./StopNoticeSheet";
import {
  PLAN_ID,
  permissionFixture,
  renderApp,
  reviewId,
  reviewListFixture,
  TRIP_ID,
} from "./testing";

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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const STOP_ID = "f6b00000-0001-4000-8000-000000000101";
const REVIEWS = `/v1/planes/${PLAN_ID}/resenas`;
const NOTICE = `/v1/planes/${PLAN_ID}/paradas/${STOP_ID}/aviso`;
const traveled = permissionFixture({
  allowed: true,
  reason: null,
  trip: { tripId: TRIP_ID, startDate: "2026-10-14", endDate: "2026-10-17" },
});

function serve(permission = traveled, overrides: Record<string, () => Response> = {}) {
  return installFakeApi({
    [`GET ${REVIEWS}`]: () => reply(200, reviewListFixture([], { permission })),
    [`POST ${NOTICE}`]: () =>
      reply(201, {
        id: "f7300000-0000-4000-8000-000000000001",
        planId: PLAN_ID,
        stopId: STOP_ID,
        kind: "hours",
        text: null,
        createdAt: "2026-10-21T10:00:00.000Z",
      }),
    ...overrides,
  });
}

const show = () =>
  renderApp(<StopNoticeAction planId={PLAN_ID} stopId={STOP_ID} stopName="Café en Baixa" />, {
    signedIn: true,
  });

describe("StopNoticeAction", () => {
  it("is not there when the plan says I did not travel with it", async () => {
    const calls = serve(permissionFixture());
    await show();
    await waitFor(() => {
      expect(calls.some((call) => call.key === `GET ${REVIEWS}`)).toBe(true);
    });
    expect(screen.queryByRole("button", { name: /Avisar de un cambio/ })).toBeNull();
  });

  it("without a session it is not there either", async () => {
    serve(permissionFixture({ reason: "no_session" }));
    await renderApp(
      <StopNoticeAction planId={PLAN_ID} stopId={STOP_ID} stopName="Café en Baixa" />,
    );
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Avisar de un cambio/ })).toBeNull();
    });
  });

  it("also when I already reviewed the plan", async () => {
    serve(permissionFixture({ reason: "already", myReviewId: reviewId(1) }));
    await show();
    expect(await screen.findByRole("button", { name: /Avisar de un cambio/ })).toBeTruthy();
  });

  it("sends the change with its optional text and closes", async () => {
    const calls = serve();
    await show();
    await fireEvent.press(await screen.findByRole("button", { name: /Avisar de un cambio/ }));
    expect(
      screen.getAllByRole("radio").map((radio) => radio.props["accessibilityLabel"] as string),
    ).toEqual(["Ha cerrado", "Ha cambiado el horario", "Ha cambiado el precio", "Otro"]);
    const send = screen.getByRole("button", { name: "Enviar aviso" });
    expect(send).toBeDisabled();
    await fireEvent.press(screen.getByRole("radio", { name: "Ha cambiado el horario" }));
    await fireEvent.changeText(
      screen.getByLabelText("Cuéntanos más (opcional)"),
      "Ahora abre a las 10",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Enviar aviso" }));
    await waitFor(() => {
      expect(calls.find((call) => call.key === `POST ${NOTICE}`)?.body).toEqual({
        kind: "hours",
        text: "Ahora abre a las 10",
      });
    });
    expect(await screen.findByText("Gracias. Avisaremos al creador.")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Ha cerrado" })).toBeNull();
  });

  it("a 403 says only travelers can tell", async () => {
    serve(traveled, {
      [`POST ${NOTICE}`]: () =>
        reply(403, { error: { code: "FORBIDDEN", message: "", details: null } }),
    });
    await show();
    await fireEvent.press(await screen.findByRole("button", { name: /Avisar de un cambio/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "Ha cerrado" }));
    await fireEvent.press(screen.getByRole("button", { name: "Enviar aviso" }));
    expect(
      await screen.findByText("Solo pueden avisar quienes viajaron con este plan."),
    ).toBeTruthy();
  });
});
