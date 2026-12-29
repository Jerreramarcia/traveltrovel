import { z } from "zod";
import { MAQUETA_VIDEO_ID } from "./medios";
import openapi from "../../../../packages/contracts/openapi.json";
import {
  fixtureProfile,
  fixtureSession,
  fixtureTrips,
  INVITATION_TOKENS,
  KIOTO_STOP_IDS,
  LONG_ADDRESS,
  LONG_STOP_ID,
  LONG_TRIP_NAME,
  PARTICIPANT_IDS,
  TRIP_IDS,
} from "./fixtures";
import type { Trip, TripSummary } from "./types";
import { createMaquetaServer } from "./server";
import { installMaqueta, MAQUETA_CENTINELA } from "./index";

const BASE = "http://maqueta.invalid";

// Esquemas de respuesta del contrato: se leen de `openapi.json` (la app no importa la raíz de
// `@app/contracts`, que arrastra hono) y se convierten a zod con las referencias ya resueltas.
type JsonSchema = Record<string, unknown>;
const components = openapi.components.schemas as Record<string, JsonSchema>;

function inline(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(inline);
  if (typeof node !== "object" || node === null) return node;
  const record = node as Record<string, unknown>;
  const ref = record["$ref"];
  if (typeof ref === "string") return inline(components[ref.split("/").pop() ?? ""]);
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, inline(value)]));
}

function contract(name: string): z.ZodType {
  return z.fromJSONSchema(inline(components[name]) as Parameters<typeof z.fromJSONSchema>[0]);
}

const TripListSchema = contract("TripList") as z.ZodType<{ trips: TripSummary[] }>;
const TripSchema = contract("Trip") as z.ZodType<Trip>;
const ErrorResponseSchema = z.object({ error: z.object({ code: z.string() }) });
const SystemStatusSchema = contract("SystemStatus");
const LegalDocumentsResponseSchema = contract("LegalDocumentsResponse");
const ProfileSchema = contract("Profile");
const DataExportSchema = contract("DataExport");
const AccountsResponseSchema = contract("AccountsResponse");
const SessionSchema = contract("Session");
const PlaceListSchema = contract("PlaceList");
const PlaceResultSchema = contract("PlaceResult");
const TravelSchema = contract("Travel");
const TravelersSchema = contract("Travelers") as z.ZodType<{
  members: { name: string; role: string; isMe: boolean }[];
  pending: { inviteeName: string | null }[];
}>;
const TravelerSchema = contract("Traveler");
const InvitationListSchema = contract("InvitationList");
const InvitationPreviewSchema = contract("InvitationPreview");
const AcceptedInvitationSchema = contract("AcceptedInvitation");
const ClaimableGuestsSchema = contract("ClaimableGuests") as z.ZodType<{
  guests: { id: string; displayName: string }[];
}>;
const ExpenseSchema = contract("Expense") as z.ZodType<{
  id: string;
  description: string;
  amount: { amountMinor: number; currency: string };
  converted: { amountMinor: number; currency: string };
  rateSource: string;
  shares: { participantId: string; amount: { amountMinor: number } }[];
}>;
const ExpensesSummarySchema = contract("ExpensesSummary") as z.ZodType<{
  total: { amountMinor: number };
  myBalance: { amountMinor: number };
  recent: unknown[];
}>;
const ReceiptReadingSchema = contract("ReceiptReading") as z.ZodType<{
  amount: { amountMinor: number; currency: string } | null;
  merchant: string | null;
  date: string | null;
}>;
// A mano: en el contrato `MoneySchema` exige amountMinor >= 0 y un saldo de quien debe es negativo.
const BalancesSchema = z.object({
  transfers: z.array(
    z.object({ from: z.string(), to: z.string(), amount: z.object({ amountMinor: z.number() }) }),
  ),
  settlements: z.array(z.object({ id: z.string() })),
});
const NotificationPageSchema = contract("NotificationPage") as z.ZodType<{
  items: { read: boolean; tripId: string | null; createdAt: string }[];
  nextCursor: string | null;
}>;
const UnreadCountSchema = contract("UnreadCount") as z.ZodType<{ count: number }>;
const SavedPlanListSchema = contract("SavedPlanList") as z.ZodType<{ plans: { id: string }[] }>;
const SavedPlaceListSchema = contract("SavedPlaceList") as z.ZodType<{
  places: { id: string; name: string }[];
}>;
const SavedListsSchema = contract("SavedLists") as z.ZodType<{
  lists: { id: string; name: string; itemCount: number }[];
}>;
const SavedListSchema = contract("SavedList") as z.ZodType<{
  id: string;
  items: { id: string }[];
}>;
const PlanListSchema = contract("PlanList") as z.ZodType<{
  plans: {
    id: string;
    title: string;
    days: number;
    categories: string[];
    cover: { id: string } | null;
  }[];
  nextCursor: string | null;
}>;
const PlanSchema = contract("Plan") as z.ZodType<{
  id: string;
  itinerary: { stops: { id: string }[] }[];
  media: ({ id: string; kind: string; stopId: string | null } | null)[];
  cover: { id: string } | null;
}>;
const InvitationSchema = contract("Invitation") as z.ZodType<{
  id: string;
  url: string;
  role: string;
}>;

function call(
  fetchFn: typeof fetch,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  return fetchFn(
    new Request(`${BASE}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    }),
  );
}

describe("maqueta", () => {
  beforeEach(() => {
    jest.spyOn(console, "info").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("lista los viajes de ejemplo", async () => {
    const { fetch } = installMaqueta();
    const res = await call(fetch, "GET", "/v1/viajes");
    expect(res.status).toBe(200);
    const { trips } = TripListSchema.parse(await res.json());
    const names = trips.map((trip) => trip.name);
    expect(names).toEqual(expect.arrayContaining(["Kioto", "Lisboa", "Oporto"]));
    expect(trips.find((trip) => trip.name === "Kioto")?.status).toBe("ongoing");
    expect(trips.find((trip) => trip.name === "Lisboa")?.status).toBe("upcoming");
    expect(trips.find((trip) => trip.name === "Oporto")?.status).toBe("past");
    expect(trips.some((trip) => trip.archived)).toBe(true);
  });

  it("con sinViajes la lista empieza vacía", async () => {
    const server = createMaquetaServer(new Date(), { sinViajes: true });
    const res = await server(new Request(`${BASE}/v1/viajes`));
    expect(TripListSchema.parse(await res.json()).trips).toEqual([]);
  });

  it("con errorServidor el viaje responde 500", async () => {
    const server = createMaquetaServer(new Date(), { errorServidor: true });
    const res = await server(new Request(`${BASE}/v1/viajes/${TRIP_IDS.kioto}`));
    expect(res.status).toBe(500);
  });

  it("Kioto tiene 5 paradas hoy con traslados entre ellas", async () => {
    const { fetch } = installMaqueta();
    const trip = TripSchema.parse(
      await (await call(fetch, "GET", `/v1/viajes/${TRIP_IDS.kioto}`)).json(),
    );
    expect(trip.dayCount).toBe(4);
    const today = trip.days[1];
    if (today === undefined) throw new Error("falta el día de hoy");
    expect(today.stops.map((stop) => stop.id)).toEqual([...KIOTO_STOP_IDS]);
    expect(today.stops[0]?.travelFromPrevious).toBeNull();
    expect(today.stops.slice(1).every((stop) => stop.travelFromPrevious !== null)).toBe(true);
  });

  it("incluye los casos de texto largo", async () => {
    const { fetch } = installMaqueta();
    const trip = TripSchema.parse(
      await (await call(fetch, "GET", `/v1/viajes/${TRIP_IDS.largo}`)).json(),
    );
    expect(trip.name).toBe(LONG_TRIP_NAME);
    expect(trip.name).toHaveLength(60);
    const stop = trip.days.flatMap((day) => day.stops).find((s) => s.id === LONG_STOP_ID);
    expect(stop?.place.address).toBe(LONG_ADDRESS);
    expect(LONG_ADDRESS).toHaveLength(120);
  });

  it("crear un viaje lo añade a la lista", async () => {
    const { fetch } = installMaqueta();
    const created = await call(fetch, "POST", "/v1/viajes", {
      name: "Sapporo",
      destination: {
        name: "Sapporo",
        address: null,
        lat: 43.06,
        lng: 141.35,
        source: "search",
        ref: null,
      },
      startDate: "2030-02-01",
      endDate: "2030-02-03",
    });
    expect(created.status).toBe(201);
    TripSchema.parse(await created.json());
    const { trips } = TripListSchema.parse(await (await call(fetch, "GET", "/v1/viajes")).json());
    expect(trips.map((trip) => trip.name)).toContain("Sapporo");
  });

  it("archivar y eliminar cambian el estado en memoria", async () => {
    const { fetch } = installMaqueta();
    const archived = TripSchema.parse(
      await (await call(fetch, "POST", `/v1/viajes/${TRIP_IDS.lisboa}/archivar`)).json(),
    );
    expect(archived.archived).toBe(true);
    expect((await call(fetch, "DELETE", `/v1/viajes/${TRIP_IDS.lisboa}`)).status).toBe(204);
    expect((await call(fetch, "GET", `/v1/viajes/${TRIP_IDS.lisboa}`)).status).toBe(404);
  });

  it("una ruta desconocida responde 404 con { error: { code: 'NOT_FOUND' } }", async () => {
    const { fetch } = installMaqueta();
    const res = await call(fetch, "GET", "/v1/no-existe");
    expect(res.status).toBe(404);
    const body = ErrorResponseSchema.parse(await res.json());
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("responde a las demás rutas que usa la app con la forma del contrato", async () => {
    const { fetch } = installMaqueta();
    SystemStatusSchema.parse(await (await call(fetch, "GET", "/v1/sistema/estado")).json());
    LegalDocumentsResponseSchema.parse(
      await (await call(fetch, "GET", "/v1/legal/documentos")).json(),
    );
    ProfileSchema.parse(await (await call(fetch, "GET", "/v1/perfil/yo")).json());
    DataExportSchema.parse(await (await call(fetch, "GET", "/v1/perfil/yo/datos")).json());
    AccountsResponseSchema.parse(await (await call(fetch, "GET", "/v1/identidad/cuentas")).json());
    SessionSchema.parse(await (await call(fetch, "POST", "/v1/identidad/entrar", {})).json());
    PlaceListSchema.parse(await (await call(fetch, "GET", "/v1/lugares/buscar?q=kioto")).json());
    PlaceResultSchema.parse(
      await (await call(fetch, "POST", "/v1/lugares/inverso", { lat: 35, lng: 135 })).json(),
    );
    PlaceResultSchema.parse(
      await (
        await call(fetch, "POST", "/v1/lugares/enlace", { text: "https://maps.app.goo.gl/x" })
      ).json(),
    );
    TravelSchema.parse(
      await (
        await call(fetch, "POST", "/v1/lugares/traslado", {
          fromLat: 35,
          fromLng: 135,
          toLat: 35.01,
          toLng: 135.01,
        })
      ).json(),
    );
    expect((await call(fetch, "POST", "/v1/identidad/registro", {})).status).toBe(202);
    expect((await call(fetch, "POST", "/v1/identidad/salir")).status).toBe(204);
  });

  it("los datos de ejemplo cumplen los esquemas de @app/contracts", () => {
    // El validador no es un coladero: rechaza lo que no tiene la forma del contrato.
    expect(TripSchema.safeParse({ id: "x" }).success).toBe(false);
    for (const trip of fixtureTrips()) TripSchema.parse(trip);
    ProfileSchema.parse(fixtureProfile());
    SessionSchema.parse(fixtureSession());
  });

  it("Kioto tiene el grupo del boceto: tú, una viajera, alguien sin cuenta y un pendiente", async () => {
    const { fetch } = installMaqueta();
    const base = `/v1/viajes/${TRIP_IDS.kioto}`;
    const travelers = TravelersSchema.parse(
      await (await call(fetch, "GET", `${base}/viajeros`)).json(),
    );
    expect(travelers.members.map((m) => m.role)).toEqual(["organizer", "traveler", "guest"]);
    expect(travelers.members[0]?.isMe).toBe(true);
    expect(travelers.pending.map((p) => p.inviteeName)).toEqual(["Carlos"]);
    InvitationListSchema.parse(await (await call(fetch, "GET", `${base}/invitaciones`)).json());
  });

  it("las rutas del grupo cambian el estado y responden con la forma del contrato", async () => {
    const { fetch } = installMaqueta();
    const base = `/v1/viajes/${TRIP_IDS.lisboa}`;
    const link = InvitationSchema.parse(
      await (await call(fetch, "PUT", `${base}/invitaciones/enlace`, { role: "viewer" })).json(),
    );
    expect(link.role).toBe("viewer");
    expect(link.url).toMatch(/\/i\/[A-Za-z0-9_-]{22}$/);
    const fresh = InvitationSchema.parse(
      await (await call(fetch, "POST", `${base}/invitaciones/enlace/regenerar`)).json(),
    );
    expect(fresh.url).not.toBe(link.url);
    const created = await call(fetch, "POST", `${base}/invitaciones`, {
      inviteeName: "Carlos",
      role: "traveler",
    });
    expect(created.status).toBe(201);
    const invitation = InvitationSchema.parse(await created.json());
    const guest = await call(fetch, "POST", `${base}/viajeros/sin-cuenta`, { name: "Luis" });
    expect(guest.status).toBe(201);
    const { participantId } = TravelerSchema.parse(await guest.json()) as { participantId: string };
    let travelers = TravelersSchema.parse(
      await (await call(fetch, "GET", `${base}/viajeros`)).json(),
    );
    expect(travelers.members.map((m) => m.name)).toContain("Luis");
    expect(travelers.pending).toHaveLength(1);
    expect((await call(fetch, "DELETE", `${base}/invitaciones/${invitation.id}`)).status).toBe(204);
    expect((await call(fetch, "DELETE", `${base}/viajeros/${participantId}`)).status).toBe(204);
    travelers = TravelersSchema.parse(await (await call(fetch, "GET", `${base}/viajeros`)).json());
    expect(travelers.members.map((m) => m.name)).not.toContain("Luis");
    expect(travelers.pending).toHaveLength(0);
  });

  it("salir del viaje lo quita de la lista y de su grupo", async () => {
    const { fetch } = installMaqueta();
    const base = `/v1/viajes/${TRIP_IDS.kioto}`;
    const left = await call(fetch, "POST", `${base}/salir`, {
      newOrganizerParticipantId: PARTICIPANT_IDS.ana,
    });
    expect(left.status).toBe(204);
    expect((await call(fetch, "GET", base)).status).toBe(404);
    const { trips } = TripListSchema.parse(await (await call(fetch, "GET", "/v1/viajes")).json());
    expect(trips.map((trip) => trip.id)).not.toContain(TRIP_IDS.kioto);
    expect((await call(fetch, "GET", `${base}/viajeros`)).status).toBe(404);
  });

  it("las invitaciones de ejemplo: válida, caducada y desconocida", async () => {
    const { fetch } = installMaqueta();
    const preview = await call(fetch, "GET", `/v1/invitaciones/${INVITATION_TOKENS.valida}`);
    expect(preview.status).toBe(200);
    expect(InvitationPreviewSchema.parse(await preview.json())).toMatchObject({
      trip: { name: "Kioto" },
    });
    const accepted = await call(
      fetch,
      "POST",
      `/v1/invitaciones/${INVITATION_TOKENS.valida}/aceptar`,
    );
    expect(AcceptedInvitationSchema.parse(await accepted.json())).toEqual({
      tripId: TRIP_IDS.kioto,
    });
    const claimable = ClaimableGuestsSchema.parse(
      await (
        await call(fetch, "GET", `/v1/invitaciones/${INVITATION_TOKENS.valida}/sin-cuenta`)
      ).json(),
    );
    expect(claimable.guests.map((g) => g.displayName)).toEqual(["Luis"]);
    const claim = { claimGuestId: PARTICIPANT_IDS.luis };
    const claimedOnce = await call(
      fetch,
      "POST",
      `/v1/invitaciones/${INVITATION_TOKENS.valida}/aceptar`,
      claim,
    );
    expect(claimedOnce.status).toBe(200);
    const claimedTwice = await call(
      fetch,
      "POST",
      `/v1/invitaciones/${INVITATION_TOKENS.valida}/aceptar`,
      claim,
    );
    expect(claimedTwice.status).toBe(409);
    expect(ErrorResponseSchema.parse(await claimedTwice.json()).error.code).toBe(
      "GUEST_ALREADY_CLAIMED",
    );
    const expired = await call(fetch, "GET", `/v1/invitaciones/${INVITATION_TOKENS.caducada}`);
    expect(expired.status).toBe(410);
    expect(ErrorResponseSchema.parse(await expired.json()).error.code).toBe("INVITATION_EXPIRED");
    expect(
      (await call(fetch, "POST", `/v1/invitaciones/${INVITATION_TOKENS.caducada}/aceptar`)).status,
    ).toBe(410);
    expect(
      (await call(fetch, "GET", `/v1/invitaciones/${INVITATION_TOKENS.desconocida}`)).status,
    ).toBe(404);
    expect(
      (await call(fetch, "POST", `/v1/invitaciones/${INVITATION_TOKENS.valida}/rechazar`)).status,
    ).toBe(204);
  });

  it("los avisos de ejemplo: dos sin leer; marcarlos deja el contador a 0", async () => {
    const { fetch } = installMaqueta();
    const page = NotificationPageSchema.parse(
      await (await call(fetch, "GET", "/v1/notificaciones")).json(),
    );
    expect(page.nextCursor).toBeNull();
    expect(page.items.filter((n) => !n.read)).toHaveLength(2);
    const unread = async () =>
      UnreadCountSchema.parse(
        await (await call(fetch, "GET", "/v1/notificaciones/sin-leer")).json(),
      );
    expect(await unread()).toEqual({ count: 2 });
    // Con `upTo` solo hasta ese aviso: el más nuevo sigue sin leer.
    const upTo = encodeURIComponent(page.items[1]?.createdAt ?? "");
    expect((await call(fetch, "POST", `/v1/notificaciones/leidas?upTo=${upTo}`)).status).toBe(204);
    expect(await unread()).toEqual({ count: 1 });
    expect((await call(fetch, "POST", "/v1/notificaciones/leidas")).status).toBe(204);
    expect(await unread()).toEqual({ count: 0 });
  });

  it("gastos: resumen y saldos de Kioto cumplen el contrato y los pagos los recalculan", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    const read = async (path: string): Promise<unknown> =>
      await (await call(fetch, "GET", path)).json();
    const summary = ExpensesSummarySchema.parse(await read(`${kioto}/gastos?tz=Europe/Madrid`));
    expect(summary.total.amountMinor).toBe(14830);
    expect(summary.myBalance.amountMinor).toBe(3557);
    const before = BalancesSchema.parse(await read(`${kioto}/saldos`));
    expect(before.transfers.map((t) => t.amount.amountMinor)).toEqual([2644, 913]);
    const ana = PARTICIPANT_IDS.ana;
    const payment = { from: ana, to: PARTICIPANT_IDS.yo, amountMinor: 500, method: "cash" };
    expect((await call(fetch, "POST", `${kioto}/pagos`, payment)).status).toBe(201);
    const after = BalancesSchema.parse(await read(`${kioto}/saldos`));
    expect(after.transfers.find((t) => t.from === ana)?.amount.amountMinor).toBe(413);
    const id = after.settlements[0]?.id ?? "";
    expect((await call(fetch, "DELETE", `${kioto}/pagos/${id}`)).status).toBe(204);
    // Un recordatorio al día por deuda.
    const remind = { from: ana, to: PARTICIPANT_IDS.yo };
    expect((await call(fetch, "POST", `${kioto}/saldos/recordar`, remind)).status).toBe(204);
    expect((await call(fetch, "POST", `${kioto}/saldos/recordar`, remind)).status).toBe(429);
    // Los demás viajes empiezan sin gastos.
    const empty = ExpensesSummarySchema.parse(
      await read(`/v1/viajes/${TRIP_IDS.lisboa}/gastos?tz=UTC`),
    );
    expect(empty.recent).toEqual([]);
  });

  it("gastos: se pueden crear, leer, editar y eliminar, con el contrato de Gasto", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    const body = {
      description: "Cena en Pontocho",
      category: "food",
      amount: { amountMinor: 1000, currency: "EUR" },
      spentAt: "2030-10-14T18:00:00.000Z",
      paidBy: PARTICIPANT_IDS.yo,
      stopId: null,
      split: {
        mode: "equal",
        participants: [PARTICIPANT_IDS.yo, PARTICIPANT_IDS.ana, PARTICIPANT_IDS.luis],
      },
    };
    const created = await call(fetch, "POST", `${kioto}/gastos`, body);
    expect(created.status).toBe(201);
    const expense = ExpenseSchema.parse(await created.json());
    expect(expense.shares.map((share) => share.amount.amountMinor)).toEqual([334, 333, 333]);
    const read = await call(fetch, "GET", `${kioto}/gastos/${expense.id}`);
    expect(ExpenseSchema.parse(await read.json()).description).toBe("Cena en Pontocho");
    // En yenes con lo que cobró el banco: tipo manual.
    const foreign = { ...body, amount: { amountMinor: 5000, currency: "JPY" }, chargedMinor: 3210 };
    const updated = await call(fetch, "PUT", `${kioto}/gastos/${expense.id}`, foreign);
    expect(updated.status).toBe(200);
    const edited = ExpenseSchema.parse(await updated.json());
    expect(edited.rateSource).toBe("manual");
    expect(edited.converted).toEqual({ amountMinor: 3210, currency: "EUR" });
    expect((await call(fetch, "DELETE", `${kioto}/gastos/${expense.id}`)).status).toBe(204);
    expect((await call(fetch, "GET", `${kioto}/gastos/${expense.id}`)).status).toBe(404);
  });

  it("gastos: como la API, ids del cliente, versiones (409 y 410) y pagos idempotentes", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    const id = "0190a000-0000-7000-8000-0000000000c9";
    const input = {
      description: "Cena en Pontocho",
      category: "food",
      amount: { amountMinor: 1000, currency: "EUR" },
      spentAt: "2030-10-14T18:00:00.000Z",
      paidBy: PARTICIPANT_IDS.yo,
      stopId: null,
      split: { mode: "equal", participants: [PARTICIPANT_IDS.yo, PARTICIPANT_IDS.ana] },
    };
    const body = { ...input, id };
    const first = await call(fetch, "POST", `${kioto}/gastos`, body);
    expect(first.status).toBe(201);
    const created = (await first.json()) as { id: string; version: number };
    expect(created).toMatchObject({ id, version: 1, possibleDuplicateOf: [] });
    // Reintento tras un corte: el mismo gasto, sin duplicar.
    const again = await call(fetch, "POST", `${kioto}/gastos`, body);
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(created);
    const conflict = await call(fetch, "POST", `${kioto}/gastos`, {
      ...body,
      amount: { amountMinor: 2000, currency: "EUR" },
    });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ error: { code: "ID_CONFLICT" } });
    // Editar sobre la versión 1 la sube a 2; volver a editar sobre la 1 es un 409 con la actual.
    const edited = await call(fetch, "PUT", `${kioto}/gastos/${id}`, { ...input, baseVersion: 1 });
    expect(ExpenseSchema.parse(await edited.json())).toMatchObject({ version: 2 });
    const stale = await call(fetch, "PUT", `${kioto}/gastos/${id}`, { ...input, baseVersion: 1 });
    expect(stale.status).toBe(409);
    const changed = (await stale.json()) as {
      error: { code: string; details: { current: unknown } };
    };
    expect(changed.error.code).toBe("EXPENSE_CHANGED");
    expect(ExpenseSchema.parse(changed.error.details.current)).toMatchObject({ version: 2 });
    expect((await call(fetch, "DELETE", `${kioto}/gastos/${id}?baseVersion=1`)).status).toBe(409);
    expect((await call(fetch, "DELETE", `${kioto}/gastos/${id}?baseVersion=2`)).status).toBe(204);
    // Sobre un gasto borrado: 410 con quién lo borró.
    const gone = await call(fetch, "PUT", `${kioto}/gastos/${id}`, { ...input, baseVersion: 2 });
    expect(gone.status).toBe(410);
    expect(await gone.json()).toMatchObject({
      error: { code: "EXPENSE_DELETED", details: { deletedBy: { name: "Juanma" } } },
    });
    // Pagos con id y hora del cliente; deshacer uno que ya no existe es 204.
    const paymentId = "0190a000-0000-7000-8000-0000000000d9";
    const payment = {
      id: paymentId,
      from: PARTICIPANT_IDS.ana,
      to: PARTICIPANT_IDS.yo,
      amountMinor: 500,
      method: "cash",
      recordedAt: "2030-10-14T21:00:00.000Z",
    };
    const paid = await call(fetch, "POST", `${kioto}/pagos`, payment);
    expect(paid.status).toBe(201);
    expect(await paid.json()).toMatchObject({
      id: paymentId,
      recordedAt: "2030-10-14T21:00:00.000Z",
      possibleDuplicateOf: [],
    });
    expect((await call(fetch, "POST", `${kioto}/pagos`, payment)).status).toBe(201);
    const after = BalancesSchema.parse(await (await call(fetch, "GET", `${kioto}/saldos`)).json());
    expect(after.settlements.filter((s) => s.id === paymentId)).toHaveLength(1);
    expect((await call(fetch, "DELETE", `${kioto}/pagos/${paymentId}`)).status).toBe(204);
    expect((await call(fetch, "DELETE", `${kioto}/pagos/${paymentId}`)).status).toBe(204);
  });

  it("gastos: un ticket se lee con el contrato de la lectura, sin guardar ningún gasto", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    const reading = await call(fetch, "POST", `${kioto}/tickets`, {
      imageBase64: "QUJD",
      mimeType: "image/jpeg",
    });
    expect(reading.status).toBe(200);
    expect(ReceiptReadingSchema.parse(await reading.json())).toMatchObject({
      amount: { amountMinor: 5600, currency: "JPY" },
      merchant: "Gion Tea House",
    });
    const list: unknown = await (
      await call(fetch, "GET", `${kioto}/gastos?tz=Europe/Madrid`)
    ).json();
    expect(ExpensesSummarySchema.parse(list).recent).toHaveLength(3);
  });

  it("planes: los seis de partida, públicos, con la forma del contrato", async () => {
    const { fetch } = installMaqueta();
    const all = PlanListSchema.parse(await (await call(fetch, "GET", "/v1/planes")).json());
    expect(all.plans).toHaveLength(6);
    expect(all.nextCursor).toBeNull();
    const first = all.plans[0];
    const plan = PlanSchema.parse(
      await (await call(fetch, "GET", `/v1/planes/${first?.id ?? ""}`)).json(),
    );
    expect(plan.id).toBe(first?.id);
    // Todas las paradas con id distinto.
    const ids = plan.itinerary.flatMap((day) => day.stops.map((stop) => stop.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(
      (await call(fetch, "GET", "/v1/planes/f6a00000-0000-4000-8000-0000000000ff")).status,
    ).toBe(404);
  });

  it("planes: el primero lleva fotos y un vídeo de sus paradas, y es el único", async () => {
    const { fetch } = installMaqueta();
    const all = PlanListSchema.parse(await (await call(fetch, "GET", "/v1/planes")).json());
    const plans = await Promise.all(
      all.plans.map(async (item) =>
        PlanSchema.parse(await (await call(fetch, "GET", `/v1/planes/${item.id}`)).json()),
      ),
    );
    const [first, ...others] = plans;
    expect(others.every((plan) => plan.media.length === 0)).toBe(true);
    const media = (first?.media ?? []).filter((item) => item !== null);
    expect(media.filter((item) => item.kind === "photo")).toHaveLength(14);
    expect(media.filter((item) => item.kind === "video")).toHaveLength(1);
    const stopIds = new Set(first?.itinerary.flatMap((day) => day.stops.map((stop) => stop.id)));
    expect(media.every((item) => item.stopId !== null && stopIds.has(item.stopId))).toBe(true);
    expect(first?.cover?.id).toBe(media[0]?.id);
    expect(all.plans[0]?.cover?.id).toBe(media[0]?.id);
  });

  it("planes: búsqueda sin tildes ni mayúsculas, categoría, duración y destacados", async () => {
    const { fetch } = installMaqueta();
    const list = async (query: string) =>
      PlanListSchema.parse(await (await call(fetch, "GET", `/v1/planes?${query}`)).json()).plans;
    expect((await list("q=LISBOA")).map((plan) => plan.title)).toEqual([
      expect.stringContaining("Lisboa"),
    ]);
    // Por el nombre de una parada.
    expect((await list("q=jeronimos")).length).toBeGreaterThan(0);
    expect(await list("q=zzzzqx")).toEqual([]);
    expect((await list("duracion=3")).every((plan) => plan.days === 3)).toBe(true);
    expect((await list("duracion=4%2B")).every((plan) => plan.days >= 4)).toBe(true);
    expect(
      (await list("categoria=escapadas")).every((plan) => plan.categories.includes("escapadas")),
    ).toBe(true);
    expect(await list("destacados=true")).toHaveLength(6);
    // Con cursor: de dos en dos.
    const page = PlanListSchema.parse(
      await (await call(fetch, "GET", "/v1/planes?limit=4")).json(),
    );
    expect(page.plans).toHaveLength(4);
    expect(page.nextCursor).not.toBeNull();
  });

  it("guardados: 4 planes, 3 lugares y 2 listas de partida, con la forma del contrato", async () => {
    const { fetch } = installMaqueta();
    const saved = SavedPlanListSchema.parse(
      await (await call(fetch, "GET", "/v1/guardados/planes")).json(),
    );
    expect(saved.plans).toHaveLength(4);
    expect(
      SavedPlaceListSchema.parse(await (await call(fetch, "GET", "/v1/guardados/lugares")).json())
        .places,
    ).toHaveLength(3);
    const lists = SavedListsSchema.parse(
      await (await call(fetch, "GET", "/v1/guardados/listas")).json(),
    ).lists;
    expect(lists.map((list) => list.name)).toEqual(["Para Lisboa", "Comer en Kioto"]);
    const first = lists[0];
    expect(
      SavedListSchema.parse(
        await (await call(fetch, "GET", `/v1/guardados/listas/${first?.id ?? ""}`)).json(),
      ).items,
    ).toHaveLength(first?.itemCount ?? -1);
  });

  it("guardados: guardar y quitar un plan cambia la lista y la marca de la ficha", async () => {
    const { fetch } = installMaqueta();
    const all = PlanListSchema.parse(await (await call(fetch, "GET", "/v1/planes")).json());
    const sixth = all.plans[5]?.id ?? "";
    const saved = async () =>
      SavedPlanListSchema.parse(await (await call(fetch, "GET", "/v1/guardados/planes")).json())
        .plans;
    const flag = async () =>
      ((await (await call(fetch, "GET", `/v1/planes/${sixth}`)).json()) as { saved: boolean })
        .saved;
    expect(await flag()).toBe(false);
    expect((await call(fetch, "PUT", `/v1/guardados/planes/${sixth}`)).status).toBe(204);
    expect(await saved()).toHaveLength(5);
    expect(await flag()).toBe(true);
    expect((await call(fetch, "DELETE", `/v1/guardados/planes/${sixth}`)).status).toBe(204);
    expect(await saved()).toHaveLength(4);
    expect(
      (await call(fetch, "PUT", "/v1/guardados/planes/f6a00000-0000-4000-8000-0000000000ff"))
        .status,
    ).toBe(404);
  });

  it("guardados: crear una lista (de grupo solo con un viaje mío) y añadirle y quitarle elementos", async () => {
    const { fetch } = installMaqueta();
    const post = async (body: unknown) => await call(fetch, "POST", "/v1/guardados/listas", body);
    expect((await post({ name: "X", visibility: "trip", tripId: "no-existe" })).status).toBe(404);
    const created = SavedListSchema.parse(
      await (await post({ name: "Con Ana", visibility: "trip", tripId: TRIP_IDS.kioto })).json(),
    );
    const plan = (await (await call(fetch, "GET", "/v1/guardados/planes")).json()) as {
      plans: { id: string }[];
    };
    const path = `/v1/guardados/listas/${created.id}`;
    const item = (await (
      await call(fetch, "POST", `${path}/elementos`, { planId: plan.plans[0]?.id })
    ).json()) as { id: string };
    expect(SavedListSchema.parse(await (await call(fetch, "GET", path)).json()).items).toHaveLength(
      1,
    );
    expect((await call(fetch, "DELETE", `${path}/elementos/${item.id}`)).status).toBe(204);
    expect(SavedListSchema.parse(await (await call(fetch, "GET", path)).json()).items).toHaveLength(
      0,
    );
    expect((await call(fetch, "DELETE", path)).status).toBe(204);
    expect((await call(fetch, "GET", path)).status).toBe(404);
  });

  it("guardados: guardar una parada como lugar es idempotente", async () => {
    const { fetch } = installMaqueta();
    const all = PlanListSchema.parse(await (await call(fetch, "GET", "/v1/planes")).json());
    const plan = (await (
      await call(fetch, "GET", `/v1/planes/${all.plans[5]?.id ?? ""}`)
    ).json()) as {
      id: string;
      itinerary: { stops: { id: string }[] }[];
    };
    const body = { planId: plan.id, stopId: plan.itinerary[0]?.stops[0]?.id };
    const one = (await (await call(fetch, "POST", "/v1/guardados/lugares", body)).json()) as {
      id: string;
    };
    const two = (await (await call(fetch, "POST", "/v1/guardados/lugares", body)).json()) as {
      id: string;
    };
    expect(two.id).toBe(one.id);
    expect(
      SavedPlaceListSchema.parse(await (await call(fetch, "GET", "/v1/guardados/lugares")).json())
        .places,
    ).toHaveLength(4);
  });

  it("cartera: las reservas de Kioto y crear, editar, subir y eliminar una", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    type Listed = { bookings: { id: string; title: string; code: unknown; startDate: string }[] };
    const list = (await (await call(fetch, "GET", `${kioto}/reservas`)).json()) as Listed;
    expect(list.bookings.map((booking) => booking.title)).toEqual([
      "Vuelo Madrid → Osaka",
      "Hotel en Gion · 3 noches",
      "Ceremonia del té",
      "Seguro de viaje",
    ]);
    expect(list.bookings[2]?.code).toEqual({ text: "TT-TE-2-PLAZAS-1530", format: "qr" });
    const body = {
      id: "e2000000-0000-4000-8000-0000000000aa",
      kind: "activity",
      title: "Museo Manga",
      startDate: list.bookings[0]?.startDate,
      startTime: "10:00",
      endDate: null,
      endTime: null,
      locator: null,
      notes: null,
      price: null,
      code: null,
      visibility: "private",
    };
    const created = await call(fetch, "POST", `${kioto}/reservas`, body);
    expect(created.status).toBe(201);
    // Mismo id: la misma reserva, sin duplicarla.
    expect((await call(fetch, "POST", `${kioto}/reservas`, body)).status).toBe(201);
    const path = `${kioto}/reservas/${body.id}`;
    const updated = await call(fetch, "PUT", path, {
      ...body,
      title: "Museo Internacional del Manga",
    });
    expect(((await updated.json()) as { title: string }).title).toBe(
      "Museo Internacional del Manga",
    );
    const form = new FormData();
    form.append("id", "e2000000-0000-4000-8000-0000000000ab");
    form.append("file", "%PDF-1.7");
    const uploaded = await fetch(
      new Request(`${BASE}${path}/ficheros`, { method: "POST", body: form }),
    );
    expect(uploaded.status).toBe(201);
    expect((await call(fetch, "DELETE", path)).status).toBe(204);
    expect((await call(fetch, "GET", path)).status).toBe(404);
    const after = (await (await call(fetch, "GET", `${kioto}/reservas`)).json()) as Listed;
    expect(after.bookings).toHaveLength(4);
  });

  it("fotos: el álbum de Kioto y subir, recolocar y borrar una", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    type Listed = { photos: { id: string; dayNumber: number | null; stopId: string | null }[] };
    const list = (await (await call(fetch, "GET", `${kioto}/fotos`)).json()) as Listed;
    expect(list.photos).toHaveLength(34);
    expect(list.photos.filter((photo) => photo.dayNumber === 1)).toHaveLength(12);
    expect(list.photos.filter((photo) => photo.dayNumber === 2)).toHaveLength(19);
    expect(list.photos.filter((photo) => photo.dayNumber === null)).toHaveLength(3);
    const id = "f3000000-0000-4000-8000-0000000000aa";
    const form = new FormData();
    form.append("id", id);
    form.append("takenAt", "2030-10-15T09:30");
    form.append("dayNumber", "2");
    form.append("width", "2048");
    form.append("height", "1536");
    const upload = async () =>
      await fetch(new Request(`${BASE}${kioto}/fotos`, { method: "POST", body: form }));
    const created = await upload();
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ id, dayNumber: 2, stopId: null, mine: true });
    // Mismo id: la misma foto, sin duplicarla.
    expect((await upload()).status).toBe(201);
    const path = `${kioto}/fotos/${id}`;
    const moved = await call(fetch, "PATCH", path, { dayNumber: 3, stopId: null });
    expect(await moved.json()).toMatchObject({ dayNumber: 3, stopId: null });
    expect((await call(fetch, "DELETE", path)).status).toBe(204);
    expect((await call(fetch, "DELETE", path)).status).toBe(404);
    const after = (await (await call(fetch, "GET", `${kioto}/fotos`)).json()) as Listed;
    expect(after.photos).toHaveLength(34);
  });

  it("vídeos: lista, mover y la marca de privado", async () => {
    const { fetch } = installMaqueta();
    const kioto = `/v1/viajes/${TRIP_IDS.kioto}`;
    type Listed = { videos: { id: string; stopId: string | null; private: boolean }[] };
    const list = async () => (await (await call(fetch, "GET", `${kioto}/videos`)).json()) as Listed;
    expect((await list()).videos).toMatchObject([{ id: MAQUETA_VIDEO_ID, private: false }]);
    const path = `${kioto}/videos/${MAQUETA_VIDEO_ID}`;
    const moved = await call(fetch, "PATCH", path, { dayNumber: 2, stopId: null });
    expect(await moved.json()).toMatchObject({ dayNumber: 2, stopId: null });
    expect((await list()).videos[0]?.stopId).toBeNull();
    const memoryId = "f5000000-0000-4000-8000-0000000000aa";
    await call(fetch, "POST", `${kioto}/recuerdos`, { id: memoryId, visibility: "private" });
    const form = new FormData();
    form.append("id", "f3000000-0000-4000-8000-0000000000ab");
    form.append("memoryId", memoryId);
    const created = await fetch(
      new Request(`${BASE}${kioto}/fotos`, { method: "POST", body: form }),
    );
    expect(await created.json()).toMatchObject({ private: true });
    expect((await call(fetch, "DELETE", path)).status).toBe(204);
    expect((await list()).videos).toEqual([]);
  });

  it("el arranque registra la cadena centinela", () => {
    installMaqueta();
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining(MAQUETA_CENTINELA));
  });

  it("uses a plan in a trip, in a new one, and adds a stop to a day", async () => {
    const server = createMaquetaServer();
    const send = async (method: string, path: string, body?: unknown) =>
      await server(
        new Request(`http://maqueta.test${path}`, {
          method,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          headers: { "Content-Type": "application/json" },
        }),
      );
    const plan = "f6a00000-0000-4000-8000-000000000001";
    const options = (await (await send("GET", `/v1/planes/${plan}/usar/opciones`)).json()) as {
      trips: { tripId: string; name: string; startDays: number[]; destinationMismatch: boolean }[];
    };
    const lisboa = options.trips.find((trip) => trip.name === "Lisboa");
    expect(lisboa).toMatchObject({ startDays: [1, 2, 3], destinationMismatch: false });
    expect(options.trips.find((trip) => trip.name === "Kioto")?.destinationMismatch).toBe(true);

    const used = await send("POST", `/v1/planes/${plan}/usar`, {
      trip: { arrivalDate: "2027-05-20" },
      startDay: 1,
    });
    expect(used.status).toBe(201);
    const { tripId } = (await used.json()) as { tripId: string };
    const created = (await (await send("GET", `/v1/viajes/${tripId}`)).json()) as {
      stopCount: number;
      plan: { planId: string };
    };
    expect(created.plan.planId).toBe(plan);
    expect(created.stopCount).toBeGreaterThan(0);

    const stop = "f6b00000-0001-4000-8000-000000000102";
    const added = await send("POST", `/v1/planes/${plan}/paradas/${stop}/a-mi-dia`, {
      tripId,
      dayNumber: 1,
    });
    expect(added.status).toBe(201);
  });

  it("publicar: mis planes, el borrador de Kioto, guardarlo, presupuesto y enviarlo", async () => {
    const { fetch } = installMaqueta();
    const json = async (method: string, path: string, body?: unknown) =>
      (await (await call(fetch, method, path, body)).json()) as unknown;
    const DraftSchema = contract("PlanDraft") as z.ZodType<{
      planId: string;
      step: number;
      itinerary: { stops: unknown[] }[];
    }>;
    const MyPlansSchema = contract("MyPlanList") as z.ZodType<{
      plans: { id: string; status: string; sourceTripId: string | null }[];
    }>;
    const BudgetSchema = contract("PlanDraftBudget");

    const mine = MyPlansSchema.parse(await json("GET", "/v1/mis-planes"));
    const seeded = mine.plans.find((plan) => plan.sourceTripId === TRIP_IDS.kioto);
    expect(seeded?.status).toBe("draft");
    const path = `/v1/mis-planes/${seeded?.id ?? ""}/borrador`;
    const draft = DraftSchema.parse(await json("GET", path));
    expect(draft.itinerary.length).toBeGreaterThan(1);
    BudgetSchema.parse(await json("GET", `${path}/presupuesto`));
    const { planId, ...update } = draft;
    expect(DraftSchema.parse(await json("PUT", path, { ...update, step: 3 })).step).toBe(3);
    DraftSchema.parse(await json("POST", `${path}/recargar`));
    const created = DraftSchema.parse(
      await json("POST", "/v1/mis-planes", { tripId: TRIP_IDS.lisboa }),
    );
    expect(created.step).toBe(1);
    await json("POST", `/v1/mis-planes/${planId}/enviar`, { confirmed: true });
    const after = MyPlansSchema.parse(await json("GET", "/v1/mis-planes"));
    expect(after.plans.find((plan) => plan.id === planId)?.status).toBe("in_review");
  });

  it("mis planes: uno de cada estado, ocultar, mostrar, versión nueva y eliminar", async () => {
    const { fetch } = installMaqueta();
    const json = async (method: string, path: string, body?: unknown) =>
      (await (await call(fetch, method, path, body)).json()) as unknown;
    const MyPlansSchema = contract("MyPlanList") as z.ZodType<{
      plans: { id: string; status: string; publishedVersion: number | null; rejection: unknown }[];
    }>;
    const list = async () => MyPlansSchema.parse(await json("GET", "/v1/mis-planes")).plans;

    const mine = await list();
    expect(mine.map((plan) => plan.status).sort()).toEqual([
      "draft",
      "hidden",
      "in_review",
      "published",
      "rejected",
    ]);
    const published = mine.find((plan) => plan.status === "published")?.id ?? "";
    expect((await call(fetch, "GET", `/v1/planes/${published}`)).status).toBe(200);
    await json("POST", `/v1/mis-planes/${published}/ocultar`);
    expect((await list()).find((plan) => plan.id === published)?.status).toBe("hidden");
    await json("POST", `/v1/mis-planes/${published}/mostrar`);
    contract("PlanDraft").parse(await json("POST", `/v1/mis-planes/${published}/nueva-version`));

    const rejected = mine.find((plan) => plan.status === "rejected")?.id ?? "";
    // Sin validar con el contrato: el esquema generado pierde el `null` del nivel de precio.
    expect((await call(fetch, "GET", `/v1/mis-planes/${rejected}/borrador`)).status).toBe(200);
    expect((await call(fetch, "DELETE", `/v1/mis-planes/${rejected}`)).status).toBe(204);
    expect((await list()).some((plan) => plan.id === rejected)).toBe(false);
  });

  it("revisión: 404 sin `?revisor=si`; con él, la cola, la ficha marcada y las decisiones", async () => {
    const plain = createMaquetaServer(new Date());
    expect((await plain(new Request(`${BASE}/v1/revision/planes`))).status).toBe(404);

    const server = createMaquetaServer(new Date(), { revisor: true });
    const ask = async (method: string, path: string, body?: unknown) =>
      await server(
        new Request(`${BASE}${path}`, {
          method,
          ...(body === undefined
            ? {}
            : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
        }),
      );
    const queue = contract("ReviewQueue") as z.ZodType<{ plans: { id: string }[] }>;
    const list = async () =>
      queue.parse(await (await ask("GET", "/v1/revision/planes")).json()).plans;
    const [first] = await list();
    const id = first?.id ?? "";
    const plan = (contract("ReviewPlan") as z.ZodType<{ media: { people: string }[] }>).parse(
      await (await ask("GET", `/v1/revision/planes/${id}`)).json(),
    );
    expect(plan.media.map((media) => media.people)).toEqual(
      expect.arrayContaining(["permission", "blurred"]),
    );
    expect((await ask("POST", `/v1/revision/planes/${id}/aprobar`)).status).toBe(200);
    expect(await list()).toEqual([]);
    expect((await ask("GET", `/v1/revision/planes/${id}`)).status).toBe(404);
    expect((await ask("POST", `/v1/revision/planes/${id}/rechazar`)).status).toBe(409);
    expect(
      (await ask("POST", `/v1/revision/planes/${id}/destacar`, { featured: true })).status,
    ).toBe(200);
    // También los planes de partida, y su ficha lo dice.
    const starter = "f6a00000-0000-4000-8000-000000000003";
    const featuredOf = async () =>
      ((await (await ask("GET", `/v1/planes/${starter}`)).json()) as { featured: boolean })
        .featured;
    for (const featured of [false, true]) {
      const done = await ask("POST", `/v1/revision/planes/${starter}/destacar`, { featured });
      expect(done.status).toBe(200);
      contract("MyPlan").parse(await done.json());
      expect(await featuredOf()).toBe(featured);
    }
  });
});
