import {
  BalancesSchema,
  ExpenseChangedSchema,
  ExpenseCreatedSchema,
  ExpenseDeletedSchema,
  ExpenseListSchema,
  ExpenseSchema,
  ExpensesSummarySchema,
  ReceiptReadingSchema,
  InvitationSchema,
  SettlementCreatedSchema,
  SettlementSchema,
  TravelersSchema,
  TripRatesSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const TRIP = {
  name: "Kioto en grupo",
  destination: {
    name: "Kioto",
    address: "Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  startDate: "2026-12-14",
  endDate: "2026-12-24",
  currency: "EUR",
};

async function setup(options: { receiptReadsPerDay?: number } = {}) {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const logged: string[] = [];
  const app = createApp({
    config: testConfig(
      options.receiptReadsPerDay === undefined
        ? {}
        : { receiptReadsPerDay: options.receiptReadsPerDay },
    ),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: {
      info(msg, fields) {
        logged.push(msg + JSON.stringify(fields ?? {}));
      },
      error(msg, fields) {
        logged.push(msg + JSON.stringify(fields ?? {}));
      },
    },
    ...identidad,
    now: () => identidad.clock.now,
  });

  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    const me = await call("GET", "/v1/perfil/yo", session.value.accessToken);
    return { token: session.value.accessToken, profileId: (await me.json<{ id: string }>()).id };
  }

  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const sol = await person("sol@example.test", "Sol");
  const vera = await person("vera@example.test", "Vera");
  const zed = await person("zed@example.test", "Zed");
  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  const base = `/v1/viajes/${trip.id}`;

  const join = async (who: { token: string }, role: "traveler" | "spender" | "viewer") => {
    const put = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role });
    const url = InvitationSchema.parse(await put.json()).url;
    const res = await call(
      "POST",
      `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`,
      who.token,
    );
    expect(res.status).toBe(200);
  };
  await join(tom, "traveler");
  await join(sol, "spender");
  await join(vera, "viewer");
  const guest = await call("POST", `${base}/viajeros/sin-cuenta`, ana.token, { name: "Marta" });
  expect(guest.status).toBe(201);

  const travelers = TravelersSchema.parse(
    await (await call("GET", `${base}/viajeros`, ana.token)).json(),
  );
  const idOf = (name: string) => {
    const found = travelers.members.find((m) => m.name === name);
    if (!found) throw new Error(`falta ${name}`);
    return found.participantId;
  };
  const ids = { ana: idOf("Ana"), tom: idOf("Tom"), sol: idOf("Sol"), marta: idOf("Marta") };

  const expenseBody = (overrides: Record<string, unknown> = {}) => ({
    description: "Cena",
    category: "food",
    amount: { amountMinor: 3000, currency: "EUR" },
    spentAt: "2026-12-19T20:00:00.000Z",
    paidBy: ids.ana,
    stopId: null,
    split: { mode: "equal", participants: [ids.ana, ids.tom, ids.marta] },
    ...overrides,
  });
  const addExpense = async (overrides: Record<string, unknown> = {}, who = ana) => {
    const res = await call("POST", `${base}/gastos`, who.token, expenseBody(overrides));
    expect(res.status).toBe(201);
    return ExpenseSchema.parse(await res.json());
  };

  return {
    ...identidad,
    app,
    call,
    logged,
    ana,
    tom,
    sol,
    vera,
    zed,
    trip,
    base,
    ids,
    expenseBody,
    addExpense,
  };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("gastos routes: access", () => {
  it("every write route: a viewer gets 403, an outsider 404 and no session 401", async () => {
    const ctx = await setup();
    const expense = await ctx.addExpense();
    const settlement = SettlementSchema.parse(
      await (
        await ctx.call("POST", `${ctx.base}/pagos`, ctx.ana.token, {
          from: ctx.ids.tom,
          to: ctx.ids.ana,
          amountMinor: 100,
          method: "cash",
        })
      ).json(),
    );
    const routes: [string, string, string, unknown][] = [
      ["POST", "create expense", `${ctx.base}/gastos`, ctx.expenseBody()],
      ["PUT", "update expense", `${ctx.base}/gastos/${expense.id}`, ctx.expenseBody()],
      ["DELETE", "delete expense", `${ctx.base}/gastos/${expense.id}`, undefined],
      [
        "POST",
        "create settlement",
        `${ctx.base}/pagos`,
        { from: ctx.ids.tom, to: ctx.ids.ana, amountMinor: 100, method: "cash" },
      ],
      ["DELETE", "delete settlement", `${ctx.base}/pagos/${settlement.id}`, undefined],
      ["POST", "remind", `${ctx.base}/saldos/recordar`, { from: ctx.ids.tom, to: ctx.ids.ana }],
      ["GET", "text summary", `${ctx.base}/gastos/resumen-texto`, undefined],
    ];
    for (const [method, name, path, body] of routes) {
      const viewer = await ctx.call(method, path, ctx.vera.token, body);
      expect([name, viewer.status]).toEqual([name, 403]);
      const outsider = await ctx.call(method, path, ctx.zed.token, body);
      expect([name, outsider.status]).toEqual([name, 404]);
      const anonymous = await ctx.call(method, path, undefined, body);
      expect([name, anonymous.status]).toEqual([name, 401]);
    }
    // Y nada se tocó.
    expect(await ctx.expenseRepository.listExpenses(ctx.trip.id)).toHaveLength(1);
    expect(await ctx.expenseRepository.listSettlements(ctx.trip.id)).toHaveLength(1);
  });

  it("every read route: a viewer reads, an outsider gets 404", async () => {
    const ctx = await setup();
    const expense = await ctx.addExpense();
    const paths = [
      `${ctx.base}/gastos?tz=UTC`,
      `${ctx.base}/gastos/lista`,
      `${ctx.base}/gastos/${expense.id}`,
      `${ctx.base}/saldos`,
      `${ctx.base}/tipos`,
    ];
    for (const path of paths) {
      expect([path, (await ctx.call("GET", path, ctx.vera.token)).status]).toEqual([path, 200]);
      expect([path, (await ctx.call("GET", path, ctx.zed.token)).status]).toEqual([path, 404]);
    }
  });

  it("a spender writes: creates, edits an expense of someone else and records a payment", async () => {
    const ctx = await setup();
    const expense = await ctx.addExpense({}, ctx.ana);
    const edited = await ctx.call(
      "PUT",
      `${ctx.base}/gastos/${expense.id}`,
      ctx.sol.token,
      ctx.expenseBody({ description: "Cena de Sol" }),
    );
    expect(edited.status).toBe(200);
    const parsed = ExpenseSchema.parse(await edited.json());
    expect(parsed.description).toBe("Cena de Sol");
    expect(parsed.createdBy.name).toBe("Ana");
    expect(parsed.updatedBy?.name).toBe("Sol");
    await ctx.addExpense({ description: "De Sol" }, ctx.sol);
    const paid = await ctx.call("POST", `${ctx.base}/pagos`, ctx.sol.token, {
      from: ctx.ids.sol,
      to: ctx.ids.ana,
      amountMinor: 50,
      method: "other",
    });
    expect(paid.status).toBe(201);
  });
});

describe("gastos routes: behaviour", () => {
  it("responses validate against the real schemas, negative balances included", async () => {
    const ctx = await setup();
    await ctx.addExpense();
    const summary = ExpensesSummarySchema.parse(
      await (await ctx.call("GET", `${ctx.base}/gastos?tz=UTC`, ctx.tom.token)).json(),
    );
    expect(summary.myBalance.amountMinor).toBe(-1000);
    expect(
      ExpenseListSchema.parse(
        await (await ctx.call("GET", `${ctx.base}/gastos/lista`, ctx.tom.token)).json(),
      ).expenses,
    ).toHaveLength(1);
    const balances = BalancesSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/saldos`, ctx.tom.token)).json(),
    );
    // Todos entran con el mismo reloj: el orden de la lista no es el de las altas.
    expect(Object.fromEntries(balances.people.map((p) => [p.name, p.balance.amountMinor]))).toEqual(
      {
        Ana: 2000,
        Tom: -1000,
        Marta: -1000,
        Sol: 0,
        Vera: 0,
      },
    );
    expect(balances.people.find((p) => p.name === "Marta")?.kind).toBe("guest");
    expect(balances.transfers).toHaveLength(2);
  });

  it("a foreign-currency expense uses the provider rate; RATES_UNAVAILABLE is a 503 that spares the trip currency", async () => {
    const ctx = await setup();
    const yen = await ctx.addExpense({ amount: { amountMinor: 5000, currency: "JPY" } });
    expect(yen.rateSource).toBe("provider");
    expect(yen.converted).toEqual({ amountMinor: 3076, currency: "EUR" });
    expect(ctx.exchangeRates.requested).toEqual(["2026-12-19"]);
    ctx.exchangeRates.failWith503();
    const failed = await ctx.call(
      "POST",
      `${ctx.base}/gastos`,
      ctx.ana.token,
      ctx.expenseBody({ amount: { amountMinor: 5000, currency: "JPY" } }),
    );
    expect(failed.status).toBe(503);
    expect(await errorCode(failed)).toBe("RATES_UNAVAILABLE");
    await ctx.addExpense();
  });

  it("people who left stay in the expense, flagged inactive, and cannot be added", async () => {
    const ctx = await setup();
    const expense = await ctx.addExpense();
    expect((await ctx.call("POST", `${ctx.base}/salir`, ctx.tom.token, {})).status).toBe(204);
    const read = ExpenseSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/gastos/${expense.id}`, ctx.ana.token)).json(),
    );
    expect(read.shares.find((s) => s.name === "Tom")?.active).toBe(false);
    const keep = await ctx.call(
      "PUT",
      `${ctx.base}/gastos/${expense.id}`,
      ctx.ana.token,
      ctx.expenseBody({ description: "Misma cena" }),
    );
    expect(keep.status).toBe(200);
    const added = await ctx.call(
      "POST",
      `${ctx.base}/gastos`,
      ctx.ana.token,
      ctx.expenseBody({ description: "Otra" }),
    );
    expect(added.status).toBe(422);
    expect(await errorCode(added)).toBe("PARTICIPANT_NOT_ACTIVE");
    expect((await ctx.call("GET", `${ctx.base}/gastos/lista`, ctx.tom.token)).status).toBe(404);
  });

  it("invalid bodies are a 400 INVALID_REQUEST and unequal exact shares a 422 SPLIT_MISMATCH", async () => {
    const ctx = await setup();
    const bad = await ctx.call(
      "POST",
      `${ctx.base}/gastos`,
      ctx.ana.token,
      ctx.expenseBody({ amount: { amountMinor: 0, currency: "EUR" } }),
    );
    expect(bad.status).toBe(400);
    expect(await errorCode(bad)).toBe("INVALID_REQUEST");
    const mismatch = await ctx.call(
      "POST",
      `${ctx.base}/gastos`,
      ctx.ana.token,
      ctx.expenseBody({
        split: { mode: "exact", shares: [{ participantId: ctx.ids.ana, amountMinor: 10 }] },
      }),
    );
    expect(mismatch.status).toBe(422);
    expect(await errorCode(mismatch)).toBe("SPLIT_MISMATCH");
  });

  // Foco de revisión, caso 5.
  it("tz: a missing or unknown zone is a 400 INVALID_REQUEST (not a 500), Kiritimati counts its own day", async () => {
    const ctx = await setup();
    // Ahora: 2026-12-20T12:00Z. En Kiritimati (UTC+14) ya es el 21 a las 02:00.
    // Ahora: 2026-12-20T12:00Z. En Los Ángeles (UTC-8) son las 04:00 del 20.
    const at = (spentAt: string, amountMinor: number) =>
      ctx.addExpense({ spentAt, amount: { amountMinor, currency: "EUR" } });
    await at("2026-12-20T05:00:00.000Z", 1000); // UTC: hoy. Kiritimati: el 20 (no). Los Ángeles: el 19 (no).
    await at("2026-12-21T01:00:00.000Z", 4000); // UTC: mañana. Kiritimati: hoy. Los Ángeles: hoy.
    await at("2026-12-20T20:00:00.000Z", 2000); // hoy en las tres.
    await at("2026-12-20T09:00:00.000Z", 8000); // UTC: hoy. Kiritimati: el 20 (no). Los Ángeles: hoy.
    const get = async (query: string) =>
      await ctx.call("GET", `${ctx.base}/gastos${query}`, ctx.ana.token);
    for (const query of ["", "?tz=Mars/Base", "?tz="]) {
      const res = await get(query);
      expect([query, res.status]).toEqual([query, 400]);
      expect(await errorCode(res)).toBe("INVALID_REQUEST");
    }
    const utc = ExpensesSummarySchema.parse(await (await get("?tz=UTC")).json());
    const kiritimati = ExpensesSummarySchema.parse(
      await (await get("?tz=Pacific%2FKiritimati")).json(),
    );
    const la = ExpensesSummarySchema.parse(await (await get("?tz=America%2FLos_Angeles")).json());
    expect(utc.today.amountMinor).toBe(1000 + 2000 + 8000);
    expect(kiritimati.today.amountMinor).toBe(4000 + 2000);
    expect(la.today.amountMinor).toBe(4000 + 2000 + 8000);
    expect(la.total.amountMinor).toBe(15_000);
  });

  it("the text summary is shareable text and a settlement can be undone", async () => {
    const ctx = await setup();
    await ctx.addExpense();
    const res = await ctx.call("GET", `${ctx.base}/gastos/resumen-texto`, ctx.sol.token);
    expect(res.status).toBe(200);
    const { text } = await res.json<{ text: string }>();
    expect(text.startsWith("Kioto en grupo\nTotal: 30,00 €\n")).toBe(true);
    expect(text).toContain("Tom paga 10,00 € a Ana");
    const paid = SettlementSchema.parse(
      await (
        await ctx.call("POST", `${ctx.base}/pagos`, ctx.tom.token, {
          from: ctx.ids.tom,
          to: ctx.ids.ana,
          amountMinor: 1000,
          method: "transfer",
        })
      ).json(),
    );
    expect((await ctx.call("DELETE", `${ctx.base}/pagos/${paid.id}`, ctx.ana.token)).status).toBe(
      204,
    );
    // Deshacer es idempotente: el segundo también es 204.
    expect((await ctx.call("DELETE", `${ctx.base}/pagos/${paid.id}`, ctx.ana.token)).status).toBe(
      204,
    );
  });

  it("remind: 204, a notice for who owes is published, a second one is 429, a guest is 409", async () => {
    const ctx = await setup();
    await ctx.addExpense();
    const remind = (from: string) =>
      ctx.call("POST", `${ctx.base}/saldos/recordar`, ctx.ana.token, { from, to: ctx.ids.ana });
    expect((await remind(ctx.ids.tom)).status).toBe(204);
    const again = await remind(ctx.ids.tom);
    expect(again.status).toBe(429);
    expect(await errorCode(again)).toBe("REMINDER_TOO_SOON");
    const guest = await remind(ctx.ids.marta);
    expect(guest.status).toBe(409);
    expect(await errorCode(guest)).toBe("NO_PENDING_DEBT");
  });

  it("deleting the trip deletes its expenses and payments", async () => {
    const ctx = await setup();
    await ctx.addExpense();
    await ctx.call("POST", `${ctx.base}/pagos`, ctx.ana.token, {
      from: ctx.ids.tom,
      to: ctx.ids.ana,
      amountMinor: 100,
      method: "cash",
    });
    expect(await ctx.expenseRepository.hasActivity(ctx.trip.id)).toBe(true);
    expect((await ctx.call("DELETE", ctx.base, ctx.ana.token)).status).toBe(204);
    expect(await ctx.expenseRepository.hasActivity(ctx.trip.id)).toBe(false);
    expect(await ctx.expenseRepository.listExpenses(ctx.trip.id)).toEqual([]);
  });

  it("the trip currency cannot change once there are expenses (409 TRIP_CURRENCY_LOCKED)", async () => {
    const ctx = await setup();
    const patch = () => ctx.call("PATCH", ctx.base, ctx.ana.token, { currency: "USD" });
    // Sin gastos todavía sí se puede.
    expect((await patch()).status).toBe(200);
    expect((await ctx.call("PATCH", ctx.base, ctx.ana.token, { currency: "EUR" })).status).toBe(
      200,
    );
    await ctx.addExpense();
    const locked = await patch();
    expect(locked.status).toBe(409);
    expect(await errorCode(locked)).toBe("TRIP_CURRENCY_LOCKED");
  });

  it("writes are limited per profile (429 RATE_LIMITED) and reads are not", async () => {
    const ctx = await setup();
    const undo = () =>
      ctx.call("DELETE", `${ctx.base}/pagos/70000000-0000-4000-8000-000000000001`, ctx.ana.token);
    for (let i = 0; i < 30; i++) expect((await undo()).status).toBe(204);
    const limited = await undo();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    expect(await errorCode(limited)).toBe("RATE_LIMITED");
    expect((await ctx.call("GET", `${ctx.base}/saldos`, ctx.ana.token)).status).toBe(200);
  });

  it("deleting the account of the owner of an orphan trip (only a guest left) deletes its expenses", async () => {
    const ctx = await setup();
    const trip = TripSchema.parse(
      await (await ctx.call("POST", "/v1/viajes", ctx.zed.token, TRIP)).json(),
    );
    const base = `/v1/viajes/${trip.id}`;
    await ctx.call("POST", `${base}/viajeros/sin-cuenta`, ctx.zed.token, { name: "Pepa" });
    const travelers = TravelersSchema.parse(
      await (await ctx.call("GET", `${base}/viajeros`, ctx.zed.token)).json(),
    );
    const zedId = travelers.members.find((m) => m.name === "Zed")?.participantId;
    const pepaId = travelers.members.find((m) => m.name === "Pepa")?.participantId;
    const created = await ctx.call(
      "POST",
      `${base}/gastos`,
      ctx.zed.token,
      ctx.expenseBody({ paidBy: zedId, split: { mode: "equal", participants: [zedId, pepaId] } }),
    );
    expect(created.status).toBe(201);
    expect(await ctx.expenseRepository.hasActivity(trip.id)).toBe(true);

    const deleted = await ctx.call("DELETE", "/v1/perfil/yo", ctx.zed.token, {
      confirmation: "ELIMINAR",
    });
    expect(deleted.status).toBe(204);
    expect(await ctx.tripRepository.findById(trip.id)).toBeNull();
    expect(await ctx.expenseRepository.hasActivity(trip.id)).toBe(false);
    expect(await ctx.expenseRepository.listExpenses(trip.id)).toEqual([]);
  });

  it("the data export carries my expenses and payments, not other people's names", async () => {
    const ctx = await setup();
    await ctx.addExpense();
    await ctx.call("POST", `${ctx.base}/pagos`, ctx.tom.token, {
      from: ctx.ids.tom,
      to: ctx.ids.ana,
      amountMinor: 100,
      method: "cash",
    });
    const res = await ctx.call("GET", "/v1/perfil/yo/datos", ctx.tom.token);
    expect(res.status).toBe(200);
    const data = await res.json<{
      gastos: {
        expenses: { paidByMe: boolean; myShares: unknown[] }[];
        settlements: { paidByMe: boolean }[];
      };
    }>();
    expect(data.gastos.expenses).toHaveLength(1);
    expect(data.gastos.expenses[0]).toMatchObject({ paidByMe: false });
    expect(data.gastos.expenses[0]?.myShares).toHaveLength(1);
    expect(data.gastos.settlements[0]).toMatchObject({ paidByMe: true });
    expect(JSON.stringify(data.gastos)).not.toContain("Ana");
  });
});

describe("gastos routes: tickets", () => {
  // Una imagen reconocible: ni ella ni su base64 pueden salir en logs ni en respuestas.
  const IMAGE_BASE64 = btoa("TICKET-SECRETO-".repeat(8));
  const image = { imageBase64: IMAGE_BASE64, mimeType: "image/jpeg" };
  const FRAGMENT = IMAGE_BASE64.slice(0, 24);

  it("reads a ticket and answers the reading", async () => {
    const ctx = await setup();
    ctx.receiptOcr.reading = {
      total: "5.600",
      currency: "JPY",
      merchant: "Ramen",
      date: "2026-12-19",
    };
    const res = await ctx.call("POST", `${ctx.base}/tickets`, ctx.sol.token, image);
    expect(res.status).toBe(200);
    expect(ReceiptReadingSchema.parse(await res.json())).toEqual({
      amount: { amountMinor: 5600, currency: "JPY" },
      merchant: "Ramen",
      date: "2026-12-19",
    });
  });

  it("a viewer gets 403, an outsider 404 and no session 401", async () => {
    const ctx = await setup();
    expect((await ctx.call("POST", `${ctx.base}/tickets`, ctx.vera.token, image)).status).toBe(403);
    expect((await ctx.call("POST", `${ctx.base}/tickets`, ctx.zed.token, image)).status).toBe(404);
    expect((await ctx.call("POST", `${ctx.base}/tickets`, undefined, image)).status).toBe(401);
    expect(ctx.receiptOcr.calls).toHaveLength(0);
  });

  it("400 for a body that is not valid, and for a base64 that does not decode", async () => {
    const ctx = await setup();
    const bad = await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, {
      imageBase64: IMAGE_BASE64,
      mimeType: "image/gif",
    });
    expect(bad.status).toBe(400);
    const notBase64 = await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, {
      imageBase64: "###no-es-base64###",
      mimeType: "image/png",
    });
    expect(notBase64.status).toBe(400);
    expect(await errorCode(notBase64)).toBe("INVALID_REQUEST");
  });

  it("429 RATE_LIMITED when sent too fast, before touching the reader", async () => {
    const ctx = await setup();
    for (let i = 0; i < 5; i += 1) {
      expect((await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, image)).status).toBe(
        200,
      );
    }
    const res = await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, image);
    expect(res.status).toBe(429);
    expect(await errorCode(res)).toBe("RATE_LIMITED");
    expect(ctx.receiptOcr.calls).toHaveLength(5);
  });

  it("429 RECEIPT_LIMIT once the day's reads are used", async () => {
    const ctx = await setup({ receiptReadsPerDay: 2 });
    for (let i = 0; i < 2; i += 1) {
      expect((await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, image)).status).toBe(
        200,
      );
    }
    const res = await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, image);
    expect(res.status).toBe(429);
    expect(await errorCode(res)).toBe("RECEIPT_LIMIT");
  });

  it("422 RECEIPT_UNREADABLE and 503 RECEIPT_UNAVAILABLE, with their codes", async () => {
    const ctx = await setup();
    ctx.receiptOcr.reading = { total: null, currency: null, merchant: null, date: null };
    const unreadable = await ctx.call("POST", `${ctx.base}/tickets`, ctx.ana.token, image);
    expect(unreadable.status).toBe(422);
    expect(await errorCode(unreadable)).toBe("RECEIPT_UNREADABLE");
    ctx.receiptOcr.failWith503();
    const down = await ctx.call("POST", `${ctx.base}/tickets`, ctx.tom.token, image);
    expect(down.status).toBe(503);
    expect(await errorCode(down)).toBe("RECEIPT_UNAVAILABLE");
  });

  it("never writes the image or its base64 to the logs, in any error path", async () => {
    const ctx = await setup({ receiptReadsPerDay: 2 });
    const bodies: string[] = [];
    const send = async (token: string | undefined, body: unknown = image) => {
      // Un minuto entre envíos: aquí no se prueba el límite por minuto.
      ctx.clock.now += 61_000;
      const res = await ctx.call("POST", `${ctx.base}/tickets`, token, body);
      bodies.push(await res.text());
      return res.status;
    };
    expect(await send(ctx.vera.token)).toBe(403);
    expect(await send(ctx.zed.token)).toBe(404);
    expect(await send(undefined)).toBe(401);
    expect(await send(ctx.ana.token, { ...image, mimeType: "image/gif" })).toBe(400);
    expect(await send(ctx.ana.token, { ...image, imageBase64: `${FRAGMENT}###` })).toBe(400);
    ctx.receiptOcr.failWith503();
    expect(await send(ctx.ana.token)).toBe(503);
    // Un error inesperado del lector acaba en el 500 genérico, que sí escribe al log.
    ctx.receiptOcr.failWith(new Error("lector roto"));
    expect(await send(ctx.ana.token)).toBe(500);
    ctx.receiptOcr.recover();
    ctx.receiptOcr.reading = { total: null, currency: null, merchant: null, date: null };
    expect(await send(ctx.ana.token)).toBe(422);
    ctx.receiptOcr.reading = { total: "1", currency: "EUR", merchant: null, date: null };
    expect(await send(ctx.ana.token)).toBe(200);
    expect(await send(ctx.ana.token)).toBe(429);

    expect(ctx.logged.length).toBeGreaterThan(0);
    for (const text of [...ctx.logged, ...bodies]) {
      expect(text).not.toContain(FRAGMENT);
      expect(text).not.toContain("TICKET-SECRETO");
      expect(text).not.toContain("imageBase64");
    }
  });
});

describe("gastos routes: offline sync", () => {
  const CLIENT_ID = "01900000-0000-7000-8000-0000000000a1";

  // Foco de revisión, caso 1.
  it("POST with the same id twice: 201 twice with the same body and one expense; another amount, 409 ID_CONFLICT", async () => {
    const ctx = await setup();
    const post = (overrides: Record<string, unknown> = {}) =>
      ctx.call("POST", `${ctx.base}/gastos`, ctx.ana.token, {
        ...ctx.expenseBody(overrides),
        id: CLIENT_ID,
      });
    const first = await post();
    expect(first.status).toBe(201);
    const firstBody = ExpenseCreatedSchema.parse(await first.json());
    expect(firstBody).toMatchObject({ id: CLIENT_ID, version: 1, possibleDuplicateOf: [] });
    ctx.clock.now += 60_000;
    const second = await post();
    expect(second.status).toBe(201);
    expect(await second.json()).toEqual(firstBody);
    expect(await ctx.expenseRepository.listExpenses(ctx.trip.id)).toHaveLength(1);

    const conflict = await post({ amount: { amountMinor: 3001, currency: "EUR" } });
    expect(conflict.status).toBe(409);
    const body = await conflict.json<{ error: Record<string, unknown> }>();
    expect(body.error.code).toBe("ID_CONFLICT");
    expect(body.error.details).toBeUndefined();
  });

  it("an id that exists in another trip is 409 ID_CONFLICT without its data", async () => {
    const ctx = await setup();
    const other = TripSchema.parse(
      await (await ctx.call("POST", "/v1/viajes", ctx.zed.token, TRIP)).json(),
    );
    const zedId = TravelersSchema.parse(
      await (await ctx.call("GET", `/v1/viajes/${other.id}/viajeros`, ctx.zed.token)).json(),
    ).members[0]?.participantId;
    const secret = await ctx.call("POST", `/v1/viajes/${other.id}/gastos`, ctx.zed.token, {
      ...ctx.expenseBody({
        description: "Secreto de Zed",
        paidBy: zedId,
        split: { mode: "equal", participants: [zedId] },
      }),
      id: CLIENT_ID,
    });
    expect(secret.status).toBe(201);
    const clash = await ctx.call("POST", `${ctx.base}/gastos`, ctx.ana.token, {
      ...ctx.expenseBody(),
      id: CLIENT_ID,
    });
    expect(clash.status).toBe(409);
    const text = await clash.text();
    expect(JSON.parse(text)).toEqual({
      error: { code: "ID_CONFLICT", message: expect.any(String) as string },
    });
    expect(text).not.toContain("Secreto");
    expect(text).not.toContain(other.id);
  });

  it("PUT with baseVersion 1 over version 2 is 409 with current.version 2; without baseVersion it saves version 3", async () => {
    const ctx = await setup();
    const expense = await ctx.addExpense();
    const put = (token: string, body: Record<string, unknown>) =>
      ctx.call("PUT", `${ctx.base}/gastos/${expense.id}`, token, body);
    const v2 = await put(ctx.tom.token, {
      ...ctx.expenseBody({ description: "Tom" }),
      baseVersion: 1,
    });
    expect(v2.status).toBe(200);
    expect(ExpenseSchema.parse(await v2.json()).version).toBe(2);
    const stale = await put(ctx.ana.token, {
      ...ctx.expenseBody({ description: "Ana" }),
      baseVersion: 1,
    });
    expect(stale.status).toBe(409);
    const changed = ExpenseChangedSchema.parse(await stale.json());
    expect(changed.error.details.current).toMatchObject({ version: 2, description: "Tom" });
    const v3 = await put(ctx.ana.token, ctx.expenseBody({ description: "Ana" }));
    expect(v3.status).toBe(200);
    expect(ExpenseSchema.parse(await v3.json())).toMatchObject({ version: 3, description: "Ana" });
  });

  it("DELETE with an old baseVersion is 409; PUT or DELETE on a deleted expense is 410 with deletedBy.name; never existed, 404", async () => {
    const ctx = await setup();
    const expense = await ctx.addExpense();
    const path = `${ctx.base}/gastos/${expense.id}`;
    expect(
      (await ctx.call("PUT", path, ctx.ana.token, ctx.expenseBody({ description: "B" }))).status,
    ).toBe(200);
    const stale = await ctx.call("DELETE", `${path}?baseVersion=1`, ctx.tom.token);
    expect(stale.status).toBe(409);
    expect(ExpenseChangedSchema.parse(await stale.json()).error.details.current.version).toBe(2);
    expect((await ctx.call("DELETE", `${path}?baseVersion=2`, ctx.tom.token)).status).toBe(204);

    const put = await ctx.call("PUT", path, ctx.ana.token, {
      ...ctx.expenseBody(),
      baseVersion: 2,
    });
    expect(put.status).toBe(410);
    expect(ExpenseDeletedSchema.parse(await put.json()).error.details.deletedBy).toEqual({
      name: "Tom",
    });
    const again = await ctx.call("DELETE", path, ctx.ana.token);
    expect(again.status).toBe(410);
    expect(ExpenseDeletedSchema.parse(await again.json()).error.details.deletedBy.name).toBe("Tom");

    const never = `${ctx.base}/gastos/60000000-0000-4000-8000-000000000000`;
    expect((await ctx.call("PUT", never, ctx.ana.token, ctx.expenseBody())).status).toBe(404);
    expect((await ctx.call("DELETE", never, ctx.ana.token)).status).toBe(404);
  });

  it("possibleDuplicateOf: an equal expense on the same day and payer; another day, empty", async () => {
    const ctx = await setup();
    const first = await ctx.addExpense();
    const res = await ctx.call("POST", `${ctx.base}/gastos`, ctx.tom.token, ctx.expenseBody());
    expect(ExpenseCreatedSchema.parse(await res.json()).possibleDuplicateOf).toEqual([first.id]);
    const otherDay = await ctx.call(
      "POST",
      `${ctx.base}/gastos`,
      ctx.tom.token,
      ctx.expenseBody({ spentAt: "2026-12-17T08:00:00.000Z" }),
    );
    expect(ExpenseCreatedSchema.parse(await otherDay.json()).possibleDuplicateOf).toEqual([]);
  });

  it("a payment repeated within 24 h is flagged, keeps its recordedAt, and undoing it twice is 204 twice", async () => {
    const ctx = await setup();
    const pay = (recordedAt: string) =>
      ctx.call("POST", `${ctx.base}/pagos`, ctx.tom.token, {
        from: ctx.ids.tom,
        to: ctx.ids.ana,
        amountMinor: 500,
        method: "cash",
        recordedAt,
      });
    const first = SettlementCreatedSchema.parse(
      await (await pay("2026-12-20T08:00:00.000Z")).json(),
    );
    expect(first).toMatchObject({
      recordedAt: "2026-12-20T08:00:00.000Z",
      possibleDuplicateOf: [],
    });
    const repeated = await pay("2026-12-20T11:00:00.000Z");
    expect(repeated.status).toBe(201);
    expect(SettlementCreatedSchema.parse(await repeated.json()).possibleDuplicateOf).toEqual([
      first.id,
    ]);
    const path = `${ctx.base}/pagos/${first.id}`;
    expect((await ctx.call("DELETE", path, ctx.ana.token)).status).toBe(204);
    expect((await ctx.call("DELETE", path, ctx.ana.token)).status).toBe(204);
  });

  it("GET /tipos of a trip in EUR gives rates.JPY with 12 decimals, and a viewer can read it", async () => {
    const ctx = await setup();
    const res = await ctx.call("GET", `${ctx.base}/tipos`, ctx.vera.token);
    expect(res.status).toBe(200);
    const rates = TripRatesSchema.parse(await res.json());
    expect(rates.currency).toBe("EUR");
    expect(rates.rates.JPY).toBe("0.006152710269");
    expect(rates.rates.JPY).toMatch(/^\d+\.\d{12}$/);
  });

  it("deleting an account clears its ticket counter and its name from the expenses it deleted", async () => {
    const ctx = await setup({ receiptReadsPerDay: 1 });
    const image = { imageBase64: btoa("ticket"), mimeType: "image/jpeg" };
    expect((await ctx.call("POST", `${ctx.base}/tickets`, ctx.sol.token, image)).status).toBe(200);
    const expense = await ctx.addExpense();
    expect(
      (await ctx.call("DELETE", `${ctx.base}/gastos/${expense.id}`, ctx.sol.token)).status,
    ).toBe(204);
    expect((await ctx.expenseRepository.findTombstone(expense.id))?.deletedByProfileId).toBe(
      ctx.sol.profileId,
    );
    const deleted = await ctx.call("DELETE", "/v1/perfil/yo", ctx.sol.token, {
      confirmation: "ELIMINAR",
    });
    expect(deleted.status).toBe(204);
    // Sin el suscriptor de `identidad.AccountDeleted`, el contador seguiría lleno.
    expect(
      await ctx.expenseRepository.incrementReceiptReads(ctx.sol.profileId, "2026-12-20", 1),
    ).toBe(true);
    expect((await ctx.expenseRepository.findTombstone(expense.id))?.deletedByProfileId).toBeNull();
    const gone = await ctx.call("DELETE", `${ctx.base}/gastos/${expense.id}`, ctx.ana.token);
    expect(ExpenseDeletedSchema.parse(await gone.json()).error.details.deletedBy.name).toBe(
      "Antiguo miembro",
    );
  });
});
