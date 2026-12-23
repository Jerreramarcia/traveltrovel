import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { InvitePersonScreen } from "./InvitePersonScreen";
import {
  CARLOS_INVITATION_ID,
  CARLOS_URL,
  invitationFixture,
  renderApp,
  TRIP_ID,
  tripFixture,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const share = jest.spyOn(Share, "share");

beforeEach(() => {
  jest.clearAllMocks();
  share.mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
});

const createRoute = `POST /v1/viajes/${TRIP_ID}/invitaciones`;

function serve() {
  return installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture()),
    [createRoute]: () =>
      reply(
        201,
        invitationFixture({
          id: CARLOS_INVITATION_ID,
          kind: "personal",
          inviteeName: "Carlos",
          url: CARLOS_URL,
        }),
      ),
  });
}

describe("InvitePersonScreen", () => {
  it("creates the personal invitation and opens the share sheet with its URL", async () => {
    const calls = serve();
    await renderApp(<InvitePersonScreen tripId={TRIP_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Nombre"), "Carlos");
    await fireEvent.press(screen.getByRole("button", { name: "Viajero" }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear y compartir" }));
    await waitFor(() => {
      expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: CARLOS_URL }));
    });
    expect(calls.find((c) => c.key === createRoute)?.body).toEqual({
      inviteeName: "Carlos",
      role: "traveler",
    });
    // Vuelve a la lista de viajeros.
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("can invite as «Solo ver»", async () => {
    const calls = serve();
    await renderApp(<InvitePersonScreen tripId={TRIP_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Nombre"), "Carlos");
    await fireEvent.press(screen.getByRole("button", { name: "Solo ver" }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear y compartir" }));
    await waitFor(() => {
      expect(calls.find((c) => c.key === createRoute)?.body).toEqual({
        inviteeName: "Carlos",
        role: "viewer",
      });
    });
  });

  it("can invite as «Solo gastos» and explains it", async () => {
    const calls = serve();
    await renderApp(<InvitePersonScreen tripId={TRIP_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Nombre"), "Carlos");
    await fireEvent.press(screen.getByRole("button", { name: "Solo gastos" }));
    expect(screen.getByText("Solo gastos: ve el plan y apunta y reparte gastos.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Crear y compartir" }));
    await waitFor(() => {
      expect(calls.find((c) => c.key === createRoute)?.body).toEqual({
        inviteeName: "Carlos",
        role: "spender",
      });
    });
  });

  it("asks for the name before creating anything", async () => {
    const calls = serve();
    await renderApp(<InvitePersonScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Crear y compartir" }));
    expect(await screen.findByText("Escribe su nombre.")).toBeTruthy();
    expect(calls.some((c) => c.key === createRoute)).toBe(false);
    expect(share).not.toHaveBeenCalled();
  });

  it("shows an error and stays when the server fails", async () => {
    installFakeApi({
      [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture()),
      [createRoute]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<InvitePersonScreen tripId={TRIP_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Nombre"), "Carlos");
    await fireEvent.press(screen.getByRole("button", { name: "Crear y compartir" }));
    expect(await screen.findByText(/No hemos podido crear la invitación/)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
