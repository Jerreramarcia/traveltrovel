import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";
import { setStringAsync } from "../../lib/clipboard";
import { refocus } from "../../lib/focusEffectMock";
import "../../lib/i18n";
import { installFakeApi, pullToRefresh, reply, type RecordedCall } from "../../lib/testing";
import {
  ANA_ID,
  ana,
  claimed,
  CLAIMED_ID,
  CARLOS_INVITATION_ID,
  CARLOS_URL,
  invitationFixture,
  invitationsFixture,
  LINK_URL,
  LUIS_ID,
  me,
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

function serve(extra: Record<string, () => Response | Promise<Response>> = {}) {
  return installFakeApi({
    [tripRoute]: () => reply(200, tripFixture()),
    [travelersRoute]: () => reply(200, travelersFixture()),
    [invitationsRoute]: () => reply(200, invitationsFixture()),
    ...extra,
  });
}

async function renderScreen(extra: Record<string, () => Response | Promise<Response>> = {}) {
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
    expect(screen.getByRole("button", { name: "Solo gastos" })).toBeTruthy();
    expect(screen.getByText("Viajero: ve y edita el plan.")).toBeTruthy();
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

  it("the organizer can make a member «Solo gastos»", async () => {
    const roleRoute = `PATCH ${base}/viajeros/${ANA_ID}`;
    const { calls } = await renderScreen({
      [roleRoute]: () => reply(200, { ...ana, role: "spender" }),
    });
    await fireEvent.press(screen.getByRole("button", { name: "Cambiar el rol de Ana" }));
    await fireEvent.press(screen.getByRole("button", { name: "Solo gastos para Ana" }));
    await waitFor(() => {
      expect(callsTo(calls, roleRoute)[0]?.body).toEqual({ role: "spender" });
    });
  });

  it("a «Solo gastos» member shows its label and can be changed", async () => {
    await renderScreen({
      [travelersRoute]: () =>
        reply(200, travelersFixture({ members: [me, { ...ana, role: "spender" }] })),
    });
    // Una vez en la lista y otra en el selector de rol del enlace.
    expect(await screen.findAllByText("Solo gastos")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Cambiar el rol de Ana" })).toBeTruthy();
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

describe("TravelersScreen · fallos y estados", () => {
  it("if the invitations fail, says so and «Reintentar» asks again", async () => {
    let fail = true;
    const calls = serve({
      [invitationsRoute]: () =>
        fail
          ? reply(500, { error: { code: "INTERNAL", message: "" } })
          : reply(200, invitationsFixture()),
    });
    await renderApp(<TravelersScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("No hemos podido cargar el enlace de invitación.")).toBeTruthy();
    // La lista sigue ahí.
    expect(screen.getByText("Tú · Juanma Herrera")).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("localhost:8788/i/AbCdEfGhIjKlMnOpQrStUv")).toBeTruthy();
    expect(callsTo(calls, invitationsRoute)).toHaveLength(2);
  });

  it("if the travellers fail, says so and «Reintentar» asks again", async () => {
    let fail = true;
    serve({
      [travelersRoute]: () =>
        fail
          ? reply(500, { error: { code: "INTERNAL", message: "" } })
          : reply(200, travelersFixture()),
    });
    await renderApp(<TravelersScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("No hemos podido cargar los viajeros.")).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Tú · Juanma Herrera")).toBeTruthy();
  });

  it("does not say «Copiado» when the copy failed", async () => {
    jest.mocked(setStringAsync).mockResolvedValueOnce(false);
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Copiar" }));
    await waitFor(() => {
      expect(setStringAsync).toHaveBeenCalled();
    });
    expect(screen.queryByRole("button", { name: "Copiado" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copiar" })).toBeTruthy();
  });

  it("the role chips do not respond while the link change is on its way", async () => {
    let release: () => void = () => undefined;
    const { calls } = await renderScreen({
      [linkRoute]: async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return reply(200, invitationFixture({ role: "viewer" }));
      },
    });
    await fireEvent.press(screen.getByRole("button", { name: "Solo ver" }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Viajero" }).props.accessibilityState,
      ).toMatchObject({ disabled: true });
    });
    await fireEvent.press(screen.getByRole("button", { name: "Viajero" }));
    expect(callsTo(calls, linkRoute)).toHaveLength(1);
    await act(async () => {
      release();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Viajero" }).props.accessibilityState,
      ).toMatchObject({ disabled: false });
    });
  });

  it("lists pending invitations before people without account, as in the mockup", async () => {
    await renderScreen();
    const names = screen
      .getAllByText(/^(Ana|Carlos|Luis · Sin cuenta)$/)
      .map((node) => node.props.children as string);
    expect(names).toEqual(["Ana", "Carlos", "Luis · Sin cuenta"]);
  });
});

describe("TravelersScreen · unión de una ficha sin cuenta", () => {
  const balancesRoute = `GET ${base}/saldos`;
  const undoRoute = `POST ${base}/viajeros/${CLAIMED_ID}/deshacer-union`;
  const withClaimed = {
    [travelersRoute]: () => reply(200, travelersFixture({ members: [me, claimed] })),
  };

  it("the organizer sees where the person joined from and can undo it after confirming", async () => {
    const { calls } = await renderScreen({
      ...withClaimed,
      [undoRoute]: () => reply(200, { ...claimed, claimedFromName: null }),
    });
    expect(await screen.findByText("Se unió como Luis (sin cuenta)")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Deshacer la unión de Marta" }));
    // Pide confirmación y explica qué pasa con la persona y con la ficha.
    expect(callsTo(calls, undoRoute)).toHaveLength(0);
    expect(
      screen.getByText(
        "Marta seguirá en el viaje como persona nueva, sin gastos. La ficha de Luis volverá con los suyos.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Sí, deshacer" }));
    await waitFor(() => {
      expect(callsTo(calls, undoRoute)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(callsTo(calls, travelersRoute).length).toBeGreaterThan(1);
    });
  });

  it("undoing refreshes the expenses and the trip, which change with it", async () => {
    const { calls, client } = await renderScreen({
      ...withClaimed,
      [balancesRoute]: () => reply(200, {}),
      [undoRoute]: () => reply(200, { ...claimed, claimedFromName: null }),
    });
    // Saldos de una visita anterior a Gastos.
    client.setQueryData(["gastos", TRIP_ID, "saldos"], { stale: true });
    const tripCalls = callsTo(calls, tripRoute).length;
    await fireEvent.press(
      await screen.findByRole("button", { name: "Deshacer la unión de Marta" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Sí, deshacer" }));
    await waitFor(() => {
      expect(client.getQueryState(["gastos", TRIP_ID, "saldos"])?.isInvalidated).toBe(true);
    });
    await waitFor(() => {
      expect(callsTo(calls, tripRoute).length).toBeGreaterThan(tripCalls);
    });
  });

  it("the confirmation can be dismissed without undoing", async () => {
    const { calls } = await renderScreen(withClaimed);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Deshacer la unión de Marta" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "No, dejarlo así" }));
    expect(screen.queryByRole("button", { name: "Sí, deshacer" })).toBeNull();
    expect(callsTo(calls, undoRoute)).toHaveLength(0);
  });

  it("only the organizer sees «Deshacer»", async () => {
    serve({
      [tripRoute]: () => reply(200, tripFixture({ myRole: "traveler" })),
      ...withClaimed,
    });
    await renderApp(<TravelersScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Marta")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
    expect(screen.queryByText(/Se unió como/)).toBeNull();
  });
});
