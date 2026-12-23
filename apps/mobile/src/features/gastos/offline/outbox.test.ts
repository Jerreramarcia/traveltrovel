import { accountSignedOut } from "../../sinconexion";
import { ANA_ID, expenseFixture, ME_ID, TRIP_ID } from "../testing";
import {
  enqueue,
  forgetOutboxMemory,
  type NewOutboxEntry,
  outboxKey,
  discardReview,
  readOutbox,
  claimNext,
  requeueReview,
  resolveReview,
  updateOutboxEntry,
} from "./outbox";

// La cola de cambios de gastos y pagos: se guarda en el móvil por cuenta y junta los cambios del
// mismo gasto o pago que aún no se han enviado.

type FakeKv = { getItem(key: string): Promise<string | null>; clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const ME = "5b0f2a0e-0000-4000-8000-000000000001";
const OTHER = "5b0f2a0e-0000-4000-8000-000000000002";
const EXPENSE = "0190a000-0000-7000-8000-0000000000c9";
const SETTLEMENT = "0190a000-0000-7000-8000-0000000000d9";

const input = (description: string, amountMinor = 4500) => ({
  description,
  category: "food" as const,
  amount: { amountMinor, currency: "EUR" as const },
  spentAt: "2030-10-14T20:00:00.000Z",
  paidBy: ME_ID,
  stopId: null,
  split: { mode: "equal" as const, participants: [ME_ID, ANA_ID] },
});

const create = (description: string): NewOutboxEntry => ({
  tripId: TRIP_ID,
  kind: "createExpense",
  targetId: EXPENSE,
  payload: input(description),
});
const update = (description: string, baseVersion: number): NewOutboxEntry => ({
  tripId: TRIP_ID,
  kind: "updateExpense",
  targetId: EXPENSE,
  payload: input(description),
  baseVersion,
});
const remove = (baseVersion: number): NewOutboxEntry => ({
  tripId: TRIP_ID,
  kind: "deleteExpense",
  targetId: EXPENSE,
  baseVersion,
});

beforeEach(async () => {
  await kv().clear();
  forgetOutboxMemory();
});

describe("enqueue: reglas de junta", () => {
  it("crear, editar y borrar el mismo gasto sin red no deja nada que enviar", async () => {
    await enqueue(ME, create("Cena"));
    await enqueue(ME, update("Cena en Gion", 1));
    await enqueue(ME, remove(1));
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("crear y editar es crear con el último contenido", async () => {
    await enqueue(ME, create("Cena"));
    await enqueue(ME, update("Cena en Gion", 1));
    const entries = await readOutbox(ME);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "createExpense",
      targetId: EXPENSE,
      status: "pending",
      payload: input("Cena en Gion"),
    });
  });

  it("editar dos veces un gasto es un solo editar con la baseVersion de la primera", async () => {
    await enqueue(ME, update("Cena", 3));
    await enqueue(ME, update("Cena en Gion", 4));
    const entries = await readOutbox(ME);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "updateExpense",
      baseVersion: 3,
      payload: input("Cena en Gion"),
    });
  });

  it("editar y borrar es borrar con la baseVersion de la edición", async () => {
    await enqueue(ME, update("Cena", 3));
    await enqueue(ME, remove(4));
    const entries = await readOutbox(ME);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "deleteExpense", baseVersion: 3 });
    expect(entries[0]?.payload).toBeUndefined();
  });

  it("registrar y deshacer el mismo pago no deja nada", async () => {
    const payment = { from: ANA_ID, to: ME_ID, amountMinor: 500, method: "cash" };
    await enqueue(ME, {
      tripId: TRIP_ID,
      kind: "recordSettlement",
      targetId: SETTLEMENT,
      payload: payment,
    });
    await enqueue(ME, { tripId: TRIP_ID, kind: "undoSettlement", targetId: SETTLEMENT });
    expect(await readOutbox(ME)).toEqual([]);
  });

  it("deshacer un pago ya enviado queda en la cola", async () => {
    await enqueue(ME, { tripId: TRIP_ID, kind: "undoSettlement", targetId: SETTLEMENT });
    expect(await readOutbox(ME)).toMatchObject([{ kind: "undoSettlement", seq: 1 }]);
  });

  it("no junta con una entrada que ya se está enviando: va detrás, en orden", async () => {
    await enqueue(ME, create("Cena"));
    const [sending] = await readOutbox(ME);
    await updateOutboxEntry(ME, sending?.seq ?? 0, { status: "sending" });
    await enqueue(ME, update("Cena en Gion", 1));
    const entries = await readOutbox(ME);
    expect(entries.map((entry) => [entry.seq, entry.kind, entry.status])).toEqual([
      [1, "createExpense", "sending"],
      [2, "updateExpense", "pending"],
    ]);
  });

  it("cambios de gastos distintos van cada uno en su entrada, en el orden en que se hicieron", async () => {
    await enqueue(ME, update("Cena", 3));
    await enqueue(ME, { ...update("Taxi", 1), targetId: "0190a000-0000-7000-8000-0000000000ca" });
    const entries = await readOutbox(ME);
    expect(entries.map((entry) => entry.seq)).toEqual([1, 2]);
    expect(entries.every((entry) => !Number.isNaN(Date.parse(entry.queuedAt)))).toBe(true);
  });
});

describe("almacén", () => {
  it("la cola sobrevive a cerrar la app: se guarda en el móvil, bajo la cuenta", async () => {
    await enqueue(ME, update("Cena", 3));
    expect(await kv().getItem(outboxKey(ME))).not.toBeNull();
    expect(outboxKey(ME)).toBe(`outbox.${ME}.v1`);
    forgetOutboxMemory();
    expect(await readOutbox(ME)).toMatchObject([{ kind: "updateExpense", baseVersion: 3 }]);
  });

  it("una entrada que se estaba enviando al cerrarse la app vuelve a estar pendiente", async () => {
    await enqueue(ME, create("Cena"));
    await updateOutboxEntry(ME, 1, { status: "sending" });
    forgetOutboxMemory();
    expect(await readOutbox(ME)).toMatchObject([{ status: "pending", attempted: true }]);
  });

  it("es por cuenta: otra cuenta del mismo móvil no ve la cola", async () => {
    await enqueue(ME, update("Cena", 3));
    expect(await readOutbox(OTHER)).toEqual([]);
  });

  it("si la sesión caduca la cola espera; si la persona cierra sesión se borra", async () => {
    await enqueue(ME, update("Cena", 3));
    await accountSignedOut(ME, "expired");
    forgetOutboxMemory();
    expect(await readOutbox(ME)).toHaveLength(1);
    await accountSignedOut(ME, "signOut");
    expect(await readOutbox(ME)).toEqual([]);
    expect(await kv().getItem(outboxKey(ME))).toBeNull();
  });
});

describe("enqueue: un cambio que puede estar ya en el servidor (attempted) no se anula", () => {
  const attempted = (entry: NewOutboxEntry): NewOutboxEntry => ({ ...entry, attempted: true });
  const shape = async () =>
    (await readOutbox(ME)).map((entry) => [entry.kind, entry.baseVersion, entry.attempted]);

  it("crear (enviado sin respuesta) + borrar: quedan los dos, en orden", async () => {
    await enqueue(ME, attempted(create("Cena")));
    await enqueue(ME, remove(1));
    expect(await shape()).toEqual([
      ["createExpense", undefined, true],
      ["deleteExpense", 1, undefined],
    ]);
  });

  it("registrar (enviado sin respuesta) + deshacer: quedan los dos, en orden", async () => {
    await enqueue(ME, {
      tripId: TRIP_ID,
      kind: "recordSettlement",
      targetId: SETTLEMENT,
      payload: { from: ANA_ID, to: ME_ID, amountMinor: 500, method: "cash" },
      attempted: true,
    });
    await enqueue(ME, { tripId: TRIP_ID, kind: "undoSettlement", targetId: SETTLEMENT });
    expect((await readOutbox(ME)).map((entry) => entry.kind)).toEqual([
      "recordSettlement",
      "undoSettlement",
    ]);
  });

  it("editar (enviado sin respuesta) + editar o borrar: van detrás, sin juntarse", async () => {
    await enqueue(ME, attempted(update("Cena", 3)));
    await enqueue(ME, update("Cena en Gion", 3));
    await enqueue(ME, remove(3));
    expect(await shape()).toEqual([
      ["updateExpense", 3, true],
      ["deleteExpense", 3, undefined],
    ]);
  });

  it("crear (enviado sin respuesta) + editar: sigue siendo un crear con lo último", async () => {
    await enqueue(ME, attempted(create("Cena")));
    await enqueue(ME, update("Cena en Gion", 1));
    expect(await readOutbox(ME)).toMatchObject([
      { kind: "createExpense", attempted: true, payload: input("Cena en Gion") },
    ]);
  });
});

describe("almacén que falla", () => {
  type Writable = { setItem: jest.Mock };
  const storage = () =>
    jest.requireMock<{ Storage: Writable }>("expo-sqlite/kv-store").Storage.setItem;

  it("si no se puede guardar, la memoria no cambia: lo leído es lo que hay en el disco", async () => {
    await enqueue(ME, update("Cena", 3));
    storage().mockImplementationOnce(() => Promise.reject(new Error("disco lleno")));
    const taxi = { ...update("Taxi", 1), targetId: "0190a000-0000-7000-8000-0000000000ca" };
    await expect(enqueue(ME, taxi)).rejects.toThrow("disco lleno");
    expect(await readOutbox(ME)).toHaveLength(1);
    forgetOutboxMemory();
    expect(await readOutbox(ME)).toHaveLength(1);
  });
});

describe("revisar: volver a la cola o descartar", () => {
  const OTHER_EXPENSE = "0190a000-0000-7000-8000-0000000000ca";
  const shape = async () =>
    (await readOutbox(ME)).map((entry) => [entry.seq, entry.kind, entry.status, entry.targetId]);

  it("requeueReview deja la entrada pendiente, sin su revisión ni sus fallos, con la versión nueva", async () => {
    await enqueue(ME, update("Cena", 1));
    await updateOutboxEntry(ME, 1, {
      status: "review",
      failures: 5,
      review: { reason: "rejected", status: 503, code: "X" },
    });
    await requeueReview(ME, 1, { baseVersion: 4 });
    const [entry] = await readOutbox(ME);
    expect(entry).toMatchObject({ status: "pending", baseVersion: 4 });
    expect(entry).not.toHaveProperty("review");
    expect(entry).not.toHaveProperty("failures");
  });

  it("discardReview quita la entrada y lo que se encoló después para el mismo gasto", async () => {
    await enqueue(ME, create("Cena"));
    await enqueue(ME, { ...create("Taxi"), targetId: OTHER_EXPENSE });
    await updateOutboxEntry(ME, 1, {
      status: "review",
      review: { reason: "rejected", status: 403, code: "FORBIDDEN" },
    });
    // Después de pasar a revisión ya no se junta: va detrás, como un cambio más del mismo gasto.
    await enqueue(ME, update("Cena en Gion", 1));
    await enqueue(ME, remove(1));
    expect((await shape()).map((row) => row[1])).toEqual([
      "createExpense",
      "createExpense",
      "deleteExpense",
    ]);
    await discardReview(ME, 1);
    expect(await shape()).toEqual([[2, "createExpense", "pending", OTHER_EXPENSE]]);
  });

  it("discardReview sin dependientes solo quita esa entrada", async () => {
    await enqueue(ME, create("Cena"));
    await updateOutboxEntry(ME, 1, {
      status: "review",
      review: { reason: "duplicate", otherIds: [OTHER_EXPENSE] },
    });
    await enqueue(ME, update("Cena en Gion", 2));
    await discardReview(ME, 1, { dependents: false });
    expect(await shape()).toEqual([[2, "updateExpense", "pending", EXPENSE]]);
  });
});

describe("resolveReview: de una vez", () => {
  const OTHER_EXPENSE = "0190a000-0000-7000-8000-0000000000ca";
  const failNextWrite = () =>
    jest
      .requireMock<{ Storage: { setItem: jest.Mock } }>("expo-sqlite/kv-store")
      .Storage.setItem.mockImplementationOnce(() => Promise.reject(new Error("disco lleno")));

  it("añade lo nuevo y quita lo revisado, con lo que dependía de ello, en un solo guardado", async () => {
    await enqueue(ME, update("Cena", 1));
    await updateOutboxEntry(ME, 1, {
      status: "review",
      review: { reason: "deleted", deletedBy: "Ana" },
    });
    await enqueue(ME, update("Cena 2", 1));
    await resolveReview(ME, 1, { append: { ...create("Cena"), targetId: OTHER_EXPENSE } });
    expect(await readOutbox(ME)).toMatchObject([
      { seq: 3, kind: "createExpense", targetId: OTHER_EXPENSE, status: "pending" },
    ]);
  });

  it("si no se puede guardar, no queda a medias: ni lo nuevo ni nada quitado", async () => {
    await enqueue(ME, update("Cena", 1));
    await updateOutboxEntry(ME, 1, {
      status: "review",
      review: { reason: "deleted", deletedBy: "Ana" },
    });
    failNextWrite();
    await expect(
      resolveReview(ME, 1, { append: { ...create("Cena"), targetId: OTHER_EXPENSE } }),
    ).rejects.toThrow("disco lleno");
    expect(await readOutbox(ME)).toMatchObject([{ seq: 1, status: "review" }]);
    forgetOutboxMemory();
    expect(await readOutbox(ME)).toMatchObject([{ seq: 1, status: "review" }]);
  });
});

describe("claimNext: lo posterior de un gasto por revisar espera", () => {
  it("salta lo pendiente del mismo gasto detrás de una revisión y coge lo de otros gastos", async () => {
    await enqueue(ME, update("Cena", 1));
    await updateOutboxEntry(ME, 1, {
      status: "review",
      review: { reason: "changed", current: expenseFixture() },
    });
    await enqueue(ME, update("Cena 2", 1));
    await enqueue(ME, { ...update("Taxi", 1), targetId: "0190a000-0000-7000-8000-0000000000ca" });
    expect(await claimNext(ME)).toMatchObject({ seq: 3, kind: "updateExpense" });
    expect(await claimNext(ME)).toBeNull();
  });
});
