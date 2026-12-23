import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, pullToRefresh, reply } from "../../lib/testing";
import { ExpensesScreen } from "./ExpensesScreen";
import { eur, renderApp, summaryFixture, TRIP_ID, tripFixture, travelersFixture } from "./testing";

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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(
  summary = summaryFixture(),
  trip = tripFixture(),
): ReturnType<typeof installFakeApi> {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, trip),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/gastos`]: () => reply(200, summary),
  });
}

describe("ExpensesScreen", () => {
  it("shows the total, today, the balance link, categories and the latest expenses", async () => {
    const calls = serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("148,30 €")).toBeTruthy();
    expect(screen.getByText("Hoy llevas 50,10 €")).toBeTruthy();
    expect(screen.getByText("Te deben 35,57 € · Ver saldos")).toBeTruthy();
    expect(screen.getByText("Comida")).toBeTruthy();
    expect(screen.getByText("52,10 €")).toBeTruthy();
    expect(screen.getByText("Ceremonia del té")).toBeTruthy();
    expect(screen.getByText("Actividades · dividido entre 2")).toBeTruthy();
    // En otra moneda se ve el importe original.
    expect(screen.getByText("Comida · 1.800 ¥")).toBeTruthy();
    expect(screen.getByText("10,90 €")).toBeTruthy();
    expect(screen.getByText("Kioto · 3 viajeros")).toBeTruthy();
    // Sin presupuesto ni «el plan estimaba»: son de otra fase.
    expect(screen.queryByText(/presupuesto/)).toBeNull();
    // La zona del móvil viaja al resumen.
    const summaryCall = calls.find((call) => call.key === `GET ${base}/gastos`);
    expect(summaryCall?.search).toMatch(/^\?tz=.+/);
  });

  it("opens the balances and «Añadir gasto»", async () => {
    serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("link", { name: /Ver saldos/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/saldos`);
    await fireEvent.press(screen.getByRole("button", { name: "Añadir gasto" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gasto/nuevo`);
  });

  it("offline, the organizer’s «Invitar» is disabled with its reason", async () => {
    serve();
    await setNetwork({ online: false });
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    const invite = await screen.findByRole("button", { name: "Invitar" });
    expect(invite.props.accessibilityState).toMatchObject({ disabled: true });
    expect(invite.props.accessibilityHint).toBe("Necesita conexión");
  });

  it("says «Debes» when your balance is negative", async () => {
    serve(summaryFixture({ myBalance: eur(-913) }));
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Debes 9,13 € · Ver saldos")).toBeTruthy();
  });

  it("says «Estás en paz» when your balance is 0", async () => {
    serve(summaryFixture({ myBalance: eur(0) }));
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Estás en paz")).toBeTruthy();
  });

  it("hides «Añadir gasto» from a viewer", async () => {
    serve(summaryFixture(), tripFixture({ myRole: "viewer" }));
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    await screen.findByText("148,30 €");
    expect(screen.queryByText("Añadir gasto")).toBeNull();
  });

  it("lets a spender add expenses like a traveler", async () => {
    serve(summaryFixture(), tripFixture({ myRole: "spender" }));
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: "Añadir gasto" })).toBeTruthy();
  });

  it("opens the help", async () => {
    serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ayuda de gastos y saldos" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/ayuda-gastos`);
  });

  it("shows the empty state with «Añadir gasto»", async () => {
    serve(summaryFixture({ recent: [], total: eur(0), today: eur(0), byCategory: [] }));
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Aún no hay gastos")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir gasto" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gasto/nuevo`);
  });

  it("reloads on pull to refresh", async () => {
    const calls = serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    await screen.findByText("148,30 €");
    await pullToRefresh();
    await screen.findByText("148,30 €");
    expect(calls.filter((call) => call.key === `GET ${base}/gastos`).length).toBeGreaterThan(1);
  });
});
