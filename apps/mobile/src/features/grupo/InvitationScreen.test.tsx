import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { tripsQueryKey } from "../viajes";
import { InvitationScreen } from "./InvitationScreen";
import { setPendingJoin } from "./pendingJoin";
import { renderApp, TRIP_ID } from "./testing";
import { invitationPreviewQueryKey } from "./useGroup";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const TOKEN = "Ab3_dE-fGh1JkLmNoPqRsT";
const previewRoute = `GET /v1/invitaciones/${TOKEN}`;
const acceptRoute = `POST /v1/invitaciones/${TOKEN}/aceptar`;
const declineRoute = `POST /v1/invitaciones/${TOKEN}/rechazar`;
const guestsRoute = `GET /v1/invitaciones/${TOKEN}/sin-cuenta`;
const LUIS = "0190a000-0000-7000-8000-0000000000e3";
const MARTA = "0190a000-0000-7000-8000-0000000000e4";
const twoGuests = {
  guests: [
    { id: LUIS, displayName: "Luis" },
    { id: MARTA, displayName: "Marta" },
  ],
};

const preview = {
  kind: "link",
  role: "traveler",
  trip: { name: "Kioto", startDate: "2030-10-14", endDate: "2030-10-17" },
  inviterFirstName: "Ana",
  memberCount: 3,
};

function serve(overrides: Record<string, () => Response> = {}) {
  return installFakeApi({
    [previewRoute]: () => reply(200, preview),
    [guestsRoute]: () => reply(200, { guests: [] }),
    [acceptRoute]: () => reply(200, { tripId: TRIP_ID }),
    [declineRoute]: () => reply(204),
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  setPendingJoin(null);
});

describe("InvitationScreen con sesión", () => {
  it("shows the trip, who invites and how many travelers there are", async () => {
    serve();
    await renderApp(<InvitationScreen token={TOKEN} />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    expect(screen.getByText("Te invita Ana")).toBeTruthy();
    expect(screen.getByText(/Ya hay 3 viajeros/)).toBeTruthy();
    expect(screen.getByText("14–17 oct 2030 · 3 noches")).toBeTruthy();
    // Nada de otras fases: ni gastos ni fotos.
    expect(screen.queryByText(/gastos/)).toBeNull();
    expect(screen.queryByText(/fotos/)).toBeNull();
    expect(screen.getByRole("button", { name: "Rechazar invitación" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Entrar y unirme" })).toBeNull();
  });

  it("«Unirme al viaje» accepts, refreshes the trip list and goes to «unido»", async () => {
    const calls = serve();
    const { client } = await renderApp(<InvitationScreen token={TOKEN} />);
    client.setQueryData(tripsQueryKey, { trips: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/unido`);
    });
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
    expect(client.getQueryState(tripsQueryKey)?.isInvalidated).toBe(true);
    // La vista previa se olvida: al reabrir el enlace no sale como vigente.
    expect(client.getQueryData(invitationPreviewQueryKey(TOKEN))).toBeUndefined();
  });

  it("shows «Esta invitación ha caducado» when the preview answers 410", async () => {
    serve({ [previewRoute]: () => apiError(410, "INVITATION_EXPIRED") });
    await renderApp(<InvitationScreen token={TOKEN} />);
    expect(await screen.findByText("Esta invitación ha caducado")).toBeTruthy();
    expect(
      screen.getByText("Pide a quien te invitó que te envíe otra desde el viaje."),
    ).toBeTruthy();
    // Con sesión no tiene sentido «Ya tengo cuenta».
    expect(screen.queryByRole("button", { name: "Ya tengo cuenta" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Ir al inicio" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
  });

  it("shows «Esta invitación ha caducado» when accepting answers 410", async () => {
    serve({ [acceptRoute]: () => apiError(410, "INVITATION_EXPIRED") });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    expect(await screen.findByText("Esta invitación ha caducado")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("shows an error and lets you retry when accepting fails for another reason", async () => {
    serve({ [acceptRoute]: () => apiError(503, "SERVICE_UNAVAILABLE") });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    expect(
      await screen.findByText("No hemos podido unirte al viaje. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("shows the invalid link state when the token does not exist (404)", async () => {
    serve({ [previewRoute]: () => apiError(404, "NOT_FOUND") });
    await renderApp(<InvitationScreen token={TOKEN} />);
    expect(await screen.findByText("Este enlace no es válido")).toBeTruthy();
    expect(screen.queryByText("Esta invitación ha caducado")).toBeNull();
  });

  it("does not call the API with something that is not a token", async () => {
    const calls = serve();
    await renderApp(<InvitationScreen token="hola" />);
    expect(await screen.findByText("Este enlace no es válido")).toBeTruthy();
    expect(calls.filter((c) => c.key.includes("/v1/invitaciones/"))).toHaveLength(0);
  });

  it("«Rechazar invitación» declines and goes to Mis viajes", async () => {
    const calls = serve();
    const { client } = await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Rechazar invitación" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-viajes");
    });
    expect(calls.filter((c) => c.key === declineRoute)).toHaveLength(1);
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(0);
    expect(client.getQueryData(invitationPreviewQueryKey(TOKEN))).toBeUndefined();
  });

  it("joins by itself, once, when coming back from signing in for this token", async () => {
    const calls = serve();
    setPendingJoin(TOKEN);
    await renderApp(<InvitationScreen token={TOKEN} />);
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/unido`);
    });
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
  });

  it("does not join by itself if the pending join is for another token", async () => {
    const calls = serve();
    setPendingJoin("Zz9_zZ-zZz9ZzZzZzZzZzZ");
    await renderApp(<InvitationScreen token={TOKEN} />);
    expect(await screen.findByText("Te invita Ana")).toBeTruthy();
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(0);
  });
});

describe("InvitationScreen · ¿Eres alguno de estos?", () => {
  it("shows the two guests and «No, soy nuevo» before accepting", async () => {
    const calls = serve({ [guestsRoute]: () => reply(200, twoGuests) });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    expect(await screen.findByText("¿Eres alguno de estos?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Luis" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Marta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "No, soy nuevo" })).toBeTruthy();
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(0);
  });

  it("choosing «Luis» accepts with claimGuestId", async () => {
    const calls = serve({ [guestsRoute]: () => reply(200, twoGuests) });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Luis" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/unido`);
    });
    expect(calls.filter((c) => c.key === acceptRoute).map((c) => c.body)).toEqual([
      { claimGuestId: LUIS },
    ]);
  });

  it("«No, soy nuevo» accepts without claimGuestId", async () => {
    const calls = serve({ [guestsRoute]: () => reply(200, twoGuests) });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    await fireEvent.press(await screen.findByRole("button", { name: "No, soy nuevo" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/unido`);
    });
    const accepts = calls.filter((c) => c.key === acceptRoute);
    expect(accepts).toHaveLength(1);
    expect(accepts[0]?.body).toBeUndefined();
  });

  it("has no step when there are no guests without an account", async () => {
    const calls = serve();
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/unido`);
    });
    expect(screen.queryByText("¿Eres alguno de estos?")).toBeNull();
    expect(calls.filter((c) => c.key === guestsRoute)).toHaveLength(1);
  });

  it("coming back from creating an account shows the step before joining", async () => {
    const calls = serve({ [guestsRoute]: () => reply(200, twoGuests) });
    setPendingJoin(TOKEN);
    await renderApp(<InvitationScreen token={TOKEN} />);
    expect(await screen.findByText("¿Eres alguno de estos?")).toBeTruthy();
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(0);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("says so when someone took that sheet first and lets you choose again", async () => {
    let taken = false;
    const calls = serve({
      [guestsRoute]: () =>
        reply(200, taken ? { guests: [{ id: MARTA, displayName: "Marta" }] } : twoGuests),
      [acceptRoute]: () => {
        taken = true;
        return apiError(409, "GUEST_ALREADY_CLAIMED");
      },
    });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Luis" }));
    expect(
      await screen.findByText(
        "Otra persona acaba de ocupar esa ficha. Elige otra o continúa como nueva.",
      ),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Luis" })).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Marta" })).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
  });

  it("shows «caducada» when the guests lookup answers 410", async () => {
    serve({ [guestsRoute]: () => apiError(410, "INVITATION_EXPIRED") });
    await renderApp(<InvitationScreen token={TOKEN} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Unirme al viaje" }));
    expect(await screen.findByText("Esta invitación ha caducado")).toBeTruthy();
  });
});
