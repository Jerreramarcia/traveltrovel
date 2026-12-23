import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { refocus } from "../../lib/focusEffectMock";
import { tabBarClearance, TabBarClearanceProvider } from "@app/ui";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { dayFromToday, pullToRefresh, renderApp, summaryFixture } from "./testing";
import { TripsListScreen } from "./TripsListScreen";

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

beforeEach(() => {
  jest.clearAllMocks();
});

const ongoing = summaryFixture({ id: "0190a000-0000-7000-8000-00000000000a", name: "Kioto" });
const upcoming = summaryFixture({
  id: "0190a000-0000-7000-8000-00000000000b",
  name: "Lisboa",
  startDate: dayFromToday(58),
  endDate: dayFromToday(60),
  status: "upcoming",
  dayCount: 3,
});
const past = summaryFixture({
  id: "0190a000-0000-7000-8000-00000000000c",
  name: "Oporto",
  startDate: dayFromToday(-40),
  endDate: dayFromToday(-38),
  status: "past",
  dayCount: 3,
});
const archived = summaryFixture({
  id: "0190a000-0000-7000-8000-00000000000d",
  name: "Roma",
  startDate: dayFromToday(-300),
  endDate: dayFromToday(-298),
  status: "past",
  archived: true,
  dayCount: 3,
});

const cardNames = () =>
  screen
    .queryAllByTestId("trip-card")
    .map((card) => within(card).getAllByText(/\S/)[0]?.props.children as string);

describe("TripsListScreen", () => {
  it("shows the first-time screen with «Añadir un viaje» and no planning", async () => {
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [] }) });
    await renderApp(<TripsListScreen />);
    expect(await screen.findByText("Aún no tienes viajes")).toBeTruthy();
    expect(screen.queryByText(/Planificar un viaje/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir un viaje" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/nuevo");
  });

  it("exposes exactly one header in the empty state and in the list", async () => {
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [] }) });
    const empty = await renderApp(<TripsListScreen />);
    await screen.findByText("Aún no tienes viajes");
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await empty.unmount();
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [ongoing] }) });
    await renderApp(<TripsListScreen />);
    await screen.findByText("Kioto");
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });

  it("deja libre abajo el hueco de la barra flotante (lista y vacío)", async () => {
    const bottom = (view: { props: { contentContainerStyle?: unknown } }[]) =>
      Object.assign(
        {},
        ...view.map((node) => [node.props.contentContainerStyle].flat(2)).flat(),
      ) as {
        paddingBottom: number;
      };
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [ongoing] }) });
    const list = await renderApp(
      <TabBarClearanceProvider value={tabBarClearance(34)}>
        <TripsListScreen />
      </TabBarClearanceProvider>,
    );
    await screen.findByText("Kioto");
    expect(bottom(screen.getAllByTestId("trips-scroll")).paddingBottom).toBe(tabBarClearance(34));
    await list.unmount();
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [] }) });
    await renderApp(
      <TabBarClearanceProvider value={tabBarClearance(34)}>
        <TripsListScreen />
      </TabBarClearanceProvider>,
    );
    await screen.findByText("Aún no tienes viajes");
    expect(bottom(screen.getAllByTestId("trips-scroll")).paddingBottom).toBe(tabBarClearance(34));
  });

  it("shows Todos by default (ongoing, upcoming, then past; no archived) and filters by tab", async () => {
    installFakeApi({
      "GET /v1/viajes": () => reply(200, { trips: [archived, past, upcoming, ongoing] }),
    });
    await renderApp(<TripsListScreen />);
    await screen.findByText("Kioto");
    expect(cardNames()).toEqual(["Kioto", "Lisboa", "Oporto"]);
    expect(screen.getByText("En curso · día 2 de 4")).toBeTruthy();
    expect(screen.getByText("Faltan 58 días")).toBeTruthy();
    expect(screen.queryByText("Roma")).toBeNull();

    await fireEvent.press(screen.getByRole("tab", { name: "Próximos" }));
    expect(cardNames()).toEqual(["Kioto", "Lisboa"]);

    await fireEvent.press(screen.getByRole("tab", { name: "Pasados" }));
    expect(cardNames()).toEqual(["Oporto"]);

    await fireEvent.press(screen.getByRole("tab", { name: "Archivados" }));
    expect(cardNames()).toEqual(["Roma"]);
  });

  it("opens the trip's itinerary when tapping a card", async () => {
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [ongoing] }) });
    await renderApp(<TripsListScreen />);
    await fireEvent.press(await screen.findByTestId("trip-card"));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${ongoing.id}`);
  });

  it("goes to «Nuevo viaje» from the header button", async () => {
    installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [ongoing] }) });
    await renderApp(<TripsListScreen />);
    await screen.findByText("Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Nuevo viaje" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/nuevo");
  });

  it("shows an error state with «Reintentar» on 503 and recovers", async () => {
    let up = false;
    installFakeApi({
      "GET /v1/viajes": () =>
        up ? reply(200, { trips: [ongoing] }) : reply(503, { error: { code: "X", message: "" } }),
    });
    await renderApp(<TripsListScreen />);
    expect(await screen.findByText("Algo ha fallado")).toBeTruthy();
    up = true;
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Kioto")).toBeTruthy();
  });

  it("shows the offline state with «Reintentar» when there is no network", async () => {
    installFakeApi({
      "GET /v1/viajes": () => {
        throw new TypeError("Network request failed");
      },
    });
    await renderApp(<TripsListScreen />);
    expect(await screen.findByText("Sin conexión")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    });
  });
});

describe("TripsListScreen · deslizar para recargar", () => {
  it("pulling down requests the trips again", async () => {
    const calls = installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [ongoing] }) });
    await renderApp(<TripsListScreen />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    const before = calls.filter((c) => c.key === "GET /v1/viajes").length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === "GET /v1/viajes")).toHaveLength(before + 1);
    });
  });
});

describe("TripsListScreen · recargar al volver", () => {
  it("refocusing requests the trips again, once", async () => {
    const calls = installFakeApi({ "GET /v1/viajes": () => reply(200, { trips: [ongoing] }) });
    await renderApp(<TripsListScreen />);
    expect(await screen.findByText("Kioto")).toBeTruthy();
    const count = () => calls.filter((c) => c.key === "GET /v1/viajes").length;
    const before = count();
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(count()).toBe(before + 1);
    });
  });
});
