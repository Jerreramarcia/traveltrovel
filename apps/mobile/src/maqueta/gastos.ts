import type { paths } from "@app/contracts/client";
import { formatMoney, splitEqually } from "@app/shared";
import { PARTICIPANT_IDS, TRIP_IDS } from "./fixtures";
import type { Traveler, Trip } from "./types";

// Gastos, saldos y pagos de la maqueta: el reparto del boceto de Saldos (148,30 € en Kioto) y
// todo lo demás a cero. No valida cuerpos ni mira roles.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;
type Balances = Json<paths["/v1/viajes/{tripId}/saldos"]["get"]["responses"][200]>;
type Summary = Json<paths["/v1/viajes/{tripId}/gastos"]["get"]["responses"][200]>;
type Expense = Summary["recent"][number];
type Settlement = Balances["settlements"][number];
type Currency = Summary["total"]["currency"];

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type GastosDeps = {
  route: (key: string, handler: Handler) => void;
  tripOr404: (id: string | undefined, then: (trip: Trip) => Response) => Response;
  membersOf: (trip: Trip) => Traveler[];
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  newId: () => string;
  now: Date;
};

const eur = (amountMinor: number) => ({ amountMinor, currency: "EUR" as const });

function expense(
  id: string,
  description: string,
  category: Expense["category"],
  amount: { amountMinor: number; currency: Currency },
  converted: number,
  hoursAgo: number,
  now: Date,
): Expense {
  const person = { participantId: PARTICIPANT_IDS.yo, name: "Juanma", active: true };
  const at = new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  return {
    id,
    tripId: TRIP_IDS.kioto,
    description,
    category,
    amount,
    converted: eur(converted),
    rate: amount.currency === "EUR" ? null : (converted / amount.amountMinor / 100).toFixed(12),
    rateDate: amount.currency === "EUR" ? null : at.slice(0, 10),
    rateSource: "provider",
    spentAt: at,
    paidBy: person,
    stopId: null,
    splitMode: "equal",
    shares: [PARTICIPANT_IDS.yo, PARTICIPANT_IDS.ana].map((participantId, index) => ({
      participantId,
      name: index === 0 ? "Juanma" : "Ana",
      active: true,
      amount: { ...amount, amountMinor: Math.round(amount.amountMinor / 2) },
      converted: eur(Math.round(converted / 2)),
    })),
    createdBy: { participantId: PARTICIPANT_IDS.yo, name: "Juanma" },
    updatedBy: null,
    createdAt: at,
    updatedAt: at,
  };
}

// Tipo de la maqueta para pasar yenes a euros; las demás monedas, 1 a 1.
const JPY_TO_EUR = 0.0061;

type ExpenseBody = {
  description: string;
  category: Expense["category"];
  amount: { amountMinor: number; currency: Currency };
  spentAt: string;
  paidBy: string;
  stopId: string | null;
  split:
    | { mode: "equal"; participants: string[] }
    | { mode: "exact"; shares: { participantId: string; amountMinor: number }[] };
  chargedMinor?: number;
};

/** El gasto de una petición de crear o editar, con el reparto y la conversión de la maqueta. */
function expenseFrom(
  id: string,
  tripId: string,
  body: ExpenseBody,
  members: Traveler[],
  now: Date,
  previous?: Expense,
): Expense {
  const nameOf = (participantId: string) =>
    members.find((member) => member.participantId === participantId)?.name ?? "";
  const { amount } = body;
  const converted =
    amount.currency === "EUR"
      ? amount.amountMinor
      : (body.chargedMinor ?? Math.round(amount.amountMinor * JPY_TO_EUR * 100));
  const parts =
    body.split.mode === "equal"
      ? splitEqually(amount.amountMinor, body.split.participants.length).map((amountMinor, i) => ({
          participantId: body.split.mode === "equal" ? (body.split.participants[i] ?? "") : "",
          amountMinor,
        }))
      : body.split.shares;
  const foreign = amount.currency !== "EUR";
  const me = { participantId: PARTICIPANT_IDS.yo, name: "Juanma" };
  return {
    id,
    tripId,
    description: body.description,
    category: body.category,
    amount,
    converted: eur(converted),
    rate: foreign ? (converted / amount.amountMinor / 100).toFixed(12) : null,
    rateDate: foreign ? body.spentAt.slice(0, 10) : null,
    rateSource: body.chargedMinor === undefined ? "provider" : "manual",
    spentAt: body.spentAt,
    paidBy: { participantId: body.paidBy, name: nameOf(body.paidBy), active: true },
    stopId: body.stopId,
    splitMode: body.split.mode,
    shares: parts.map(({ participantId, amountMinor }) => ({
      participantId,
      name: nameOf(participantId),
      active: true,
      amount: { amountMinor, currency: amount.currency },
      converted: eur(Math.round((amountMinor * converted) / amount.amountMinor)),
    })),
    createdBy: previous?.createdBy ?? me,
    updatedBy: previous === undefined ? null : me,
    createdAt: previous?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/** Quién debe a quién con los menos pagos: el que más debe paga al que más cobra. */
function transfersOf(balances: Map<string, number>) {
  const debtors = [...balances].filter(([, v]) => v < 0).map(([id, v]) => ({ id, left: -v }));
  const creditors = [...balances].filter(([, v]) => v > 0).map(([id, v]) => ({ id, left: v }));
  debtors.sort((a, b) => b.left - a.left);
  creditors.sort((a, b) => b.left - a.left);
  const transfers: Balances["transfers"] = [];
  for (const debtor of debtors) {
    for (const creditor of creditors) {
      const amount = Math.min(debtor.left, creditor.left);
      if (amount <= 0) continue;
      transfers.push({ from: debtor.id, to: creditor.id, amount: eur(amount) });
      debtor.left -= amount;
      creditor.left -= amount;
    }
  }
  return transfers;
}

export function registerGastos({
  route,
  tripOr404,
  membersOf,
  reply,
  fail,
  newId,
  now,
}: GastosDeps): void {
  const expenses = new Map<string, Expense[]>([
    [
      TRIP_IDS.kioto,
      [
        expense(
          "a2000000-0000-4000-8000-000000000001",
          "Ceremonia del té",
          "activities",
          eur(3500),
          3500,
          2,
          now,
        ),
        expense(
          "a2000000-0000-4000-8000-000000000002",
          "Desayuno en Nishiki",
          "food",
          { amountMinor: 1800, currency: "JPY" },
          1090,
          5,
          now,
        ),
        expense(
          "a2000000-0000-4000-8000-000000000003",
          "Bono de autobús",
          "transport",
          { amountMinor: 700, currency: "JPY" },
          420,
          9,
          now,
        ),
      ],
    ],
  ]);
  const settlements = new Map<string, Settlement[]>();
  const reminded = new Set<string>();
  // Saldos antes de los pagos registrados.
  const base = (tripId: string): Map<string, number> =>
    tripId === TRIP_IDS.kioto
      ? new Map<string, number>([
          [PARTICIPANT_IDS.yo, 3557],
          [PARTICIPANT_IDS.ana, -913],
          [PARTICIPANT_IDS.luis, -2644],
        ])
      : new Map<string, number>();

  const balancesOf = (trip: Trip): Balances => {
    const paid = settlements.get(trip.id) ?? [];
    const amounts = base(trip.id);
    for (const { from, to, amount } of paid) {
      amounts.set(from, (amounts.get(from) ?? 0) + amount.amountMinor);
      amounts.set(to, (amounts.get(to) ?? 0) - amount.amountMinor);
    }
    const members = membersOf(trip);
    const total = trip.id === TRIP_IDS.kioto ? 14830 : 0;
    return {
      currency: "EUR",
      total: eur(total),
      myShare: eur(trip.id === TRIP_IDS.kioto ? 4943 : 0),
      people: members.map((member) => ({
        participantId: member.participantId,
        name: member.name,
        kind: member.role === "guest" ? ("guest" as const) : ("member" as const),
        active: true,
        balance: eur(amounts.get(member.participantId) ?? 0),
      })),
      transfers: transfersOf(amounts),
      settlements: paid,
    };
  };

  route("GET /v1/viajes/:tripId/gastos", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const list = expenses.get(trip.id) ?? [];
      const mine = balancesOf(trip).people.find((p) => p.participantId === PARTICIPANT_IDS.yo);
      const summary: Summary = {
        currency: "EUR",
        total: eur(list.length === 0 ? 0 : 14830),
        today: eur(list.length === 0 ? 0 : 5010),
        byCategory:
          list.length === 0
            ? []
            : [
                { category: "food", total: eur(5210) },
                { category: "activities", total: eur(3500) },
                { category: "transport", total: eur(3100) },
                { category: "lodging", total: eur(3020) },
              ],
        myBalance: mine?.balance ?? eur(0),
        recent: list.slice(0, 5),
      };
      return reply(200, summary);
    }),
  );
  route("GET /v1/viajes/:tripId/gastos/lista", ({ params }) =>
    tripOr404(params["tripId"], (trip) => reply(200, { expenses: expenses.get(trip.id) ?? [] })),
  );
  const expenseOf = (trip: Trip, id: string | undefined) =>
    (expenses.get(trip.id) ?? []).find((candidate) => candidate.id === id);
  route("POST /v1/viajes/:tripId/gastos", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const created = expenseFrom(newId(), trip.id, body as ExpenseBody, membersOf(trip), now);
      expenses.set(trip.id, [created, ...(expenses.get(trip.id) ?? [])]);
      return reply(201, created);
    }),
  );
  route("PUT /v1/viajes/:tripId/gastos/:expenseId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const found = expenseOf(trip, params["expenseId"]);
      if (found === undefined) return fail(404, "NOT_FOUND");
      const next = expenseFrom(found.id, trip.id, body as ExpenseBody, membersOf(trip), now, found);
      expenses.set(
        trip.id,
        (expenses.get(trip.id) ?? []).map((candidate) =>
          candidate.id === found.id ? next : candidate,
        ),
      );
      return reply(200, next);
    }),
  );
  route("DELETE /v1/viajes/:tripId/gastos/:expenseId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const list = expenses.get(trip.id) ?? [];
      const next = list.filter((candidate) => candidate.id !== params["expenseId"]);
      if (next.length === list.length) return fail(404, "NOT_FOUND");
      expenses.set(trip.id, next);
      return reply(204);
    }),
  );
  route("GET /v1/viajes/:tripId/gastos/resumen-texto", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const { total, transfers, people } = balancesOf(trip);
      const name = (id: string) => people.find((p) => p.participantId === id)?.name ?? "";
      const lines = transfers.map(
        (t) => `${name(t.from)} paga ${formatMoney(t.amount)} a ${name(t.to)}`,
      );
      return reply(200, {
        text: [`${trip.name}: ${formatMoney(total)} en total`, ...lines].join("\n"),
      });
    }),
  );
  // Después de las rutas fijas (`lista`, `resumen-texto`): la primera que encaja gana.
  route("GET /v1/viajes/:tripId/gastos/:expenseId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const found = expenseOf(trip, params["expenseId"]);
      return found === undefined ? fail(404, "NOT_FOUND") : reply(200, found);
    }),
  );
  route("GET /v1/viajes/:tripId/saldos", ({ params }) =>
    tripOr404(params["tripId"], (trip) => reply(200, balancesOf(trip))),
  );
  route("POST /v1/viajes/:tripId/pagos", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const settlement: Settlement = {
        id: newId(),
        from: String(body["from"]),
        to: String(body["to"]),
        amount: eur(Number(body["amountMinor"])),
        method:
          body["method"] === "transfer" || body["method"] === "other" ? body["method"] : "cash",
        createdBy: { participantId: PARTICIPANT_IDS.yo, name: "Juanma" },
        createdAt: now.toISOString(),
      };
      settlements.set(trip.id, [...(settlements.get(trip.id) ?? []), settlement]);
      return reply(201, settlement);
    }),
  );
  route("DELETE /v1/viajes/:tripId/pagos/:settlementId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const list = settlements.get(trip.id) ?? [];
      const next = list.filter((s) => s.id !== params["settlementId"]);
      if (next.length === list.length) return fail(404, "NOT_FOUND");
      settlements.set(trip.id, next);
      return reply(204);
    }),
  );
  // Como la API: un recordatorio al día por deuda.
  route("POST /v1/viajes/:tripId/saldos/recordar", ({ params, body }) =>
    tripOr404(params["tripId"], () => {
      const key = `${params["tripId"] ?? ""}:${String(body["from"])}:${String(body["to"])}`;
      if (reminded.has(key)) return fail(429, "REMINDER_TOO_SOON");
      reminded.add(key);
      return reply(204);
    }),
  );
  // Lectura falsa de un ticket: siempre la misma, sin mirar la imagen.
  route("POST /v1/viajes/:tripId/tickets", ({ params }) =>
    tripOr404(params["tripId"], () =>
      reply(200, {
        amount: { amountMinor: 5600, currency: "JPY" as const },
        merchant: "Gion Tea House",
        date: now.toISOString().slice(0, 10),
      }),
    ),
  );
}
