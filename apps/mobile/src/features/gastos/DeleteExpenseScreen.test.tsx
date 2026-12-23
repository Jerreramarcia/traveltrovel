import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { DeleteExpenseScreen } from "./DeleteExpenseScreen";
import {
  EXPENSE_ID,
  expenseFixture,
  outboxOf,
  renderApp,
  resetOutbox,
  summaryFixture,
  TRIP_ID,
  travelersFixture,
  tripFixture,
} from "./testing";
import { ExpensesScreen } from "./ExpensesScreen";
import { expenseKey } from "./useExpenses";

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

// La cola y la red de cada test se restablecen aunque el test falle a mitad.
afterEach(async () => {
  await setNetwork({ online: true });
  await resetOutbox();
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(extra: Record<string, () => Response | Promise<Response>> = {}) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/gastos`]: () => reply(200, summaryFixture()),
    [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture()),
    ...extra,
  });
}

describe("DeleteExpenseScreen", () => {
  it("names the expense and its amount", async () => {
    serve();
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByText("¿Eliminar este gasto?")).toBeTruthy();
    expect(
      screen.getByText("Ceremonia del té · 35,00 €. Los saldos del viaje se recalcularán."),
    ).toBeTruthy();
  });

  it("deletes, refreshes the expenses and goes back to Gastos", async () => {
    const calls = serve({ [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () => reply(204) });
    await renderApp(
      <>
        <ExpensesScreen tripId={TRIP_ID} />
        <DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />
      </>,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar gasto" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    expect(calls.some((c) => c.key === `DELETE ${base}/gastos/${EXPENSE_ID}`)).toBe(true);
    // El resumen de Gastos se pide otra vez: la caché quedó invalidada.
    await waitFor(() => {
      expect(calls.filter((c) => c.key === `GET ${base}/gastos`).length).toBeGreaterThan(1);
    });
  });

  it("does not reload the deleted expense (no 404 flash) and drops it from the cache on leaving", async () => {
    const calls = serve({
      [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () => reply(204),
    });
    const { client, unmount } = await renderApp(
      <DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar gasto" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    expect(calls.filter((c) => c.key === `GET ${base}/gastos/${EXPENSE_ID}`)).toHaveLength(1);
    expect(screen.queryByText("No pudimos cargar el gasto.")).toBeNull();
    await unmount();
    expect(client.getQueryData(expenseKey(TRIP_ID, EXPENSE_ID))).toBeUndefined();
  });

  it("stays and says so when it cannot delete", async () => {
    // Un rechazo; un 5xx pudo llegar y va a la cola como enviado (useExpenses).
    serve({ [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () => apiError(403, "FORBIDDEN") });
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar gasto" }));
    expect(
      await screen.findByText("No pudimos eliminar el gasto. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("cancels back to the expense", async () => {
    serve();
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cancelar" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("deletes on the version it shows (baseVersion)", async () => {
    const calls = serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ version: 3 })),
      [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () => reply(204),
    });
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar gasto" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    const deleted = calls.find((c) => c.key === `DELETE ${base}/gastos/${EXPENSE_ID}`);
    expect(deleted?.search).toBe("?baseVersion=3");
  });

  it("offline, the deletion waits in the queue and goes back to Gastos", async () => {
    const calls = serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ version: 3 })),
    });
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    const button = await screen.findByRole("button", { name: "Eliminar gasto" });
    await setNetwork({ online: false });
    await fireEvent.press(button);
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    expect(calls.some((c) => c.key.startsWith("DELETE"))).toBe(false);
    expect(await outboxOf()).toMatchObject([
      { kind: "deleteExpense", targetId: EXPENSE_ID, baseVersion: 3, status: "pending" },
    ]);
  });

  it("someone else changed it: says so and leaves it to review", async () => {
    const current = expenseFixture({ version: 4, description: "Té de Ana" });
    serve({
      [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () =>
        reply(409, { error: { code: "EXPENSE_CHANGED", message: "", details: { current } } }),
    });
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar gasto" }));
    expect(
      await screen.findByText(
        "Otra persona cambió este gasto. Lo tienes en «Cambios por revisar» para decidir si lo borras igualmente.",
      ),
    ).toBeTruthy();
    expect(await outboxOf()).toMatchObject([
      { kind: "deleteExpense", status: "review", review: { reason: "changed", current } },
    ]);
  });

  it("if someone else already deleted it (410), it is gone as wanted: back to Gastos", async () => {
    serve({
      [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () =>
        reply(410, {
          error: { code: "EXPENSE_DELETED", message: "", details: { deletedBy: { name: "Ana" } } },
        }),
    });
    await renderApp(<DeleteExpenseScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar gasto" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    expect(await outboxOf()).toEqual([]);
  });
});
