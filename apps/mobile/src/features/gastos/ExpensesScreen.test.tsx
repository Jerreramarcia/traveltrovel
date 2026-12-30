import { Text } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, pullToRefresh, reply } from "../../lib/testing";
import { ExpensesScreen } from "./ExpensesScreen";
import { addReview, discardReview, enqueue, readOutbox } from "./offline/outbox";
import {
  ANA_ID,
  balancesFixture,
  eur,
  LUIS_ID,
  ME_ID,
  PROFILE_ID,
  renderApp,
  resetOutbox,
  summaryFixture,
  TRIP_ID,
  tripFixture,
  travelersFixture,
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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

// La cola y la red de cada test se restablecen aunque el test falle a mitad.
afterEach(async () => {
  await setNetwork({ online: true });
  await resetOutbox();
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

const NEW_EXPENSE = "0190a000-0000-7000-8000-0000000000c9";
const NEW_PAYMENT = "0190a000-0000-7000-8000-0000000000d9";

/** Dos cambios sin enviar: una cena de 60,00 € que pagó Ana entre las dos, y Luis te pagó 10,00 €. */
async function queueTwoChanges(): Promise<void> {
  await resetOutbox();
  await enqueue(PROFILE_ID, {
    tripId: TRIP_ID,
    kind: "createExpense",
    targetId: NEW_EXPENSE,
    payload: {
      description: "Cena en Gion",
      category: "food",
      amount: eur(6000),
      spentAt: "2030-10-15T20:00:00.000Z",
      paidBy: ANA_ID,
      stopId: null,
      split: { mode: "equal", participants: [ME_ID, ANA_ID] },
    },
  });
  await enqueue(PROFILE_ID, {
    tripId: TRIP_ID,
    kind: "recordSettlement",
    targetId: NEW_PAYMENT,
    payload: {
      from: LUIS_ID,
      to: ME_ID,
      amountMinor: 1000,
      method: "cash",
      recordedAt: "2030-10-15T21:00:00.000Z",
    },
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

  it("with unsent changes shows them, marked, and the totals with them", async () => {
    await queueTwoChanges();
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
      [`GET ${base}/gastos`]: () => reply(200, summaryFixture()),
      [`GET ${base}/gastos/lista`]: () => reply(200, { expenses: summaryFixture().recent }),
      [`GET ${base}/saldos`]: () => reply(200, balancesFixture()),
    });
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Provisional · 2 cambios sin enviar")).toBeTruthy();
    expect(screen.getByText("Cena en Gion")).toBeTruthy();
    expect(screen.getByText("Comida · dividido entre 2 · Sin enviar")).toBeTruthy();
    // 35,00 + 10,90 + 60,00.
    expect(screen.getByText("105,90 €")).toBeTruthy();
  });

  it("with changes to review shows «Cambios por revisar · N», opens them, and hides the row when none is left", async () => {
    await resetOutbox();
    await addReview(
      PROFILE_ID,
      { tripId: TRIP_ID, kind: "deleteExpense", targetId: NEW_EXPENSE, baseVersion: 1 },
      { reason: "deleted", deletedBy: "Ana" },
    );
    serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cambios por revisar · 1" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/cambios`);
    const [entry] = await readOutbox(PROFILE_ID);
    await discardReview(PROFILE_ID, entry?.seq ?? 0);
    await waitFor(() => {
      expect(screen.queryByText(/Cambios por revisar/)).toBeNull();
    });
  });

  it("does not show the row of another trip’s changes", async () => {
    await resetOutbox();
    await addReview(
      PROFILE_ID,
      {
        tripId: "0190a000-0000-7000-8000-0000000009ff",
        kind: "deleteExpense",
        targetId: NEW_EXPENSE,
      },
      { reason: "deleted", deletedBy: "Ana" },
    );
    serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} />);
    await screen.findByText("148,30 €");
    expect(screen.queryByText(/Cambios por revisar/)).toBeNull();
  });
});

describe("ExpensesScreen · «Añadir»", () => {
  it("shows in its header the button that the route hands in", async () => {
    serve();
    await renderApp(<ExpensesScreen tripId={TRIP_ID} addButton={<Text>anadir-aqui</Text>} />);
    expect(await screen.findByText("anadir-aqui")).toBeTruthy();
  });
});
