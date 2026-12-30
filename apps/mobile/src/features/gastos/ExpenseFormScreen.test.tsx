import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { ExpenseFormScreen } from "./ExpenseFormScreen";
import {
  ANA_ID,
  EXPENSE_ID,
  expenseFixture,
  LUIS_ID,
  ME_ID,
  outboxOf,
  renderApp,
  resetOutbox,
  summaryFixture,
  TRIP_ID,
  travelersFixture,
  tripFixture,
} from "./testing";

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

function serve(extra: Record<string, () => Response | Promise<Response>> = {}) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/gastos`]: () => reply(200, summaryFixture()),
    [`POST ${base}/gastos`]: () => reply(201, expenseFixture()),
    ...extra,
  });
}

const amountField = () => screen.getByLabelText("Importe");
const save = () => screen.getByRole("button", { name: "Guardar gasto" });

async function fill(amount: string, description = "Cena en Pontocho") {
  await fireEvent.changeText(await screen.findByLabelText("Importe"), amount);
  await fireEvent.changeText(screen.getByLabelText("Descripción"), description);
}

async function pickCurrency(code: RegExp) {
  await fireEvent.press(screen.getByRole("button", { name: /^Moneda:/ }));
  await fireEvent.press(screen.getByRole("radio", { name: code }));
}

describe("ExpenseFormScreen · new expense", () => {
  it("splits 10,00 € between three in the order of the travelers: 3,34, 3,33 and 3,33", async () => {
    serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    expect(screen.getAllByText("3,34 €")).toHaveLength(1);
    expect(screen.getAllByText("3,33 €")).toHaveLength(2);
  });

  it("saves an equal split paid by me and goes back", async () => {
    const calls = serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await fireEvent.press(screen.getByRole("radio", { name: "Actividades" }));
    // Quita a Luis del reparto.
    await fireEvent.press(screen.getByRole("checkbox", { name: /Luis/ }));
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(true);
    });
    const body = calls.find((c) => c.key === `POST ${base}/gastos`)?.body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      description: "Cena en Pontocho",
      category: "activities",
      amount: { amountMinor: 1000, currency: "EUR" },
      paidBy: ME_ID,
      stopId: null,
      split: { mode: "equal", participants: [ME_ID, ANA_ID] },
    });
    expect(body).not.toHaveProperty("chargedMinor");
    expect(typeof body["spentAt"]).toBe("string");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
  });

  it("with exact amounts 9,00 of 10,00 says «Faltan 1,00 €» and disables saving until it adds up", async () => {
    const calls = serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await fireEvent.press(screen.getByRole("button", { name: /Partes iguales/ }));
    await fireEvent.changeText(screen.getByLabelText("Importe de Juanma"), "5,00");
    await fireEvent.changeText(screen.getByLabelText("Importe de Ana"), "4,00");
    expect(screen.getByText("Faltan 1,00 €")).toBeTruthy();
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText("Importe de Luis"), "2,00");
    expect(screen.getByText("Sobran 1,00 €")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Importe de Luis"), "1,00");
    expect(screen.queryByText(/Faltan|Sobran/)).toBeNull();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(true);
    });
    expect(calls.find((c) => c.key === `POST ${base}/gastos`)?.body).toMatchObject({
      split: {
        mode: "exact",
        shares: [
          { participantId: ME_ID, amountMinor: 500 },
          { participantId: ANA_ID, amountMinor: 400 },
          { participantId: LUIS_ID, amountMinor: 100 },
        ],
      },
    });
  });

  it("does not offer «Cambiar» in the trip currency", async () => {
    serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    expect(screen.queryByText("Cambiar")).toBeNull();
  });
});

describe("ExpenseFormScreen · other currency", () => {
  it("estimates from the last conversion the API returned for that currency", async () => {
    serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("5000");
    await pickCurrency(/JPY/);
    // El resumen trae un gasto en JPY con tipo 0,006055555556: 5.000 ¥ son 30,28 €.
    expect(await screen.findByText("≈ 30,28 € al cambio del día")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cambiar" })).toBeTruthy();
  });

  it("says «al cambio del día» without a figure when there is no earlier conversion", async () => {
    serve({ [`GET ${base}/gastos`]: () => reply(200, summaryFixture({ recent: [] })) });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("5000");
    await pickCurrency(/CHF/);
    expect(await screen.findByText("Al cambio del día")).toBeTruthy();
  });

  it("sends what they charged as chargedMinor", async () => {
    const calls = serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("5000");
    await pickCurrency(/JPY/);
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.changeText(screen.getByLabelText("Lo que te cobraron (€)"), "32,10");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(true);
    });
    expect(calls.find((c) => c.key === `POST ${base}/gastos`)?.body).toMatchObject({
      amount: { amountMinor: 5000, currency: "JPY" },
      chargedMinor: 3210,
    });
  });

  it("drops what they charged when the amount changes and says so", async () => {
    const calls = serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("5000");
    await pickCurrency(/JPY/);
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.changeText(screen.getByLabelText("Lo que te cobraron (€)"), "32,10");
    await fireEvent.changeText(amountField(), "6000");
    expect(screen.queryByLabelText("Lo que te cobraron (€)")).toBeNull();
    expect(screen.getByText("Hemos vuelto al cambio del día")).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(true);
    });
    expect(calls.find((c) => c.key === `POST ${base}/gastos`)?.body).not.toHaveProperty(
      "chargedMinor",
    );
  });

  it("keeps what was written when the rate is unavailable", async () => {
    serve({ [`POST ${base}/gastos`]: () => apiError(503, "RATES_UNAVAILABLE") });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("5000");
    await pickCurrency(/JPY/);
    await fireEvent.press(save());
    expect(
      await screen.findByText(
        "No hemos podido obtener el tipo de cambio. Prueba en un momento, o escribe lo que te cobraron",
      ),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("5000")).toBeTruthy();
    expect(screen.getByDisplayValue("Cena en Pontocho")).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
});

describe("ExpenseFormScreen · edit", () => {
  const withLuisGone = () =>
    expenseFixture({
      description: "Ceremonia del té",
      shares: [
        {
          participantId: ME_ID,
          name: "Juanma",
          active: true,
          amount: { amountMinor: 1750, currency: "EUR" },
          converted: { amountMinor: 1750, currency: "EUR" },
        },
        {
          participantId: LUIS_ID,
          name: "Luis",
          active: false,
          amount: { amountMinor: 1750, currency: "EUR" },
          converted: { amountMinor: 1750, currency: "EUR" },
        },
      ],
    });
  const withoutLuis = () => {
    const travelers = travelersFixture();
    return { ...travelers, members: travelers.members.filter((m) => m.participantId !== LUIS_ID) };
  };

  it("keeps whoever left in the split, marked «(ya no está)», and saves without touching it", async () => {
    const calls = serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, withLuisGone()),
      [`GET ${base}/viajeros`]: () => reply(200, withoutLuis()),
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, withLuisGone()),
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    expect(await screen.findByDisplayValue("Ceremonia del té")).toBeTruthy();
    expect(screen.getByText(/Luis/)).toBeTruthy();
    expect(screen.getByText(/\(ya no está\)/)).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)).toBe(true);
    });
    expect(calls.find((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)?.body).toMatchObject({
      amount: { amountMinor: 3500, currency: "EUR" },
      split: { mode: "equal", participants: [ME_ID, LUIS_ID] },
    });
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gasto/${EXPENSE_ID}`);
    });
  });

  it("keeps the original spentAt exactly when only the description changes", async () => {
    const original = "2030-10-14T10:00:00.123Z";
    const calls = serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ spentAt: original })),
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture()),
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Descripción"), "Té con Ana");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)).toBe(true);
    });
    const body = calls.find((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)?.body as {
      spentAt: string;
    };
    expect(body.spentAt).toBe(original);
  });

  it("sends the typed date when it is changed", async () => {
    const calls = serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture()),
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture()),
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Fecha"), "02/11/2030");
    await fireEvent.changeText(screen.getByLabelText("Hora"), "09:05");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)).toBe(true);
    });
    const body = calls.find((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)?.body as {
      spentAt: string;
    };
    expect(new Date(body.spentAt).getTime()).toBe(new Date(2030, 10, 2, 9, 5).getTime());
  });

  it("uses a keyboard that can type the slashes and colons of date and time", async () => {
    serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    expect((await screen.findByLabelText("Fecha")).props.keyboardType).toBe(
      "numbers-and-punctuation",
    );
    expect(screen.getByLabelText("Hora").props.keyboardType).toBe("numbers-and-punctuation");
  });

  it("does not offer someone who already left in a new expense", async () => {
    serve({ [`GET ${base}/viajeros`]: () => reply(200, withoutLuis()) });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await screen.findByLabelText("Importe");
    expect(screen.queryByText(/Luis/)).toBeNull();
  });

  it("prefills from a receipt reading", async () => {
    serve();
    await renderApp(
      <ExpenseFormScreen
        tripId={TRIP_ID}
        prefill={{
          amount: { amountMinor: 3500, currency: "EUR" },
          merchant: "Pontocho",
          date: null,
        }}
      />,
    );
    expect(await screen.findByDisplayValue("35,00")).toBeTruthy();
    expect(screen.getByDisplayValue("Pontocho")).toBeTruthy();
  });
});

describe("ExpenseFormScreen · «Ticket»", () => {
  const withRole = (myRole: "organizer" | "traveler" | "spender" | "viewer") =>
    serve({ [`GET ${base}`]: () => reply(200, tripFixture({ myRole })) });

  it.each(["organizer", "traveler", "spender"] as const)(
    "offers «Ticket» to a %s and opens the scanner",
    async (role) => {
      withRole(role);
      await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Ticket" }));
      expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/escanear`);
    },
  );

  it("does not offer «Ticket» to a viewer", async () => {
    withRole("viewer");
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await screen.findByLabelText("Importe");
    expect(screen.queryByRole("button", { name: "Ticket" })).toBeNull();
  });

  it("does not offer «Ticket» when editing an expense", async () => {
    serve({ [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture()) });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await screen.findByDisplayValue("Ceremonia del té");
    expect(screen.queryByRole("button", { name: "Ticket" })).toBeNull();
  });

  it("keeps a scanned amount editable and saves nothing until «Guardar gasto»", async () => {
    const calls = serve();
    await renderApp(
      <ExpenseFormScreen
        tripId={TRIP_ID}
        prefill={{
          amount: { amountMinor: 5600, currency: "JPY" },
          merchant: "Gion Tea House",
          date: "2030-10-14",
        }}
      />,
    );
    expect(await screen.findByDisplayValue("5.600")).toBeTruthy();
    expect(screen.getByDisplayValue("Gion Tea House")).toBeTruthy();
    expect(screen.getByDisplayValue("14/10/2030")).toBeTruthy();
    expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(false);
    // Una lectura con un dígito mal se corrige a mano.
    await fireEvent.changeText(amountField(), "5.800");
    expect(screen.getByDisplayValue("5.800")).toBeTruthy();
    expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(false);
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(true);
    });
    expect(calls.find((c) => c.key === `POST ${base}/gastos`)?.body).toMatchObject({
      description: "Gion Tea House",
      amount: { amountMinor: 5800, currency: "JPY" },
    });
  });
});

describe("ExpenseFormScreen · offline and conflicts", () => {
  const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  beforeEach(async () => {
    await resetOutbox();
    await setNetwork({ online: true });
  });
  afterEach(async () => {
    await setNetwork({ online: true });
    await resetOutbox();
  });

  it("a new expense goes with an id chosen by the phone (UUID v7)", async () => {
    const calls = serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    const body = calls.find((c) => c.key === `POST ${base}/gastos`)?.body as { id?: string };
    expect(body.id).toMatch(UUID_V7);
  });

  it("an edit goes with the version it was made on (baseVersion)", async () => {
    const calls = serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ version: 4 })),
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ version: 5 })),
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Descripción"), "Té con Ana");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gasto/${EXPENSE_ID}`);
    });
    expect(calls.find((c) => c.key === `PUT ${base}/gastos/${EXPENSE_ID}`)?.body).toMatchObject({
      description: "Té con Ana",
      baseVersion: 4,
    });
  });

  it("offline, saving keeps it in the queue and goes back to Gastos without calling the API", async () => {
    const calls = serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await setNetwork({ online: false });
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(false);
    expect(await outboxOf()).toMatchObject([
      {
        tripId: TRIP_ID,
        kind: "createExpense",
        status: "pending",
        payload: { description: "Cena en Pontocho", amount: { amountMinor: 1000 } },
      },
    ]);
    expect((await outboxOf())[0]?.targetId).toMatch(UUID_V7);
  });

  it("when the network drops while saving (status 0), it goes to the queue", async () => {
    serve({
      [`POST ${base}/gastos`]: () => {
        throw new TypeError("Network request failed");
      },
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    expect(await outboxOf()).toMatchObject([
      { kind: "createExpense", status: "pending", attempted: true },
    ]);
  });

  it("a 408 or 5xx while saving may have arrived: it goes to the queue as sent (attempted)", async () => {
    const calls = serve({ [`POST ${base}/gastos`]: () => apiError(502, "BAD_GATEWAY") });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/gastos`);
    });
    expect(await outboxOf()).toMatchObject([
      { kind: "createExpense", status: "pending", attempted: true },
    ]);
    // Con red, la cola no se queda esperando: se lanza la sincronización (reenvío del mismo gasto).
    await waitFor(() => {
      expect(calls.filter((call) => call.key === `POST ${base}/gastos`).length).toBeGreaterThan(1);
    });
  });

  it("saving again by hand after an error sends the same expense id (no repeated expense)", async () => {
    let first = true;
    const calls = serve({
      [`POST ${base}/gastos`]: () => {
        if (!first) return reply(201, expenseFixture());
        first = false;
        return apiError(403, "FORBIDDEN");
      },
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("10,00");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.filter((c) => c.key === `POST ${base}/gastos`)).toHaveLength(1);
    });
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    const ids = calls
      .filter((c) => c.key === `POST ${base}/gastos`)
      .map((c) => (c.body as { id: string }).id);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it("an edit someone else changed meanwhile says so and waits in «Cambios por revisar»", async () => {
    const current = expenseFixture({ version: 5, description: "Té de Ana" });
    serve({
      [`GET ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ version: 4 })),
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () =>
        reply(409, { error: { code: "EXPENSE_CHANGED", message: "", details: { current } } }),
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} expenseId={EXPENSE_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Descripción"), "Té con Ana");
    await fireEvent.press(save());
    expect(
      await screen.findByText(
        "Otra persona cambió este gasto mientras lo editabas. Lo tienes en «Cambios por revisar».",
      ),
    ).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(await outboxOf()).toMatchObject([
      {
        kind: "updateExpense",
        baseVersion: 4,
        status: "review",
        review: { reason: "changed", current },
      },
    ]);
  });

  it("offline in another currency with no saved rate asks for what they charged", async () => {
    const calls = serve({
      [`GET ${base}/gastos`]: () => reply(200, summaryFixture({ recent: [] })),
    });
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    await fill("5000");
    await pickCurrency(/USD/);
    await setNetwork({ online: false });
    await fireEvent.press(save());
    expect(
      await screen.findByText(
        "Sin conexión no tenemos el cambio de USD: escribe lo que te cobraron.",
      ),
    ).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(await outboxOf()).toEqual([]);
    expect(calls.some((c) => c.key === `POST ${base}/gastos`)).toBe(false);
  });
});

describe("ExpenseFormScreen · por qué está apagado «Guardar gasto»", () => {
  it("sin importe dice «Escribe el importe» y con él se enciende", async () => {
    serve();
    await renderApp(<ExpenseFormScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Escribe el importe")).toBeTruthy();
    await fill("10,00");
    expect(screen.queryByText("Escribe el importe")).toBeNull();
    expect(screen.queryByText("Revisa el reparto")).toBeNull();
    await fireEvent.press(screen.getByRole("checkbox", { name: /Juanma/ }));
    await fireEvent.press(screen.getByRole("checkbox", { name: /Ana/ }));
    await fireEvent.press(screen.getByRole("checkbox", { name: /Luis/ }));
    expect(screen.getByText("Revisa el reparto")).toBeTruthy();
  });
});
