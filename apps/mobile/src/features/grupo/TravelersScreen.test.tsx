import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";
import { setStringAsync } from "../../lib/clipboard";
import { refocus } from "../../lib/focusEffectMock";
import "../../lib/i18n";
import { installFakeApi, pullToRefresh, reply, type RecordedCall } from "../../lib/testing";
import {
  ANA_ID,
  ana,
  CARLOS_INVITATION_ID,
  CARLOS_URL,
  invitationFixture,
  invitationsFixture,
  LINK_URL,
  LUIS_ID,
  renderApp,
  travelersFixture,
  TRIP_ID,
  tripFixture,
} from "./testing";
import { TravelersScreen } from "./TravelersScreen";

jest.mock("../../lib/api");
jest.mock("../../lib/clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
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

const base = `/v1/viajes/${TRIP_ID}`;
const tripRoute = `GET ${base}`;
const travelersRoute = `GET ${base}/viajeros`;
const invitationsRoute = `GET ${base}/invitaciones`;
const linkRoute = `PUT ${base}/invitaciones/enlace`;
const regenerateRoute = `POST ${base}/invitaciones/enlace/regenerar`;
const callsTo = (calls: RecordedCall[], key: string) => calls.filter((c) => c.key === key);

function serve(extra: Record<string, () => Response> = {}) {
  return installFakeApi({
    [tripRoute]: () => reply(200, tripFixture()),
    [travelersRoute]: () => reply(200, travelersFixture()),
    [invitationsRoute]: () => reply(200, invitationsFixture()),
    ...extra,
  });
}

async function renderScreen(extra: Record<string, () => Response> = {}) {
  const calls = serve(extra);
  const view = await renderApp(<TravelersScreen tripId={TRIP_ID} />);
  expect(await screen.findByText("Invita a tu grupo")).toBeTruthy();
  await screen.findByText("localhost:8788/i/AbCdEfGhIjKlMnOpQrStUv");
  return { ...view, calls };
}

describe("TravelersScreen · enlace general", () => {
  it("shows the trip, the link and the members with the pending count", async () => {
    await renderScreen();
    expect(screen.getByText("Kioto · 14–17 oct 2030")).toBeTruthy();
    expect(screen.getByText("En el viaje · 3 + 1 pendiente")).toBeTruthy();
    expect(screen.getByText("Tú · Juanma Herrera")).toBeTruthy();
    expect(screen.getByText("Luis · Sin cuenta")).toBeTruthy();
    expect(screen.getByText("Pendiente de aceptar")).toBeTruthy();
    // El rol «Solo gastos» del boceto es de otra fase.
    expect(screen.queryByText("Solo gastos")).toBeNull();
  });

  it("«Copiar» copies the link URL", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Copiar" }));
    expect(setStringAsync).toHaveBeenCalledWith(LINK_URL);
    expect(await screen.findByRole("button", { name: "Copiado" })).toBeTruthy();
  });

  it("«Compartir» opens the share sheet with the link URL", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Compartir" }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: LINK_URL }));
  });

  it("choosing «Solo ver» changes the link role", async () => {
    const { calls } = await renderScreen({
      [linkRoute]: () => reply(200, invitationFixture({ role: "viewer" })),
    });
    await fireEvent.press(screen.getByRole("button", { name: "Solo ver" }));
    await waitFor(() => {
      expect(callsTo(calls, linkRoute)[0]?.body).toEqual({ role: "viewer" });
    });
    expect(await screen.findByText(/Solo ver: ve el plan/)).toBeTruthy();
  });

  it("«Generar un enlace nuevo» asks first and then regenerates", async () => {
    const { calls } = await renderScreen({
      [regenerateRoute]: () =>
        reply(200, invitationFixture({ url: "http://localhost:8788/i/NuevoNuevoNuevoNuevo00" })),
    });
    await fireEvent.press(screen.getByRole("button", { name: "Generar un enlace nuevo" }));
    expect(callsTo(calls, regenerateRoute)).toHaveLength(0);
    expect(screen.getByText(/El enlace actual dejará de funcionar/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Sí, generar otro" }));
    await waitFor(() => {
      expect(callsTo(calls, regenerateRoute)).toHaveLength(1);
    });
    expect(await screen.findByText("localhost:8788/i/NuevoNuevoNuevoNuevo00")).toBeTruthy();
  });

  it("the confirmation can be dismissed without regenerating", async () => {
    const { calls } = await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Generar un enlace nuevo" }));
    await fireEvent.press(screen.getByRole("button", { name: "No, mantener el actual" }));
    expect(screen.queryByText(/El enlace actual dejará de funcionar/)).toBeNull();
    expect(callsTo(calls, regenerateRoute)).toHaveLength(0);
  });
});

describe("TravelersScreen · sin enlace", () => {
  it("«Crear enlace» creates the link with the chosen role", async () => {
    const calls = serve({
      [invitationsRoute]: () => reply(200, invitationsFixture({ link: null })),
      [linkRoute]: () => reply(200, invitationFixture({ role: "viewer" })),
    });
    await renderApp(<TravelersScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Crear enlace" }));
    expect(callsTo(calls, linkRoute)[0]?.body).toEqual({ role: "traveler" });
  });
});

describe("TravelersScreen · invitaciones personales", () => {
  it("«Reenviar» shares the personal URL and «Cancelar» deletes the invitation", async () => {
    const cancelRoute = `DELETE ${base}/invitaciones/${CARLOS_INVITATION_ID}`;
    const { calls } = await renderScreen({ [cancelRoute]: () => reply(204) });
    await fireEvent.press(screen.getByRole("button", { name: "Reenviar a Carlos" }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: CARLOS_URL }));
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar la invitación de Carlos" }));
    await waitFor(() => {
      expect(callsTo(calls, cancelRoute)).toHaveLength(1);
    });
  });

  it("opens «Invitar a una persona» and «Añadir a alguien sin cuenta»", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Invitar a una persona" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/invitar-persona`);
    await fireEvent.press(screen.getByRole("button", { name: "Añadir a alguien sin cuenta" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/sin-cuenta`);
  });
});

describe("TravelersScreen · roles y personas sin cuenta", () => {
  it("the organizer changes a member's role from the list", async () => {
    const roleRoute = `PATCH ${base}/viajeros/${ANA_ID}`;
    const { calls } = await renderScreen({
      [roleRoute]: () => reply(200, { ...ana, role: "viewer" }),
    });
    await fireEvent.press(screen.getByRole("button", { name: "Cambiar el rol de Ana" }));
    await fireEvent.press(screen.getByRole("button", { name: "Solo ver para Ana" }));
    await waitFor(() => {
      expect(callsTo(calls, roleRoute)[0]?.body).toEqual({ role: "viewer" });
    });
    // Tras el cambio se vuelven a pedir los viajeros.
    await waitFor(() => {
      expect(callsTo(calls, travelersRoute).length).toBeGreaterThan(1);
    });
  });

  it("the organizer removes a person without account", async () => {
    const removeRoute = `DELETE ${base}/viajeros/${LUIS_ID}`;
    const { calls } = await renderScreen({ [removeRoute]: () => reply(204) });
    await fireEvent.press(screen.getByRole("button", { name: "Quitar a Luis" }));
    await waitFor(() => {
      expect(callsTo(calls, removeRoute)).toHaveLength(1);
    });
  });

  it("nobody can change their own role nor the organizer's", async () => {
    await renderScreen();
    expect(screen.queryByRole("button", { name: /Cambiar el rol de Juanma/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Cambiar el rol de/ })).toHaveLength(1);
  });
});

describe("TravelersScreen · recargar", () => {
  it("pulling down asks for the travellers and the invitations again", async () => {
    const { calls } = await renderScreen();
    const travelers = callsTo(calls, travelersRoute).length;
    const invitations = callsTo(calls, invitationsRoute).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(callsTo(calls, travelersRoute)).toHaveLength(travelers + 1);
      expect(callsTo(calls, invitationsRoute)).toHaveLength(invitations + 1);
    });
  });

  it("coming back to the screen asks for them again", async () => {
    const { calls } = await renderScreen();
    const travelers = callsTo(calls, travelersRoute).length;
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(callsTo(calls, travelersRoute)).toHaveLength(travelers + 1);
    });
  });
});
