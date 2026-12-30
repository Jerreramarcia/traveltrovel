import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import {
  pullToRefresh,
  renderApp,
  stopFixture,
  TRIP_ID,
  tripFixture,
  tripWithStops,
} from "./testing";
import { TripDetailsScreen } from "./TripDetailsScreen";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const trip = `GET /v1/viajes/${TRIP_ID}`;

describe("TripDetailsScreen", () => {
  it("a trip that used a plan says «<plan> · Plan de <autor>» and opens it", async () => {
    const plan = {
      planId: "f6a00000-0000-4000-8000-000000000001",
      title: "Kioto en 3 días",
      authorName: "Marta R.",
    };
    const from = {
      planId: plan.planId,
      version: 1,
      stopId: "f6b00000-0001-4000-8000-000000000101",
    };
    const stops = [
      stopFixture({ sourcePlan: from }),
      stopFixture({ id: "0190a000-0000-7000-8000-0000000000a2" }),
    ];
    installFakeApi({ [trip]: () => reply(200, { ...tripWithStops(stops), plan }) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Kioto en 3 días")).toBeTruthy();
    expect(screen.getByText("Plan de Marta R. · 1 parada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Kioto en 3 días/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${plan.planId}`);
  });

  it("a trip saved on the phone before plans existed (no `plan` field) still opens", async () => {
    const old: Partial<ReturnType<typeof tripFixture>> = tripFixture();
    delete old.plan;
    installFakeApi({ [trip]: () => reply(200, old) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Fechas y destino")).toBeTruthy();
    expect(screen.queryByText(/^Plan de /)).toBeNull();
  });

  it("a trip without a plan has no plan row", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Fechas y destino")).toBeTruthy();
    expect(screen.queryByText(/^Plan de /)).toBeNull();
  });

  it("shows Editar, Archivar and Eliminar and nothing about travellers", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    expect(screen.getByText("En curso · día 2 de 4")).toBeTruthy();
    expect(screen.queryByText(/Viajeros/i)).toBeNull();
    expect(screen.queryByText(/Salir del viaje/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/editar`);
    await fireEvent.press(screen.getByRole("button", { name: /Archivar viaje/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/archivar`);
    await fireEvent.press(screen.getByRole("button", { name: /Eliminar viaje/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/eliminar`);
  });

  it("offline, «Editar» (the trip) is disabled with its reason", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await setNetwork({ online: false });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    const edit = await screen.findByRole("button", { name: "Editar" });
    expect(edit.props.accessibilityState).toMatchObject({ disabled: true });
    expect(edit.props.accessibilityHint).toBe("Necesita conexión");
    await fireEvent.press(edit);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("offline, Archivar y Eliminar viaje are disabled with their reason", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await setNetwork({ online: false });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    for (const name of [/Archivar viaje/, /Eliminar viaje/]) {
      const row = await screen.findByRole("button", { name });
      expect(row.props.accessibilityState).toMatchObject({ disabled: true });
      expect(row.props.accessibilityHint).toBe("Necesita conexión");
      // El motivo también se ve, no solo se oye.
      expect(within(row).getByText("Necesita conexión")).toBeTruthy();
      await fireEvent.press(row);
    }
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("offers «Reabrir viaje» instead of Archivar when it is archived", async () => {
    installFakeApi({
      [trip]: () => reply(200, tripFixture({ archived: true })),
      [`POST /v1/viajes/${TRIP_ID}/reabrir`]: () => reply(200, tripFixture()),
    });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: /Reabrir viaje/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Archivar viaje/ })).toBeNull();
  });

  it("shows an error state with «Reintentar» when the server fails", async () => {
    installFakeApi({ [trip]: () => reply(503, { error: { code: "X", message: "" } }) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("shows «no existe» for a missing or foreign trip", async () => {
    installFakeApi({});
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Este viaje no existe")).toBeTruthy();
  });
});

describe("TripDetailsScreen · deslizar para recargar", () => {
  it("pulling down requests the trip again", async () => {
    const calls = installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    await screen.findByText("Kioto");
    const before = calls.filter((c) => c.key === trip).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === trip)).toHaveLength(before + 1);
    });
  });
});

describe("TripDetailsScreen · roles y viajeros", () => {
  it("paints the travellers section it receives between the dates and the actions", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(
      <TripDetailsScreen tripId={TRIP_ID} travelersSection={<Text>Sección de viajeros</Text>} />,
    );
    expect(await screen.findByText("Sección de viajeros")).toBeTruthy();
  });

  it("puts «Salir del viaje» between Archivar and Eliminar for the organizer", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} leaveRow={<Text>Fila de salir</Text>} />);
    await screen.findByText("Fila de salir");
    const order = screen
      .getAllByText(/Archivar viaje|Fila de salir|Eliminar viaje/)
      .map((node) => node.props.children as string);
    expect(order).toEqual(["Archivar viaje", "Fila de salir", "Eliminar viaje"]);
  });

  it("without archive and delete, «Salir del viaje» goes alone in its group", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture({ myRole: "viewer" })) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} leaveRow={<Text>Fila de salir</Text>} />);
    expect(await screen.findByText("Fila de salir")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Archivar viaje|Eliminar viaje/ })).toBeNull();
  });

  it("a traveller can edit the trip but neither archive nor delete it", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture({ myRole: "traveler" })) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: "Editar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Archivar viaje/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Eliminar viaje/ })).toBeNull();
  });

  it("a viewer sees the trip without «Editar», archive or delete", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture({ myRole: "viewer" })) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Fechas y destino/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Archivar viaje|Eliminar viaje/ })).toBeNull();
  });
});

describe("Publicar como plan", () => {
  const row = () => screen.queryByRole("button", { name: /Publicar como plan/ });

  it("the organiser sees it and it publishes this trip", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture({ stopCount: 3 })) });
    const onPublish = jest.fn();
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} publishEntry={onPublish} />);
    await fireEvent.press(await screen.findByRole("button", { name: /Publicar como plan/ }));
    expect(onPublish).toHaveBeenCalled();
  });

  it("a traveller does not", async () => {
    installFakeApi({
      [trip]: () => reply(200, tripFixture({ stopCount: 3, myRole: "traveler" })),
    });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} publishEntry={jest.fn()} />);
    expect(await screen.findByText("Fechas y destino")).toBeTruthy();
    expect(row()).toBeNull();
  });

  it("nor does a trip without stops", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<TripDetailsScreen tripId={TRIP_ID} publishEntry={jest.fn()} />);
    expect(await screen.findByText("Fechas y destino")).toBeTruthy();
    expect(row()).toBeNull();
  });
});

describe("Publicar como plan con el plan en revisión", () => {
  it("la fila lo dice", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture({ stopCount: 3 })) });
    await renderApp(
      <TripDetailsScreen tripId={TRIP_ID} publishEntry={jest.fn()} publishInReview />,
    );
    expect(await screen.findByText("En revisión")).toBeTruthy();
  });
});
