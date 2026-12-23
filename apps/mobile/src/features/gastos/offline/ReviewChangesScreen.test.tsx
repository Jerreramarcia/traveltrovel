import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { formatMoney } from "@app/shared";
import { installFakeApi, reply } from "../../../lib/testing";
import type { Expense } from "../api";
import {
  ANA_ID,
  balancesFixture,
  eur,
  EXPENSE_ID,
  expenseFixture,
  LUIS_ID,
  ME_ID,
  outboxOf,
  PROFILE_ID,
  renderApp,
  resetOutbox,
  TRIP_ID,
  travelersFixture,
  tripFixture,
} from "../testing";
import { addReview, enqueue, type NewOutboxEntry, type Review } from "./outbox";
import { ReviewChangesScreen } from "./ReviewChangesScreen";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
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
      .requireActual<typeof import("../../../lib/focusEffectMock")>("../../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await resetOutbox();
  await setNetwork({ online: true });
});
afterEach(async () => {
  await setNetwork({ online: true });
  await resetOutbox();
});

const base = `/v1/viajes/${TRIP_ID}`;
const OTHER_EXPENSE = "0190a000-0000-7000-8000-0000000000e9";
const NEW_EXPENSE = "0190a000-0000-7000-8000-0000000000c9";
const PAYMENT = "0190a000-0000-7000-8000-0000000000d9";
const OTHER_PAYMENT = "0190a000-0000-7000-8000-0000000000da";

const input = (description: string, amountMinor = 4500) => ({
  description,
  category: "food" as const,
  amount: eur(amountMinor),
  spentAt: "2030-10-14T20:00:00.000Z",
  paidBy: ME_ID,
  stopId: null,
  split: { mode: "equal" as const, participants: [ME_ID, ANA_ID] },
});

const anasDinner: Expense = expenseFixture({
  id: OTHER_EXPENSE,
  description: "Cena",
  amount: eur(4500),
  converted: eur(4500),
  createdBy: { participantId: ANA_ID, name: "Ana" },
});

function serve(extra: Record<string, () => Response | Promise<Response>> = {}) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/gastos/lista`]: () => reply(200, { expenses: [anasDinner] }),
    [`GET ${base}/saldos`]: () =>
      reply(
        200,
        balancesFixture({
          settlements: [
            {
              id: OTHER_PAYMENT,
              from: LUIS_ID,
              to: ME_ID,
              amount: eur(1000),
              method: "cash",
              recordedAt: "2030-10-15T21:00:00.000Z",
              createdBy: { participantId: ANA_ID, name: "Ana" },
              createdAt: "2030-10-15T21:00:00.000Z",
            },
          ],
        }),
      ),
    [`GET ${base}/gastos`]: () => reply(404, { error: { code: "NOT_FOUND", message: "" } }),
    ...extra,
  });
}

const render = () => renderApp(<ReviewChangesScreen tripId={TRIP_ID} />);
const press = async (name: string) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const queue = (entry: NewOutboxEntry, review: Review) => addReview(PROFILE_ID, entry, review);
const create: NewOutboxEntry = {
  tripId: TRIP_ID,
  kind: "createExpense",
  targetId: NEW_EXPENSE,
  payload: input("Cena"),
};
const edit = (baseVersion = 1): NewOutboxEntry => ({
  tripId: TRIP_ID,
  kind: "updateExpense",
  targetId: EXPENSE_ID,
  payload: input("Cena en Gion", 6000),
  baseVersion,
});
const remove: NewOutboxEntry = {
  tripId: TRIP_ID,
  kind: "deleteExpense",
  targetId: EXPENSE_ID,
  baseVersion: 1,
};
const payment: NewOutboxEntry = {
  tripId: TRIP_ID,
  kind: "recordSettlement",
  targetId: PAYMENT,
  payload: {
    from: LUIS_ID,
    to: ME_ID,
    amountMinor: 1000,
    method: "cash",
    recordedAt: "2030-10-15T21:00:00.000Z",
  },
};
const theirs = expenseFixture({ version: 3, description: "Cena en Nishiki", amount: eur(5500) });

describe("ReviewChangesScreen: repetido", () => {
  it("«Borrar el mío» borra el gasto recién creado por la cola y quita el aviso", async () => {
    const calls = serve({ [`DELETE ${base}/gastos/${NEW_EXPENSE}`]: () => reply(204) });
    await queue(create, { reason: "duplicate", otherIds: [OTHER_EXPENSE] });
    await render();
    expect(await screen.findByText(/Ana ya apuntó Cena, 45,00 €\. ¿Es el mismo\?/)).toBeTruthy();
    await press("Borrar el mío");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`DELETE ${base}/gastos/${NEW_EXPENSE}`);
    });
    expect(await outboxOf()).toEqual([]);
  });

  it("«Borrar el mío» descarta la edición retenida detrás y borra sobre la versión creada", async () => {
    const calls = serve({
      [`PUT ${base}/gastos/${NEW_EXPENSE}`]: () => reply(200, expenseFixture({ version: 2 })),
      [`DELETE ${base}/gastos/${NEW_EXPENSE}`]: () => reply(204),
    });
    await queue(create, { reason: "duplicate", otherIds: [OTHER_EXPENSE] });
    // Una edición del gasto recién creado, retenida detrás del aviso.
    await enqueue(PROFILE_ID, { ...edit(1), targetId: NEW_EXPENSE });
    await render();
    await press("Borrar el mío");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    // Sin PUT inútil; el borrado va sobre la versión 1: si otra persona lo editó, 409 y se pregunta.
    expect(
      calls
        .filter((call) => call.key.endsWith(NEW_EXPENSE))
        .map((call) => `${call.key}${call.search}`),
    ).toEqual([`DELETE ${base}/gastos/${NEW_EXPENSE}?baseVersion=1`]);
  });

  it("«Son distintos» quita el aviso sin llamar a la API", async () => {
    const calls = serve();
    await queue(create, { reason: "duplicate", otherIds: [OTHER_EXPENSE] });
    await render();
    await press("Son distintos");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    expect(calls.filter((call) => call.key.startsWith("DELETE"))).toEqual([]);
  });

  it("un pago repetido: «Borrar el mío» lo deshace", async () => {
    const calls = serve({ [`DELETE ${base}/pagos/${PAYMENT}`]: () => reply(204) });
    await queue(payment, { reason: "duplicate", otherIds: [OTHER_PAYMENT] });
    await render();
    expect(
      await screen.findByText(/Ana ya registró un pago de 10,00 €\. ¿Es el mismo\?/),
    ).toBeTruthy();
    await press("Borrar el mío");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`DELETE ${base}/pagos/${PAYMENT}`);
    });
    expect(await outboxOf()).toEqual([]);
  });
});

describe("ReviewChangesScreen: otra persona lo cambió", () => {
  it("muestra las dos versiones y «Quedarme la mía» reenvía con la versión actual", async () => {
    const calls = serve({
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture({ version: 4 })),
    });
    await queue(edit(), { reason: "changed", current: theirs });
    await render();
    expect(await screen.findByText(/^Tu versión: Cena en Gion · 60,00 €/)).toBeTruthy();
    expect(screen.getByText(/^Su versión: Cena en Nishiki · 55,00 €/)).toBeTruthy();
    await press("Quedarme la mía");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`PUT ${base}/gastos/${EXPENSE_ID}`);
    });
    const put = calls.find((call) => call.key === `PUT ${base}/gastos/${EXPENSE_ID}`);
    expect(put?.body).toMatchObject({ description: "Cena en Gion", baseVersion: 3 });
    expect(await outboxOf()).toEqual([]);
  });

  it("«Quedarme la suya» descarta lo mío, y lo que dependía de ello, sin llamar a la API", async () => {
    const calls = serve();
    await queue(edit(), { reason: "changed", current: theirs });
    // Un cambio posterior del mismo gasto, aún en la cola.
    await enqueue(PROFILE_ID, { ...edit(1), payload: input("Cena en Gion 2", 6100) });
    await render();
    await press("Quedarme la suya");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    expect(calls.filter((call) => call.key.startsWith("PUT"))).toEqual([]);
  });

  it("sin red, «Quedarme la mía» deja el cambio en la cola sin llamar a la API", async () => {
    const calls = serve();
    await setNetwork({ online: false });
    await queue(edit(), { reason: "changed", current: theirs });
    await render();
    await press("Quedarme la mía");
    await waitFor(async () => {
      expect(await outboxOf()).toMatchObject([{ status: "pending", baseVersion: 3 }]);
    });
    expect(calls.filter((call) => call.key.startsWith("PUT"))).toEqual([]);
  });
});

describe("ReviewChangesScreen: borrar sobre editado", () => {
  it("«Borrarlo igualmente» reenvía el borrado con la versión actual", async () => {
    const calls = serve({ [`DELETE ${base}/gastos/${EXPENSE_ID}`]: () => reply(204) });
    await queue(remove, { reason: "changed", current: theirs });
    await render();
    expect(
      await screen.findByText(/Otra persona cambió este gasto antes de que lo borraras/),
    ).toBeTruthy();
    await press("Borrarlo igualmente");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`DELETE ${base}/gastos/${EXPENSE_ID}`);
    });
    expect(calls.find((call) => call.key.startsWith("DELETE"))?.search).toBe("?baseVersion=3");
    expect(await outboxOf()).toEqual([]);
  });

  it("«Mantenerlo» descarta el borrado", async () => {
    const calls = serve();
    await queue(remove, { reason: "changed", current: theirs });
    await render();
    await press("Mantenerlo");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    expect(calls.filter((call) => call.key.startsWith("DELETE"))).toEqual([]);
  });
});

describe("ReviewChangesScreen: lo borró otra persona", () => {
  it("«Volver a crearlo con tus cambios» crea un gasto con id nuevo y quita el aviso", async () => {
    const calls = serve({
      [`POST ${base}/gastos`]: () =>
        reply(201, { ...expenseFixture({ id: "x" }), possibleDuplicateOf: [] }),
    });
    await queue(edit(), { reason: "deleted", deletedBy: "Ana" });
    await render();
    expect(await screen.findByText("Ana lo borró.")).toBeTruthy();
    await press("Volver a crearlo con tus cambios");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`POST ${base}/gastos`);
    });
    const post = calls.find((call) => call.key === `POST ${base}/gastos`);
    expect(post?.body).toMatchObject({ description: "Cena en Gion" });
    const id = (post?.body as { id: string }).id;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(id).not.toBe(EXPENSE_ID);
    expect(await outboxOf()).toEqual([]);
  });

  it("«Descartar» quita el aviso sin llamar a la API", async () => {
    const calls = serve();
    await queue(edit(), { reason: "deleted", deletedBy: "Ana" });
    await render();
    await press("Descartar");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    expect(calls.filter((call) => call.key.startsWith("POST"))).toEqual([]);
  });
});

describe("ReviewChangesScreen: rechazado", () => {
  it.each([
    [403, "FORBIDDEN", "Ya no puedes editar gastos en este viaje"],
    [404, "NOT_FOUND", "El viaje ya no existe"],
  ])("%s: el motivo en texto y solo «Descartar»", async (status, code, text) => {
    serve();
    await queue(edit(), { reason: "rejected", status, code });
    await render();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("un rechazo de validación o de id solo se descarta", async () => {
    serve();
    await queue(create, { reason: "rejected", status: 409, code: "ID_CONFLICT" });
    await render();
    expect(await screen.findByRole("button", { name: "Descartar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("«Descartar» un gasto nuevo rechazado quita también lo que iba detrás (sin 404 en cascada)", async () => {
    const calls = serve();
    await queue(create, { reason: "rejected", status: 403, code: "FORBIDDEN" });
    await enqueue(PROFILE_ID, { ...edit(1), targetId: NEW_EXPENSE });
    await enqueue(PROFILE_ID, { ...remove, targetId: NEW_EXPENSE });
    await render();
    await press("Descartar");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    expect(calls.filter((call) => /^(POST|PUT|DELETE)/.test(call.key))).toEqual([]);
  });

  it("sin tipo de cambio (503): explica que no está y ofrece «Reintentar» y «Descartar»", async () => {
    const calls = serve({
      [`PUT ${base}/gastos/${EXPENSE_ID}`]: () => reply(200, expenseFixture()),
    });
    await queue(edit(), { reason: "rejected", status: 503, code: "RATES_UNAVAILABLE" });
    await render();
    expect(
      await screen.findByText(/El tipo de cambio de ese día aún no está disponible/),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeTruthy();
    await press("Reintentar");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`PUT ${base}/gastos/${EXPENSE_ID}`);
    });
    expect(await outboxOf()).toEqual([]);
  });

  it("tras fallos del servidor (500): «Reintentar» vuelve a la cola sin los fallos", async () => {
    await setNetwork({ online: false });
    serve();
    await queue(edit(), { reason: "rejected", status: 500, code: "" });
    await render();
    await press("Reintentar");
    await waitFor(async () => {
      expect(await outboxOf()).toMatchObject([{ status: "pending" }]);
    });
    const [entry] = await outboxOf();
    expect(entry).not.toHaveProperty("review");
  });
});

describe("ReviewChangesScreen: vacío", () => {
  it("sin nada por revisar, lo dice", async () => {
    serve();
    await render();
    expect(await screen.findByText("No queda nada por revisar.")).toBeTruthy();
  });

  it("solo enseña los cambios de ese viaje", async () => {
    serve();
    await queue(
      { ...edit(), tripId: "0190a000-0000-7000-8000-0000000009ff" },
      { reason: "deleted", deletedBy: "Ana" },
    );
    await render();
    expect(await screen.findByText("No queda nada por revisar.")).toBeTruthy();
  });

  it("al resolver el último, pasa a vacío", async () => {
    serve();
    await queue(edit(), { reason: "deleted", deletedBy: "Ana" });
    await render();
    await press("Descartar");
    expect(await screen.findByText("No queda nada por revisar.")).toBeTruthy();
  });
});

const failNextWrite = () =>
  jest
    .requireMock<{ Storage: { setItem: jest.Mock } }>("expo-sqlite/kv-store")
    .Storage.setItem.mockImplementationOnce(() => Promise.reject(new Error("disco lleno")));

describe("ReviewChangesScreen: si no se puede guardar", () => {
  it("lo dice, no deja nada a medias y al repetirlo se crea una sola vez", async () => {
    const calls = serve({
      [`POST ${base}/gastos`]: () =>
        reply(201, { ...expenseFixture({ id: "x" }), possibleDuplicateOf: [] }),
    });
    await queue(edit(), { reason: "deleted", deletedBy: "Ana" });
    await render();
    await screen.findByText("Ana lo borró.");
    failNextWrite();
    await press("Volver a crearlo con tus cambios");
    expect(
      await screen.findByText("No pudimos guardar tu decisión. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(await outboxOf()).toMatchObject([{ status: "review", kind: "updateExpense" }]);
    await press("Volver a crearlo con tus cambios");
    await waitFor(async () => {
      expect(await outboxOf()).toEqual([]);
    });
    expect(calls.filter((call) => call.key === `POST ${base}/gastos`)).toHaveLength(1);
  });
});

describe("ReviewChangesScreen: textos y datos", () => {
  it("dice quién cambió el gasto, y «Otra persona» si no consta", async () => {
    serve();
    await queue(edit(), {
      reason: "changed",
      current: expenseFixture({ version: 3, updatedBy: { participantId: ANA_ID, name: "Ana" } }),
    });
    await render();
    expect(
      await screen.findByText("Ana cambió este gasto mientras no tenías conexión."),
    ).toBeTruthy();
  });

  it("sin autor de la edición dice «Otra persona»", async () => {
    serve();
    await queue(edit(), { reason: "changed", current: { ...theirs, updatedBy: null } });
    await render();
    expect(
      await screen.findByText("Otra persona cambió este gasto mientras no tenías conexión."),
    ).toBeTruthy();
  });

  it("enseña en cada versión lo que difiere: quién pagó y entre quién se reparte", async () => {
    serve();
    const current = expenseFixture({
      version: 3,
      description: "Cena en Gion",
      category: "food",
      amount: eur(6000),
      converted: eur(6000),
      paidBy: { participantId: ANA_ID, name: "Ana", active: true },
      shares: [
        {
          participantId: ANA_ID,
          name: "Ana",
          active: true,
          amount: eur(6000),
          converted: eur(6000),
        },
      ],
    });
    await queue(edit(), { reason: "changed", current });
    await render();
    // Mismo texto y importe; cambian el pagador y el reparto.
    expect(
      await screen.findByText(
        "Tu versión: Cena en Gion · 60,00 € · pagó Juanma · entre Ana, Juanma",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("Su versión: Cena en Gion · 60,00 € · pagó Ana · entre Ana"),
    ).toBeTruthy();
  });

  it("el título de un pago usa la moneda del viaje", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture({ currency: "JPY" })),
      [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
      [`GET ${base}/gastos/lista`]: () => reply(200, { expenses: [] }),
      [`GET ${base}/saldos`]: () => reply(200, balancesFixture({ currency: "JPY" })),
    });
    await queue(payment, { reason: "rejected", status: 403, code: "FORBIDDEN" });
    await render();
    expect(
      await screen.findByText(`Pago de ${formatMoney({ amountMinor: 1000, currency: "JPY" })}`),
    ).toBeTruthy();
  });

  it("el repetido enseña lo que escribió esa persona, no lo convertido", async () => {
    const yen = { amountMinor: 1800, currency: "JPY" as const };
    serve({
      [`GET ${base}/gastos/lista`]: () =>
        reply(200, { expenses: [{ ...anasDinner, amount: yen, converted: eur(1090) }] }),
    });
    await queue(create, { reason: "duplicate", otherIds: [OTHER_EXPENSE] });
    await render();
    expect(
      await screen.findByText(`Ana ya apuntó Cena, ${formatMoney(yen)}. ¿Es el mismo?`),
    ).toBeTruthy();
  });

  it("un pago que ya no existe tiene su propio texto", async () => {
    serve();
    await queue(
      { tripId: TRIP_ID, kind: "undoSettlement", targetId: PAYMENT },
      { reason: "deleted", deletedBy: "Ana" },
    );
    await render();
    expect(await screen.findByText("Este pago ya no existe.")).toBeTruthy();
    expect(screen.queryByText("Este gasto ya no existe.")).toBeNull();
  });
});

describe("ReviewChangesScreen: volver a crearlo", () => {
  it("crea con lo último que se editó", async () => {
    const calls = serve({
      [`POST ${base}/gastos`]: () =>
        reply(201, { ...expenseFixture({ id: "x" }), possibleDuplicateOf: [] }),
    });
    await queue(edit(), { reason: "deleted", deletedBy: "Ana" });
    await enqueue(PROFILE_ID, { ...edit(1), payload: input("Cena en Gion 3", 7000) });
    await render();
    await press("Volver a crearlo con tus cambios");
    await waitFor(() => {
      expect(calls.map((call) => call.key)).toContain(`POST ${base}/gastos`);
    });
    expect(calls.find((call) => call.key === `POST ${base}/gastos`)?.body).toMatchObject({
      description: "Cena en Gion 3",
      amount: eur(7000),
    });
  });

  it("si lo último que se pidió fue borrarlo, no se ofrece: solo «Descartar»", async () => {
    serve();
    await queue(edit(), { reason: "deleted", deletedBy: "Ana" });
    await enqueue(PROFILE_ID, { ...remove, baseVersion: 1 });
    await render();
    await screen.findByText("Ana lo borró.");
    expect(screen.queryByRole("button", { name: "Volver a crearlo con tus cambios" })).toBeNull();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeTruthy();
  });
});
