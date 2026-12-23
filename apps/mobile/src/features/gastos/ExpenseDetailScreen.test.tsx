import { act, fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { ExpenseDetailScreen } from "./ExpenseDetailScreen";
import {
  ANA_ID,
  EXPENSE_ID,
  expenseFixture,
  ME_ID,
  renderApp,
  TRIP_ID,
  travelersFixture,
  tripFixture,
} from "./testing";
import type { Trip } from "../viajes";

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

const base = `/v1/viajes/${TRIP_ID}`;

function serve(expense = expenseFixture(), trip: Partial<Trip> = {}) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture(trip)),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expense),
  });
}

const jpy = (amountMinor: number) => ({ amountMinor, currency: "JPY" as const });
const eur = (amountMinor: number) => ({ amountMinor, currency: "EUR" as const });

describe("ExpenseDetailScreen", () => {
  it("does not stay on «Cargando…» when the expense arrives before the trip", async () => {
    // Llegan en este orden: los viajeros, el gasto y, por último, el viaje.
    const gate = () => {
      let open: () => void = () => undefined;
      const opened = new Promise<void>((resolve) => {
        open = resolve;
      });
      return { open, opened };
    };
    const expense = gate();
    const trip = gate();
    installFakeApi({
      [`GET ${base}`]: async () => {
        await trip.opened;
        return reply(200, tripFixture());
      },
      [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
      [`GET ${base}/gastos/${EXPENSE_ID}`]: async () => {
        await expense.opened;
        return reply(200, expenseFixture());
      },
    });
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    const settle = async () => {
      await act(async () => {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 20);
        });
      });
    };
    await settle();
    expense.open();
    await settle();
    trip.open();
    await settle();
    expect(await screen.findByText("Ceremonia del té")).toBeTruthy();
  });

  it("shows the amounts, who paid and the split", async () => {
    serve();
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByText("Ceremonia del té")).toBeTruthy();
    expect(screen.getAllByText("35,00 €").length).toBeGreaterThan(0);
    expect(screen.getByText("Pagó")).toBeTruthy();
    expect(screen.getByText("DIVIDIDO ENTRE 2")).toBeTruthy();
    expect(screen.getByText("Pagó el total")).toBeTruthy();
    expect(screen.getByText("Te debe 17,50 €")).toBeTruthy();
    expect(screen.queryByText(/Solo quien añadió/)).toBeNull();
    expect(screen.queryByText("TICKET")).toBeNull();
  });

  it("explains a manual rate as «(importe cobrado)»", async () => {
    serve(
      expenseFixture({
        amount: jpy(5000),
        converted: eur(3210),
        rate: "0.006420000000",
        rateDate: "2030-10-14",
        rateSource: "manual",
      }),
    );
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByText("5.000 ¥ · 32,10 € (importe cobrado)")).toBeTruthy();
  });

  it("shows the provider rate", async () => {
    serve(
      expenseFixture({
        amount: jpy(5000),
        converted: eur(3076),
        rate: "0.006152741000",
        rateDate: "2030-10-14",
        rateSource: "provider",
      }),
    );
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByText("5.000 ¥ · 30,76 € · 1 ¥ = 0,0062 €")).toBeTruthy();
  });

  it("says who added it and who edited it", async () => {
    serve(
      expenseFixture({
        createdBy: { participantId: ANA_ID, name: "Ana" },
        updatedBy: { participantId: ME_ID, name: "Luis" },
      }),
    );
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByText("Añadido por Ana · editado por Luis")).toBeTruthy();
  });

  it("goes to edit and to delete", async () => {
    serve();
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gasto/${EXPENSE_ID}/editar`);
    await fireEvent.press(screen.getByRole("button", { name: "Eliminar gasto" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gasto/${EXPENSE_ID}/eliminar`);
  });

  it("offers «Marcar pagado» to the payer for each person who owes", async () => {
    serve();
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Marcar pagado" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/viajes/${TRIP_ID}/liquidar?from=${ANA_ID}&to=${ME_ID}`,
    );
  });

  it("hides edit, delete and «Marcar pagado» from a viewer", async () => {
    serve(expenseFixture(), { myRole: "viewer" });
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByText("Ceremonia del té")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Eliminar gasto" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Marcar pagado" })).toBeNull();
  });

  it("lets a spender edit and delete like a traveler", async () => {
    serve(expenseFixture(), { myRole: "spender" });
    await renderApp(<ExpenseDetailScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByRole("button", { name: "Editar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Eliminar gasto" })).toBeTruthy();
  });
});
