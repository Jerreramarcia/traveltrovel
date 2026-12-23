import { QueryClient } from "@tanstack/react-query";
import { sessionStore } from "../../../lib/session";
import { apiError, installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { ANA_ID, expenseFixture, ME_ID, travelersFixture, TRIP_ID } from "../testing";
import { balancesKey, expensesSummaryKey } from "../useExpenses";
import {
  enqueue,
  forgetOutboxMemory,
  type NewOutboxEntry,
  readOutbox,
  requeueReview,
  updateOutboxEntry,
} from "./outbox";
import { MAX_TRANSIENT_FAILURES, syncOutbox } from "./syncOutbox";
import { travelersQueryKey } from "../../grupo";

// Enviar la cola al volver la red: en orden, uno a uno, y lo que el servidor no acepta queda por
// revisar con su motivo. Nunca se pierde ni se duplica un cambio sin que la persona lo sepa.

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const session = sessionFixture();
const ME = session.user.id;
const base = `/v1/viajes/${TRIP_ID}`;
const A = "0190a000-0000-7000-8000-0000000000c9";
const B = "0190a000-0000-7000-8000-0000000000ca";
const S = "0190a000-0000-7000-8000-0000000000d9";

const input = (description: string) => ({
  description,
  category: "food" as const,
  amount: { amountMinor: 4500, currency: "EUR" as const },
  spentAt: "2030-10-14T20:00:00.000Z",
  paidBy: ME_ID,
  stopId: null,
  split: { mode: "equal" as const, participants: [ME_ID, ANA_ID] },
});
/** El gasto B en el servidor, versión 3, con `input(description)` ya aplicado. */
const landedEdit = (description: string) => {
  const fixture = expenseFixture();
  const share = (participantId: string) => ({
    participantId,
    name: participantId === ME_ID ? "Juanma" : "Ana",
    active: true,
    amount: { amountMinor: 2250, currency: "EUR" as const },
    converted: { amountMinor: 2250, currency: "EUR" as const },
  });
  return expenseFixture({
    id: B,
    version: 3,
    description,
    category: "food",
    amount: { amountMinor: 4500, currency: "EUR" },
    converted: { amountMinor: 4500, currency: "EUR" },
    spentAt: "2030-10-14T20:00:00.000Z",
    paidBy: { ...fixture.paidBy, participantId: ME_ID },
    stopId: null,
    splitMode: "equal",
    shares: [share(ME_ID), share(ANA_ID)],
  });
};
const create = (targetId: string, description = "Cena"): NewOutboxEntry => ({
  tripId: TRIP_ID,
  kind: "createExpense",
  targetId,
  payload: input(description),
});
const update = (targetId: string, description: string, baseVersion: number): NewOutboxEntry => ({
  tripId: TRIP_ID,
  kind: "updateExpense",
  targetId,
  payload: input(description),
  baseVersion,
});
const payment: NewOutboxEntry = {
  tripId: TRIP_ID,
  kind: "recordSettlement",
  targetId: S,
  payload: {
    from: ANA_ID,
    to: ME_ID,
    amountMinor: 500,
    method: "cash",
    recordedAt: "2030-10-14T21:00:00.000Z",
  },
};

const created =
  (id: string, possibleDuplicateOf: string[] = []) =>
  () =>
    reply(201, { ...expenseFixture({ id }), possibleDuplicateOf });
const noNetwork = () => {
  throw new TypeError("Network request failed");
};

beforeEach(async () => {
  await kv().clear();
  forgetOutboxMemory();
  await sessionStore.save(session);
});

describe("syncOutbox", () => {
  it("envía en orden de llegada; si la red cae en la segunda, la segunda y la tercera esperan en orden", async () => {
    await enqueue(ME, create(A));
    await enqueue(ME, update(B, "Taxi", 2));
    await enqueue(ME, payment);
    const calls = installFakeApi({
      [`POST ${base}/gastos`]: created(A),
      [`PUT ${base}/gastos/${B}`]: noNetwork,
      [`POST ${base}/pagos`]: () => reply(201, {}),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => call.key)).toEqual([
      `POST ${base}/gastos`,
      `PUT ${base}/gastos/${B}`,
    ]);
    expect(calls[0]?.body).toMatchObject({ ...input("Cena"), id: A });
    expect(calls[1]?.body).toMatchObject({ ...input("Taxi"), baseVersion: 2 });
    const left = await readOutbox(ME);
    expect(left.map((entry) => [entry.seq, entry.kind, entry.status])).toEqual([
      [2, "updateExpense", "pending"],
      [3, "recordSettlement", "pending"],
    ]);
  });

  it("crear, editar y borrar el mismo gasto sin red no envía nada", async () => {
    await enqueue(ME, create(A));
    await enqueue(ME, update(A, "Cena en Gion", 1));
    await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: A, baseVersion: 1 });
    const calls = installFakeApi({});
    await syncOutbox(ME);
    expect(calls).toEqual([]);
  });

  it("editar dos veces un gasto existente envía un solo PUT con la baseVersion de la primera", async () => {
    await enqueue(ME, update(B, "Taxi", 2));
    await enqueue(ME, update(B, "Taxi al templo", 3));
    const calls = installFakeApi({
      [`PUT ${base}/gastos/${B}`]: () => reply(200, expenseFixture({ id: B, version: 3 })),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => call.key)).toEqual([`PUT ${base}/gastos/${B}`]);
    expect(calls[0]?.body).toMatchObject({ description: "Taxi al templo", baseVersion: 2 });
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("borrar manda la baseVersion y deshacer un pago va a su ruta", async () => {
    await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: B, baseVersion: 4 });
    await enqueue(ME, { tripId: TRIP_ID, kind: "undoSettlement", targetId: S });
    const calls = installFakeApi({
      [`DELETE ${base}/gastos/${B}`]: () => reply(204),
      [`DELETE ${base}/pagos/${S}`]: () => reply(204),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => `${call.key}${call.search}`)).toEqual([
      `DELETE ${base}/gastos/${B}?baseVersion=4`,
      `DELETE ${base}/pagos/${S}`,
    ]);
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("un pago va con su id y su hora; si parece repetido queda por revisar", async () => {
    await enqueue(ME, payment);
    const calls = installFakeApi({
      [`POST ${base}/pagos`]: () => reply(201, { id: S, possibleDuplicateOf: [B] }),
    });
    await syncOutbox(ME);
    expect(calls[0]?.body).toEqual({ ...(payment.payload as object), id: S });
    expect(await readOutbox(ME)).toMatchObject([
      {
        kind: "recordSettlement",
        status: "review",
        review: { reason: "duplicate", otherIds: [B] },
      },
    ]);
  });

  it("lo que el servidor no acepta queda por revisar con su motivo, y sigue con lo demás", async () => {
    const current = expenseFixture({ id: B, version: 5, description: "Taxi de Ana" });
    await enqueue(ME, create(A));
    await enqueue(ME, update(B, "Taxi", 2));
    await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: S, baseVersion: 1 });
    await enqueue(ME, create("0190a000-0000-7000-8000-0000000000cb"));
    await enqueue(ME, create("0190a000-0000-7000-8000-0000000000cc"));
    installFakeApi({
      [`POST ${base}/gastos`]: (() => {
        const answers = [
          created(A, [B]),
          () => apiError(403, "FORBIDDEN"),
          () => apiError(422, "SPLIT_MISMATCH"),
        ];
        return () => (answers.shift() ?? noNetwork)();
      })(),
      [`PUT ${base}/gastos/${B}`]: () =>
        reply(409, { error: { code: "EXPENSE_CHANGED", message: "", details: { current } } }),
      [`DELETE ${base}/gastos/${S}`]: () =>
        reply(410, {
          error: { code: "EXPENSE_DELETED", message: "", details: { deletedBy: { name: "Ana" } } },
        }),
    });
    await syncOutbox(ME);
    const reviews = (await readOutbox(ME)).map((entry) => [entry.status, entry.review]);
    expect(reviews).toEqual([
      ["review", { reason: "duplicate", otherIds: [B] }],
      ["review", { reason: "changed", current }],
      ["review", { reason: "deleted", deletedBy: "Ana" }],
      ["review", { reason: "rejected", status: 403, code: "FORBIDDEN" }],
      ["review", { reason: "rejected", status: 422, code: "SPLIT_MISMATCH" }],
    ]);
  });

  it("un error del servidor (5xx) para la cola sin perder nada", async () => {
    await enqueue(ME, create(A));
    await enqueue(ME, payment);
    const calls = installFakeApi({
      [`POST ${base}/gastos`]: () => apiError(500, "INTERNAL"),
    });
    await syncOutbox(ME);
    expect(calls).toHaveLength(1);
    expect((await readOutbox(ME)).map((entry) => entry.status)).toEqual(["pending", "pending"]);
  });

  it("un 408 o un 5xx pudo llegar al servidor: la entrada queda como enviada (attempted)", async () => {
    for (const status of [408, 500, 502, 504]) {
      await kv().clear();
      forgetOutboxMemory();
      await enqueue(ME, create(A));
      installFakeApi({ [`POST ${base}/gastos`]: () => apiError(status, "X") });
      await syncOutbox(ME);
      expect(await readOutbox(ME)).toMatchObject([
        { status: "pending", attempted: true, failures: 1 },
      ]);
    }
  });

  it("crear (502 tras llegar) y borrar sin red: no se anulan, manda el POST y luego el DELETE", async () => {
    await enqueue(ME, create(A));
    installFakeApi({ [`POST ${base}/gastos`]: () => apiError(502, "BAD_GATEWAY") });
    await syncOutbox(ME);
    await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: A, baseVersion: 1 });
    expect(await readOutbox(ME)).toHaveLength(2);
  });

  it("un 429 se rechaza antes del caso de uso: ni attempted ni fallo, y avisa de cuándo reintentar", async () => {
    await enqueue(ME, create(A));
    installFakeApi({
      [`POST ${base}/gastos`]: () =>
        new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "" } }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "60" },
        }),
    });
    const onRateLimited = jest.fn();
    for (let attempt = 0; attempt < MAX_TRANSIENT_FAILURES + 2; attempt++) {
      await syncOutbox(ME, { onRateLimited });
    }
    const [entry] = await readOutbox(ME);
    expect(entry?.status).toBe("pending");
    expect(entry?.failures).toBeUndefined();
    expect(entry?.attempted).toBeUndefined();
    expect(onRateLimited).toHaveBeenCalledTimes(MAX_TRANSIENT_FAILURES + 2);
    expect(onRateLimited).toHaveBeenLastCalledWith(60);
  });

  it("un 429 sin Retry-After avisa sin segundos", async () => {
    await enqueue(ME, create(A));
    installFakeApi({ [`POST ${base}/gastos`]: () => apiError(429, "RATE_LIMITED") });
    const onRateLimited = jest.fn();
    await syncOutbox(ME, { onRateLimited });
    expect(onRateLimited).toHaveBeenCalledWith(undefined);
  });

  it("ID_CONFLICT de una creación nunca enviada queda rechazada", async () => {
    await enqueue(ME, create(A));
    installFakeApi({ [`POST ${base}/gastos`]: () => apiError(409, "ID_CONFLICT") });
    await syncOutbox(ME);
    expect(await readOutbox(ME)).toMatchObject([
      { status: "review", review: { reason: "rejected", status: 409, code: "ID_CONFLICT" } },
    ]);
  });

  it("ID_CONFLICT de una creación propia que ya llegó (se perdió la respuesta) se manda como edición", async () => {
    await enqueue(ME, create(A));
    installFakeApi({ [`POST ${base}/gastos`]: noNetwork });
    await syncOutbox(ME);
    // Sin red, la persona la edita: se junta con la creación, que el servidor ya tenía.
    await enqueue(ME, update(A, "Cena en Gion", 1));
    const calls = installFakeApi({
      [`POST ${base}/gastos`]: () => apiError(409, "ID_CONFLICT"),
      [`PUT ${base}/gastos/${A}`]: () => reply(200, expenseFixture({ id: A, version: 2 })),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => call.key)).toEqual([
      `POST ${base}/gastos`,
      `PUT ${base}/gastos/${A}`,
    ]);
    expect(calls[1]?.body).toMatchObject({ description: "Cena en Gion", baseVersion: 1 });
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("tras enviar una creación, la edición que iba detrás parte de la versión que devolvió", async () => {
    await enqueue(ME, create(A));
    // La creación ya se estaba enviando cuando llegó la edición: no se juntan.
    await updateOutboxEntry(ME, 1, { status: "sending" });
    await enqueue(ME, update(A, "Cena en Gion", 1));
    await updateOutboxEntry(ME, 1, { status: "pending" });
    const calls = installFakeApi({
      [`POST ${base}/gastos`]: () =>
        reply(201, { ...expenseFixture({ id: A, version: 3 }), possibleDuplicateOf: [] }),
      [`PUT ${base}/gastos/${A}`]: () => reply(200, expenseFixture({ id: A, version: 4 })),
    });
    await syncOutbox(ME);
    expect(calls[1]?.body).toMatchObject({ baseVersion: 3 });
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("no envía nada si la sesión del móvil es de otra cuenta", async () => {
    await enqueue(ME, create(A));
    await sessionStore.save(sessionFixture({ user: { id: "otra", emailVerified: true } }));
    const calls = installFakeApi({});
    await syncOutbox(ME);
    expect(calls).toEqual([]);
    expect(await readOutbox(ME)).toHaveLength(1);
  });

  it("al acabar, recarga los gastos y saldos del viaje", async () => {
    await enqueue(ME, payment);
    installFakeApi({
      [`POST ${base}/pagos`]: () => reply(201, { id: S, possibleDuplicateOf: [] }),
    });
    const queryClient = new QueryClient();
    queryClient.setQueryData(balancesKey(TRIP_ID), { stale: true });
    queryClient.setQueryData(expensesSummaryKey(TRIP_ID), { stale: true });
    await syncOutbox(ME, { queryClient });
    expect(queryClient.getQueryState(balancesKey(TRIP_ID))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(expensesSummaryKey(TRIP_ID))?.isInvalidated).toBe(true);
  });

  it("sin tipo de cambio para ese gasto (503 RATES_UNAVAILABLE) queda rechazado y la cola sigue", async () => {
    await enqueue(ME, create(A));
    await enqueue(ME, payment);
    installFakeApi({
      [`POST ${base}/gastos`]: () => apiError(503, "RATES_UNAVAILABLE"),
      [`POST ${base}/pagos`]: () => reply(201, { id: S, possibleDuplicateOf: [] }),
    });
    await syncOutbox(ME);
    expect(await readOutbox(ME)).toMatchObject([
      {
        kind: "createExpense",
        status: "review",
        review: { reason: "rejected", status: 503, code: "RATES_UNAVAILABLE" },
      },
    ]);
  });

  it(`un fallo pasajero que se repite ${String(MAX_TRANSIENT_FAILURES)} veces deja de bloquear la cola`, async () => {
    await enqueue(ME, create(A));
    await enqueue(ME, payment);
    const calls = installFakeApi({
      [`POST ${base}/gastos`]: () => apiError(500, "INTERNAL"),
      [`POST ${base}/pagos`]: () => reply(201, { id: S, possibleDuplicateOf: [] }),
    });
    for (let attempt = 1; attempt < MAX_TRANSIENT_FAILURES; attempt++) await syncOutbox(ME);
    expect(await readOutbox(ME)).toMatchObject([
      { kind: "createExpense", status: "pending", failures: MAX_TRANSIENT_FAILURES - 1 },
      { kind: "recordSettlement", status: "pending" },
    ]);
    await syncOutbox(ME);
    expect(await readOutbox(ME)).toMatchObject([
      {
        kind: "createExpense",
        status: "review",
        review: { reason: "rejected", status: 500, code: "INTERNAL" },
      },
    ]);
    expect(calls.filter((call) => call.key === `POST ${base}/pagos`)).toHaveLength(1);
  });

  it("sin red no cuenta como fallo: la cola espera lo que haga falta", async () => {
    await enqueue(ME, create(A));
    installFakeApi({ [`POST ${base}/gastos`]: noNetwork });
    for (let attempt = 0; attempt < MAX_TRANSIENT_FAILURES + 2; attempt++) await syncOutbox(ME);
    const [entry] = await readOutbox(ME);
    expect(entry?.status).toBe("pending");
    expect(entry?.failures).toBeUndefined();
  });

  it("crear (se perdió la respuesta) y borrar sin red: manda el POST y luego el DELETE", async () => {
    await enqueue(ME, create(A));
    installFakeApi({ [`POST ${base}/gastos`]: noNetwork });
    await syncOutbox(ME);
    await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: A, baseVersion: 1 });
    const calls = installFakeApi({
      [`POST ${base}/gastos`]: created(A),
      [`DELETE ${base}/gastos/${A}`]: () => reply(204),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => `${call.key}${call.search}`)).toEqual([
      `POST ${base}/gastos`,
      `DELETE ${base}/gastos/${A}?baseVersion=1`,
    ]);
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("registrar (se perdió la respuesta) y deshacer sin red: manda el POST y luego el DELETE", async () => {
    await enqueue(ME, payment);
    installFakeApi({ [`POST ${base}/pagos`]: noNetwork });
    await syncOutbox(ME);
    await enqueue(ME, { tripId: TRIP_ID, kind: "undoSettlement", targetId: S });
    const calls = installFakeApi({
      [`POST ${base}/pagos`]: () => reply(201, { id: S, possibleDuplicateOf: [] }),
      [`DELETE ${base}/pagos/${S}`]: () => reply(204),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => call.key)).toEqual([
      `POST ${base}/pagos`,
      `DELETE ${base}/pagos/${S}`,
    ]);
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("editar (llegó sin respuesta) y volver a editar: la primera ya está; la segunda parte de ella", async () => {
    await enqueue(ME, update(B, "Taxi", 2));
    installFakeApi({ [`PUT ${base}/gastos/${B}`]: noNetwork });
    await syncOutbox(ME);
    await enqueue(ME, update(B, "Taxi al templo", 2));
    // El servidor ya tiene la primera edición (versión 3), hecha por ti.
    const landed = landedEdit("Taxi");
    const calls = installFakeApi({
      [`PUT ${base}/gastos/${B}`]: (() => {
        let first = true;
        return () => {
          if (!first) return reply(200, { ...landed, version: 4 });
          first = false;
          return reply(409, {
            error: { code: "EXPENSE_CHANGED", message: "", details: { current: landed } },
          });
        };
      })(),
    });
    await syncOutbox(ME);
    expect(calls.map((call) => call.body)).toEqual([
      expect.objectContaining({ description: "Taxi", baseVersion: 2 }),
      expect.objectContaining({ description: "Taxi al templo", baseVersion: 3 }),
    ]);
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("editar (enviado sin respuesta) y 409 con otra cosa: queda por revisar", async () => {
    await enqueue(ME, update(B, "Taxi", 2));
    installFakeApi({ [`PUT ${base}/gastos/${B}`]: noNetwork });
    await syncOutbox(ME);
    const theirs = landedEdit("Taxi de Ana");
    installFakeApi({
      [`PUT ${base}/gastos/${B}`]: () =>
        reply(409, {
          error: { code: "EXPENSE_CHANGED", message: "", details: { current: theirs } },
        }),
    });
    await syncOutbox(ME);
    expect(await readOutbox(ME)).toMatchObject([
      { status: "review", review: { reason: "changed", current: theirs } },
    ]);
  });

  describe("borrar (se perdió la respuesta) y 410 al reenviarlo", () => {
    const deletedBy = (name: string) => () =>
      reply(410, {
        error: { code: "EXPENSE_DELETED", message: "", details: { deletedBy: { name } } },
      });
    const withMe = () => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(travelersQueryKey(TRIP_ID), travelersFixture());
      return queryClient;
    };

    it("si lo borraste tú (tu borrado llegó), está hecho", async () => {
      await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: B, baseVersion: 2 });
      installFakeApi({ [`DELETE ${base}/gastos/${B}`]: noNetwork });
      await syncOutbox(ME);
      installFakeApi({ [`DELETE ${base}/gastos/${B}`]: deletedBy("Juanma") });
      await syncOutbox(ME, { queryClient: withMe() });
      expect(await readOutbox(ME)).toEqual([]);
    });

    it("si lo borró otra persona, queda por revisar", async () => {
      await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: B, baseVersion: 2 });
      installFakeApi({ [`DELETE ${base}/gastos/${B}`]: noNetwork });
      await syncOutbox(ME);
      installFakeApi({ [`DELETE ${base}/gastos/${B}`]: deletedBy("Ana") });
      await syncOutbox(ME, { queryClient: withMe() });
      expect(await readOutbox(ME)).toMatchObject([
        { status: "review", review: { reason: "deleted", deletedBy: "Ana" } },
      ]);
    });

    it("un borrado nunca enviado con 410 queda por revisar aunque el nombre coincida", async () => {
      await enqueue(ME, { tripId: TRIP_ID, kind: "deleteExpense", targetId: B, baseVersion: 2 });
      installFakeApi({ [`DELETE ${base}/gastos/${B}`]: deletedBy("Juanma") });
      await syncOutbox(ME, { queryClient: withMe() });
      expect(await readOutbox(ME)).toMatchObject([{ review: { reason: "deleted" } }]);
    });
  });

  it("si algo falla tras enviar (el almacén no guarda), la entrada vuelve a pendiente, nunca se queda «enviando»", async () => {
    await enqueue(ME, payment);
    const setItem = jest.requireMock<{ Storage: { setItem: jest.Mock } }>("expo-sqlite/kv-store")
      .Storage.setItem;
    const original = setItem.getMockImplementation();
    if (original === undefined) throw new Error("almacén falso sin implementación");
    // Marcar «enviando» se guarda; quitarla tras el 201, no.
    setItem
      .mockImplementationOnce(original)
      .mockImplementationOnce(() => Promise.reject(new Error("disco lleno")));
    installFakeApi({
      [`POST ${base}/pagos`]: () => reply(201, { id: S, possibleDuplicateOf: [] }),
    });
    await syncOutbox(ME);
    expect(await readOutbox(ME)).toMatchObject([{ status: "pending", attempted: true }]);
    forgetOutboxMemory();
    expect(await readOutbox(ME)).toMatchObject([{ status: "pending" }]);
  });
});

describe("syncOutbox: lo que va detrás de un cambio por revisar espera", () => {
  it("una edición posterior del mismo gasto no se envía mientras la anterior espera revisión; al resolverla salen las dos en orden", async () => {
    const theirs = landedEdit("Cena en Nishiki");
    await enqueue(ME, update(B, "Cena en Gion", 2));
    await enqueue(ME, update(A, "Taxi", 1));
    const calls = installFakeApi({
      [`PUT ${base}/gastos/${B}`]: (() => {
        let first = true;
        return () => {
          if (!first) return reply(200, landedEdit("Cena en Gion"));
          first = false;
          return reply(409, {
            error: { code: "EXPENSE_CHANGED", message: "", details: { current: theirs } },
          });
        };
      })(),
      [`PUT ${base}/gastos/${A}`]: () => reply(200, { ...landedEdit("Taxi"), id: A, version: 2 }),
    });
    await syncOutbox(ME);
    // Una edición posterior de B, con la misma versión base.
    await enqueue(ME, update(B, "Cena en Gion 2", 3));
    await syncOutbox(ME);
    expect(calls.map((call) => call.key)).toEqual([
      `PUT ${base}/gastos/${B}`,
      `PUT ${base}/gastos/${A}`,
    ]);
    expect((await readOutbox(ME)).map((entry) => [entry.targetId, entry.status])).toEqual([
      [B, "review"],
      [B, "pending"],
    ]);
    await requeueReview(ME, 1, { baseVersion: 3 });
    await syncOutbox(ME);
    expect(calls.filter((call) => call.key === `PUT ${base}/gastos/${B}`)).toHaveLength(3);
    expect(await readOutbox(ME)).toEqual([]);
  });
});
