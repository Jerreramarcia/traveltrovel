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
import {
  LUCIA_ID,
  LUCIA_LIST_ID,
  LUCIA_USERNAME,
  MAQUETA_QUEUE_KEYS,
  MAQUETA_REVIEW_IDS,
} from "./comunidad";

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
  visibility: string;
  moderated: boolean;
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

  it("mis planes: uno de cada estado (también retirado), ocultar, mostrar, versión nueva y eliminar", async () => {
    const { fetch } = installMaqueta();
    const json = async (method: string, path: string, body?: unknown) =>
      (await (await call(fetch, method, path, body)).json()) as unknown;
    const MyPlansSchema = contract("MyPlanList") as z.ZodType<{
      plans: {
        id: string;
        status: string;
        publishedVersion: number | null;
        rejection: unknown;
        removal: unknown;
      }[];
    }>;
    const list = async () => MyPlansSchema.parse(await json("GET", "/v1/mis-planes")).plans;

    const mine = await list();
    expect(mine.map((plan) => plan.status).sort()).toEqual([
      "draft",
      "hidden",
      "in_review",
      "published",
      "rejected",
      "removed",
    ]);
    // El retirado por moderación dice por qué y no se vuelve a mostrar (409, como la API).
    const removed = mine.find((plan) => plan.status === "removed");
    expect(removed?.removal).toEqual({ reason: "photos", at: expect.any(String) as unknown });
    const removedId = removed?.id ?? "";
    expect((await call(fetch, "POST", `/v1/mis-planes/${removedId}/mostrar`)).status).toBe(409);
    expect((await call(fetch, "POST", `/v1/mis-planes/${removedId}/ocultar`)).status).toBe(409);
    // Enviar su versión nueva no le quita «Retirado» (como la API, porque tiene versión publicada):
    // sigue «retirado + Revisar» hasta que se apruebe.
    contract("PlanDraft").parse(await json("POST", `/v1/mis-planes/${removedId}/nueva-version`));
    await json("POST", `/v1/mis-planes/${removedId}/enviar`, { confirmed: true });
    expect((await list()).find((plan) => plan.id === removedId)).toMatchObject({
      status: "removed",
      removal: { reason: "photos" },
    });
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
    type Badge = {
      requested: boolean;
      evidence: { summary: { stopsWithEvidence: number; totalStops: number } } | null;
    };
    const plan = (
      contract("ReviewPlan") as z.ZodType<{ media: { people: string }[]; badge: Badge }>
    ).parse(await (await ask("GET", `/v1/revision/planes/${id}`)).json());
    expect(plan.media.map((media) => media.people)).toEqual(
      expect.arrayContaining(["permission", "blurred"]),
    );
    // El enviado pide la insignia: trae sus pruebas y aprobar exige decidirla (y negarla, un motivo).
    expect(plan.badge.requested).toBe(true);
    expect(plan.badge.evidence?.summary.totalStops).toBeGreaterThan(0);
    const approve = `/v1/revision/planes/${id}/aprobar`;
    expect((await ask("POST", approve)).status).toBe(400);
    expect((await ask("POST", approve, {})).status).toBe(400);
    expect((await ask("POST", approve, { badge: { grant: false, reason: " " } })).status).toBe(400);
    expect((await ask("POST", approve, { badge: { grant: true, reason: null } })).status).toBe(200);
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

  it("revisión: una versión nueva sin pedir la insignia la conserva o, con `grant: false`, la quita", async () => {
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
    const id = "f6e00000-0000-4000-8000-000000000003";
    const approve = `/v1/revision/planes/${id}/aprobar`;
    type Badge = { requested: boolean; current: boolean };
    const badgeOf = async () =>
      (contract("ReviewPlan") as z.ZodType<{ badge: Badge }>).parse(
        await (await ask("GET", `/v1/revision/planes/${id}`)).json(),
      ).badge;
    // Una versión nueva que no pide la insignia, enviada otra vez.
    const resubmit = async () => {
      const update = (await (
        await ask("POST", `/v1/mis-planes/${id}/nueva-version`)
      ).json()) as Record<string, unknown>;
      delete update["planId"];
      await ask("PUT", `/v1/mis-planes/${id}/borrador`, { ...update, badgeRequested: false });
      await ask("POST", `/v1/mis-planes/${id}/enviar`, { confirmed: true });
    };

    // La primera vez la pide y se concede.
    expect((await ask("POST", approve, { badge: { grant: true, reason: null } })).status).toBe(200);
    await resubmit();
    expect(await badgeOf()).toEqual({ requested: false, current: true, evidence: null });
    // Sin `badge`, la conserva.
    expect((await ask("POST", approve)).status).toBe(200);
    await resubmit();
    expect((await badgeOf()).current).toBe(true);
    // Con `grant: false`, la quita.
    expect(
      (await ask("POST", approve, { badge: { grant: false, reason: "No son del viaje." } })).status,
    ).toBe(200);
    await resubmit();
    expect((await badgeOf()).current).toBe(false);
    // Ni pedida ni concedida: no se puede conceder.
    expect((await ask("POST", approve, { badge: { grant: true, reason: null } })).status).toBe(400);
  });

  it("publicar: el borrador lleva `updatedAt` y `badgeRequested`, y guardar los conserva", async () => {
    const { fetch } = installMaqueta();
    type Draft = { updatedAt: string; badgeRequested: boolean; summaryTouched?: boolean };
    const DraftSchema = contract("PlanDraft") as z.ZodType<Draft>;
    const MyPlansSchema = contract("MyPlanList") as z.ZodType<{
      plans: { id: string; status: string }[];
    }>;
    const mine = MyPlansSchema.parse(await (await call(fetch, "GET", "/v1/mis-planes")).json());
    const draftId = mine.plans.find((plan) => plan.status === "draft")?.id ?? "";
    const path = `/v1/mis-planes/${draftId}/borrador`;
    const draft = DraftSchema.parse(await (await call(fetch, "GET", path)).json());
    expect(draft.badgeRequested).toBe(false);
    expect(Date.parse(draft.updatedAt)).not.toBeNaN();
    // El cuerpo del PUT, sin lo que solo devuelve la API (`JSON.stringify` quita los `undefined`).
    const rest = { ...draft, planId: undefined, updatedAt: undefined };
    const saved = DraftSchema.parse(
      await (
        await call(fetch, "PUT", path, { ...rest, badgeRequested: true, summaryTouched: true })
      ).json(),
    );
    expect(saved).toMatchObject({ badgeRequested: true, summaryTouched: true });
  });
});

const LISBOA_PLAN = "f6a00000-0000-4000-8000-000000000001";
const KIOTO_PLAN = "f6a00000-0000-4000-8000-000000000002";
const ROMA_PLAN = "f6a00000-0000-4000-8000-000000000003";
const UNKNOWN = "f6a00000-0000-4000-8000-0000000000ff";

type ReviewListShape = {
  summary: { average: number | null; count: number; histogram: Record<string, number> };
  permission: {
    allowed: boolean;
    reason: string | null;
    trip: { tripId: string } | null;
    trips: { tripId: string }[];
    myReviewId: string | null;
  };
  reviews: { id: string; mine: boolean; media: unknown[]; edited: boolean; stars: number }[];
  nextCursor: string | null;
};

describe("maqueta · comunidad", () => {
  const ReviewListSchema = contract("ReviewList") as z.ZodType<ReviewListShape>;
  const ReviewSchema = contract("Review") as z.ZodType<{
    id: string;
    mine: boolean;
    edited: boolean;
  }>;
  const ReviewPhotoResultSchema = contract("ReviewPhotoResult");
  const HiddenCreatorListSchema = contract("HiddenCreatorList") as z.ZodType<{
    creators: { profileId: string; name: string }[];
  }>;
  const CreatorPageSchema = contract("CreatorPage") as z.ZodType<{
    profileId: string;
    username: string | null;
    city: string | null;
    bio: string | null;
    rating: { average: number | null; count: number };
    plans: { id: string }[];
    lists: { id: string }[];
    hiddenByMe: boolean;
  }>;
  const PublicListSchema = contract("PublicList") as z.ZodType<{
    id: string;
    owner: { profileLink: { username: string | null } };
    items: ({ type: "plan"; plan: { id: string } } | { type: "place"; place: { name: string } })[];
  }>;
  const ReportSchema = contract("Report") as z.ZodType<{
    id: string;
    targetType: string;
    planId: string | null;
  }>;
  const ModerationQueueSchema = contract("ModerationQueue") as z.ZodType<{
    items: { targetKey: string; count: number; targetType: string }[];
    nextCursor: string | null;
  }>;
  const StopNoticeSchema = contract("StopNotice") as z.ZodType<{ id: string; kind: string }>;
  const PlanListRatedSchema = contract("PlanList") as z.ZodType<{
    plans: { id: string; verified: boolean; rating: { average: number | null; count: number } }[];
  }>;

  const reviewsOf = async (fetchFn: typeof fetch, planId: string, query = "") =>
    ReviewListSchema.parse(
      await (await call(fetchFn, "GET", `/v1/planes/${planId}/resenas${query}`)).json(),
    );
  const codeOf = async (res: Response) => ErrorResponseSchema.parse(await res.json()).error.code;

  it("reseñas: el plan de Lisboa trae 3, con su nota, el filtro de fotos y el permiso", async () => {
    const { fetch } = installMaqueta();
    const all = await reviewsOf(fetch, LISBOA_PLAN);
    expect(all.reviews.map((review) => review.id)).toEqual([...MAQUETA_REVIEW_IDS]);
    expect(all.summary.count).toBe(3);
    expect(all.summary.average).toBeCloseTo(14 / 3);
    expect(all.summary.histogram).toEqual({ "1": 0, "2": 0, "3": 0, "4": 1, "5": 2 });
    expect(all.nextCursor).toBeNull();
    // Marta es la autora del plan de Lisboa: no puede reseñarlo.
    expect(all.permission).toEqual({
      allowed: false,
      reason: "author",
      trip: null,
      trips: [],
      myReviewId: null,
    });
    const photos = await reviewsOf(fetch, LISBOA_PLAN, "?filter=photos");
    expect(photos.reviews.length).toBeGreaterThan(0);
    expect(photos.reviews.length).toBeLessThan(3);
    expect(photos.reviews.every((review) => review.media.length > 0)).toBe(true);
    // Sin reseñas, la nota es `null`; sin viaje con el plan, no se puede reseñar.
    const roma = await reviewsOf(fetch, ROMA_PLAN);
    expect(roma.summary).toMatchObject({ average: null, count: 0 });
    expect(roma.permission.reason).toBe("not_traveled");
    expect((await call(fetch, "GET", `/v1/planes/${UNKNOWN}/resenas`)).status).toBe(404);
    // La tarjeta lleva la nota y la insignia.
    const list = PlanListRatedSchema.parse(await (await call(fetch, "GET", "/v1/planes")).json());
    expect(list.plans.find((plan) => plan.id === LISBOA_PLAN)).toMatchObject({
      verified: true,
      rating: { count: 3 },
    });
  });

  it("reseñas: escribir, repetir (409), editar y borrar la propia en el plan de Kioto", async () => {
    const { fetch } = installMaqueta();
    const before = await reviewsOf(fetch, KIOTO_PLAN);
    expect(before.permission).toMatchObject({ allowed: true, reason: null, myReviewId: null });
    const tripId = before.permission.trip?.tripId ?? "";
    expect(tripId).toBe(TRIP_IDS.kioto);
    expect(before.permission.trips.map((trip) => trip.tripId)).toEqual([TRIP_IDS.kioto]);
    const form = new FormData();
    form.append("id", "f7000000-0000-4000-8000-0000000000aa");
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("people", "none");
    const uploaded = await fetch(
      new Request(`${BASE}/v1/planes/${KIOTO_PLAN}/resenas/fotos`, { method: "POST", body: form }),
    );
    expect(uploaded.status).toBe(201);
    const { mediaId } = ReviewPhotoResultSchema.parse(await uploaded.json()) as { mediaId: string };
    const input = {
      tripId,
      stars: 4,
      tags: ["exact_times"],
      text: "Muy bien elegido.",
      media: [{ kind: "upload", mediaId }],
    };
    const created = await call(fetch, "POST", `/v1/planes/${KIOTO_PLAN}/resenas`, input);
    expect(created.status).toBe(201);
    const review = ReviewSchema.parse(await created.json());
    expect(review).toMatchObject({ mine: true, edited: false });
    const again = await call(fetch, "POST", `/v1/planes/${KIOTO_PLAN}/resenas`, input);
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe("ALREADY_REVIEWED");
    const after = await reviewsOf(fetch, KIOTO_PLAN);
    expect(after.permission).toMatchObject({
      allowed: false,
      reason: "already",
      myReviewId: review.id,
    });
    expect(after.summary).toMatchObject({ average: 4, count: 1 });
    const content = { ...input, tripId: undefined };
    const edited = await call(fetch, "PATCH", `/v1/resenas/${review.id}`, {
      ...content,
      stars: 5,
    });
    expect(ReviewSchema.parse(await edited.json()).edited).toBe(true);
    expect((await reviewsOf(fetch, KIOTO_PLAN)).summary.average).toBe(5);
    expect((await call(fetch, "DELETE", `/v1/resenas/${review.id}`)).status).toBe(204);
    expect((await call(fetch, "DELETE", `/v1/resenas/${review.id}`)).status).toBe(404);
    expect((await reviewsOf(fetch, KIOTO_PLAN)).summary.count).toBe(0);
    // La ajena no se edita; el plan propio no se reseña ni se le suben fotos.
    const other = MAQUETA_REVIEW_IDS[0];
    expect((await call(fetch, "PATCH", `/v1/resenas/${other}`, content)).status).toBe(404);
    const own = await call(fetch, "POST", `/v1/planes/${LISBOA_PLAN}/resenas`, input);
    expect(own.status).toBe(403);
    expect(await codeOf(own)).toBe("REVIEW_NOT_ALLOWED");
    const ownPhoto = await fetch(
      new Request(`${BASE}/v1/planes/${LISBOA_PLAN}/resenas/fotos`, { method: "POST", body: form }),
    );
    expect(ownPhoto.status).toBe(403);
    // Sin estrellas, petición inválida.
    const invalid = await call(fetch, "POST", `/v1/planes/${KIOTO_PLAN}/resenas`, {
      ...input,
      stars: 0,
    });
    expect(invalid.status).toBe(400);
  });

  it("creadores ocultos: ocultar quita sus planes y sus reseñas, y volver a verlos los trae", async () => {
    const { fetch } = installMaqueta();
    const hidden = async () =>
      HiddenCreatorListSchema.parse(
        await (await call(fetch, "GET", "/v1/creadores-ocultos")).json(),
      ).creators;
    const planIds = async () =>
      PlanListRatedSchema.parse(await (await call(fetch, "GET", "/v1/planes")).json()).plans.map(
        (plan) => plan.id,
      );
    expect(await hidden()).toEqual([]);
    expect((await call(fetch, "PUT", `/v1/creadores-ocultos/${LUCIA_ID}`)).status).toBe(204);
    expect((await call(fetch, "PUT", `/v1/creadores-ocultos/${LUCIA_ID}`)).status).toBe(204);
    expect(await hidden()).toEqual([{ profileId: LUCIA_ID, name: "Lucía F." }]);
    expect(await planIds()).not.toContain(ROMA_PLAN);
    // Lucía también reseñó Lisboa: ya no la veo.
    expect((await reviewsOf(fetch, LISBOA_PLAN)).reviews).toHaveLength(2);
    expect((await call(fetch, "DELETE", `/v1/creadores-ocultos/${LUCIA_ID}`)).status).toBe(204);
    expect(await hidden()).toEqual([]);
    expect(await planIds()).toContain(ROMA_PLAN);
    expect((await call(fetch, "PUT", `/v1/creadores-ocultos/${UNKNOWN}`)).status).toBe(404);
  });

  it("creadores: Marta sin perfil público (por id) y Lucía con él (por @usuario)", async () => {
    const { fetch } = installMaqueta();
    const marta = CreatorPageSchema.parse(
      await (await call(fetch, "GET", `/v1/creadores/${fixtureProfile().id}`)).json(),
    );
    expect(marta).toMatchObject({ username: null, city: null, bio: null, lists: [] });
    expect(marta.plans.map((plan) => plan.id)).toContain(LISBOA_PLAN);
    expect(marta.rating.count).toBe(3);
    expect((await call(fetch, "GET", `/v1/perfil/${fixtureProfile().username}`)).status).toBe(404);
    const lucia = CreatorPageSchema.parse(
      await (await call(fetch, "GET", `/v1/perfil/${LUCIA_USERNAME}`)).json(),
    );
    expect(lucia).toMatchObject({ profileId: LUCIA_ID, username: LUCIA_USERNAME });
    expect(lucia.city).not.toBeNull();
    expect(lucia.lists.map((list) => list.id)).toEqual([LUCIA_LIST_ID]);
    expect(lucia.plans.map((plan) => plan.id)).toEqual([ROMA_PLAN]);
    CreatorPageSchema.parse(await (await call(fetch, "GET", `/v1/creadores/${LUCIA_ID}`)).json());
    expect((await call(fetch, "GET", `/v1/creadores/${UNKNOWN}`)).status).toBe(404);
    expect((await call(fetch, "GET", "/v1/perfil/nadie.aqui")).status).toBe(404);
  });

  it("creadores: el «Perfil público» de Marta no abre la página de quien no publica", async () => {
    const { fetch } = installMaqueta();
    const lisboa = contract("ReviewList").parse(
      await (await call(fetch, "GET", `/v1/planes/${LISBOA_PLAN}/resenas`)).json(),
    ) as { reviews: { author: { profileLink: { profileId: string } | null } }[] };
    const others = lisboa.reviews
      .map((review) => review.author.profileLink?.profileId ?? "")
      .filter((id) => id !== LUCIA_ID);
    expect(others).toHaveLength(2);
    const before = CreatorPageSchema.parse(
      await (await call(fetch, "GET", `/v1/creadores/${LUCIA_ID}`)).json(),
    );
    await call(fetch, "PATCH", "/v1/perfil/yo", {
      preferences: { privacy: { publicProfile: true } },
    });
    for (const id of others) {
      expect((await call(fetch, "GET", `/v1/creadores/${id}`)).status).toBe(404);
    }
    const marta = CreatorPageSchema.parse(
      await (await call(fetch, "GET", `/v1/perfil/${fixtureProfile().username}`)).json(),
    );
    expect(marta).toMatchObject({
      profileId: fixtureProfile().id,
      username: fixtureProfile().username,
      city: fixtureProfile().city,
    });
    expect(
      CreatorPageSchema.parse(await (await call(fetch, "GET", `/v1/creadores/${LUCIA_ID}`)).json()),
    ).toEqual(before);
  });

  it("creadores ocultos: ocultarse a una misma es 400", async () => {
    const { fetch } = installMaqueta();
    const res = await call(fetch, "PUT", `/v1/creadores-ocultos/${fixtureProfile().id}`);
    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe("INVALID_REQUEST");
  });

  it("listas públicas: la de Lucía por su enlace; una mía necesita el perfil público", async () => {
    const { fetch } = installMaqueta();
    const lucia = PublicListSchema.parse(
      await (await call(fetch, "GET", `/v1/listas/${LUCIA_LIST_ID}`)).json(),
    );
    expect(lucia.owner.profileLink.username).toBe(LUCIA_USERNAME);
    expect(lucia.items.map((item) => item.type)).toEqual(["plan", "place"]);
    const body = { name: "Lo mejor de Lisboa", visibility: "public", tripId: null };
    const refused = await call(fetch, "POST", "/v1/guardados/listas", body);
    expect(refused.status).toBe(409);
    expect(await codeOf(refused)).toBe("PROFILE_NOT_PUBLIC");
    await call(fetch, "PATCH", "/v1/perfil/yo", {
      preferences: { privacy: { publicProfile: true } },
    });
    const created = await call(fetch, "POST", "/v1/guardados/listas", body);
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    PublicListSchema.parse(await (await call(fetch, "GET", `/v1/listas/${id}`)).json());
    const me = CreatorPageSchema.parse(
      await (await call(fetch, "GET", `/v1/perfil/${fixtureProfile().username}`)).json(),
    );
    expect(me.lists.map((list) => list.id)).toEqual([id]);
    // Una de grupo no pasa a pública; una privada no se ve por su enlace.
    const group = (await (
      await call(fetch, "POST", "/v1/guardados/listas", {
        name: "Con Ana",
        visibility: "trip",
        tripId: TRIP_IDS.kioto,
      })
    ).json()) as { id: string };
    const toPublic = await call(fetch, "PUT", `/v1/guardados/listas/${group.id}`, {
      name: "Con Ana",
      visibility: "public",
      tripId: null,
    });
    expect(toPublic.status).toBe(400);
    const lists = (await (await call(fetch, "GET", "/v1/guardados/listas")).json()) as {
      lists: { id: string; visibility: string }[];
    };
    const priv = lists.lists.find((list) => list.visibility === "private")?.id ?? "";
    expect((await call(fetch, "GET", `/v1/listas/${priv}`)).status).toBe(404);
    // Apagar el perfil público deja sus listas públicas en «Solo yo».
    await call(fetch, "PATCH", "/v1/perfil/yo", {
      preferences: { privacy: { publicProfile: false } },
    });
    expect((await call(fetch, "GET", `/v1/listas/${id}`)).status).toBe(404);
  });

  it("listas: una retirada por moderación lo dice (`moderated`) y ya no pasa a pública", async () => {
    const server = createMaquetaServer(new Date(), { revisor: true });
    const ask = (method: string, path: string, body?: unknown) =>
      call(async (input, init) => await server(new Request(input, init)), method, path, body);
    await ask("PATCH", "/v1/perfil/yo", { preferences: { privacy: { publicProfile: true } } });
    const body = { name: "Lo mejor de Lisboa", visibility: "public", tripId: null };
    const created = SavedListSchema.parse(
      await (await ask("POST", "/v1/guardados/listas", body)).json(),
    );
    const path = `/v1/guardados/listas/${created.id}`;
    expect(SavedListSchema.parse(await (await ask("GET", path)).json()).moderated).toBe(false);
    await ask("POST", "/v1/denuncias", {
      targetType: "list",
      targetId: created.id,
      reason: "spam",
    });
    const key = encodeURIComponent(`list:${created.id}`);
    expect(
      (await ask("POST", `/v1/revision/denuncias/${key}`, { action: "hide", reason: "own" }))
        .status,
    ).toBe(204);
    const hidden = SavedListSchema.parse(await (await ask("GET", path)).json());
    expect(hidden).toMatchObject({ moderated: true, visibility: "private" });
    expect((await ask("PUT", path, body)).status).toBe(409);
  });

  it("denuncias: la primera es 201 y repetirla devuelve la misma con 200", async () => {
    const { fetch } = installMaqueta();
    const body = { targetType: "review", targetId: MAQUETA_REVIEW_IDS[1], reason: "spam" };
    const first = await call(fetch, "POST", "/v1/denuncias", body);
    expect(first.status).toBe(201);
    const report = ReportSchema.parse(await first.json());
    const second = await call(fetch, "POST", "/v1/denuncias", body);
    expect(second.status).toBe(200);
    expect(ReportSchema.parse(await second.json()).id).toBe(report.id);
    // Como la API: la de una reseña lleva su plan, y la de un plan, el propio plan.
    expect(report.planId).toBe(LISBOA_PLAN);
    const roma = await call(fetch, "POST", "/v1/denuncias", {
      targetType: "plan",
      targetId: ROMA_PLAN,
      reason: "spam",
    });
    expect(ReportSchema.parse(await roma.json()).planId).toBe(ROMA_PLAN);
    const plan = await call(fetch, "POST", "/v1/denuncias", {
      targetType: "plan_media",
      targetId: "f6c00000-0001-4000-8000-000000000001",
      planId: LISBOA_PLAN,
      reason: "unwanted_person",
      text: "Salgo yo.",
    });
    expect(plan.status).toBe(201);
    expect(
      (
        await call(fetch, "POST", "/v1/denuncias", {
          targetType: "plan",
          targetId: UNKNOWN,
          reason: "spam",
        })
      ).status,
    ).toBe(404);
    // Un motivo de otro tipo es una petición inválida.
    expect(
      (await call(fetch, "POST", "/v1/denuncias", { ...body, reason: "false_info" })).status,
    ).toBe(400);
  });

  it("moderación: 404 sin `?revisor=si`; con él, 2 elementos y las decisiones", async () => {
    const plain = createMaquetaServer(new Date());
    expect((await plain(new Request(`${BASE}/v1/revision/denuncias`))).status).toBe(404);
    const server = createMaquetaServer(new Date(), { revisor: true });
    const ask = (method: string, path: string, body?: unknown) =>
      call(async (input, init) => await server(new Request(input, init)), method, path, body);
    const queue = async () =>
      ModerationQueueSchema.parse(await (await ask("GET", "/v1/revision/denuncias")).json());
    const first = await queue();
    expect(first.items.map((item) => item.targetKey)).toEqual([...MAQUETA_QUEUE_KEYS]);
    expect(first.items[0]?.count).toBeGreaterThan(first.items[1]?.count ?? 0);
    expect(first.nextCursor).toBeNull();
    const [mediaKey, reviewKey] = MAQUETA_QUEUE_KEYS;
    const path = (key: string) => `/v1/revision/denuncias/${encodeURIComponent(key)}`;
    // Ocultar y quitar la insignia piden una norma; la insignia, además, un plan.
    expect((await ask("POST", path(reviewKey), { action: "hide" })).status).toBe(400);
    expect(
      (await ask("POST", path(reviewKey), { action: "revoke_badge", reason: "photos" })).status,
    ).toBe(400);
    expect((await ask("POST", path(reviewKey), { action: "hide", reason: "own" })).status).toBe(
      204,
    );
    const lisboa = ReviewListSchema.parse(
      await (await ask("GET", `/v1/planes/${LISBOA_PLAN}/resenas`)).json(),
    );
    expect(lisboa.reviews).toHaveLength(2);
    expect(lisboa.summary.count).toBe(2);
    expect((await ask("POST", path(mediaKey), { action: "dismiss" })).status).toBe(204);
    expect((await queue()).items).toEqual([]);
    expect((await ask("POST", path(mediaKey), { action: "dismiss" })).status).toBe(404);
    // Una denuncia nueva entra en la bandeja.
    await ask("POST", "/v1/denuncias", { targetType: "plan", targetId: ROMA_PLAN, reason: "spam" });
    expect((await queue()).items.map((item) => item.targetKey)).toEqual([`plan:${ROMA_PLAN}`]);
    // Roma no tiene la insignia: no se puede quitar.
    const revoke = await ask("POST", path(`plan:${ROMA_PLAN}`), {
      action: "revoke_badge",
      reason: "photos",
    });
    expect(revoke.status).toBe(409);
    // Quitar la insignia a algo que no es un plan es 400 aunque no haya nada abierto.
    const notPlan = await ask("POST", path(`review:${UNKNOWN}`), {
      action: "revoke_badge",
      reason: "photos",
    });
    expect(notPlan.status).toBe(400);
  });

  it("reseñas: borrar la mía oculta por moderación la vacía (204) y no deshace la moderación", async () => {
    const server = createMaquetaServer(new Date(), { revisor: true });
    const ask = (method: string, path: string, body?: unknown) =>
      call(async (input, init) => await server(new Request(input, init)), method, path, body);
    const kioto = async () =>
      ReviewListSchema.parse(await (await ask("GET", `/v1/planes/${KIOTO_PLAN}/resenas`)).json());
    const tripId = (await kioto()).permission.trip?.tripId ?? "";
    const created = await ask("POST", `/v1/planes/${KIOTO_PLAN}/resenas`, {
      tripId,
      stars: 2,
      tags: [],
      text: "Spam",
      media: [],
    });
    const review = ReviewSchema.parse(await created.json());
    await ask("POST", "/v1/denuncias", {
      targetType: "review",
      targetId: review.id,
      reason: "spam",
    });
    const key = encodeURIComponent(`review:${review.id}`);
    expect(
      (await ask("POST", `/v1/revision/denuncias/${key}`, { action: "hide", reason: "own" }))
        .status,
    ).toBe(204);
    expect((await ask("DELETE", `/v1/resenas/${review.id}`)).status).toBe(204);
    expect((await ask("DELETE", `/v1/resenas/${review.id}`)).status).toBe(204);
    const after = await kioto();
    expect(after.permission).toMatchObject({ allowed: false, reason: "already", myReviewId: null });
    expect(after.summary.count).toBe(0);
    // Editarla sigue sin poder (404).
    expect(
      (
        await ask("PATCH", `/v1/resenas/${review.id}`, {
          stars: 5,
          tags: [],
          text: null,
          media: [],
        })
      ).status,
    ).toBe(404);
  });

  it("aviso de cambio: solo quien viajó con el plan", async () => {
    const { fetch } = installMaqueta();
    const kioto = (await (await call(fetch, "GET", `/v1/planes/${KIOTO_PLAN}`)).json()) as {
      itinerary: { stops: { id: string }[] }[];
    };
    const stop = kioto.itinerary[0]?.stops[0]?.id ?? "";
    const sent = await call(fetch, "POST", `/v1/planes/${KIOTO_PLAN}/paradas/${stop}/aviso`, {
      kind: "closed",
      text: "Cerrado por obras.",
    });
    expect(sent.status).toBe(201);
    expect(StopNoticeSchema.parse(await sent.json()).kind).toBe("closed");
    const lisboa = (await (await call(fetch, "GET", `/v1/planes/${LISBOA_PLAN}`)).json()) as {
      itinerary: { stops: { id: string }[] }[];
    };
    const forbidden = await call(
      fetch,
      "POST",
      `/v1/planes/${LISBOA_PLAN}/paradas/${lisboa.itinerary[0]?.stops[0]?.id ?? ""}/aviso`,
      { kind: "hours" },
    );
    expect(forbidden.status).toBe(403);
    expect(await codeOf(forbidden)).toBe("FORBIDDEN");
    expect(
      (
        await call(fetch, "POST", `/v1/planes/${KIOTO_PLAN}/paradas/${UNKNOWN}/aviso`, {
          kind: "hours",
        })
      ).status,
    ).toBe(404);
  });

  it("planes: «Mejor valorados», «Solo Plan probado» y «4,5 o más»", async () => {
    const { fetch } = installMaqueta();
    const list = async (query: string) =>
      PlanListRatedSchema.parse(await (await call(fetch, "GET", `/v1/planes?${query}`)).json())
        .plans;
    expect((await list("order=best_rated"))[0]?.id).toBe(LISBOA_PLAN);
    expect((await list("verified=true")).map((plan) => plan.id)).toEqual([LISBOA_PLAN]);
    expect((await list("minRating=4.5")).map((plan) => plan.id)).toEqual([LISBOA_PLAN]);
    expect(await list("minRating=4.9")).toEqual([]);
    for (const bad of ["abc", "0", "6"]) {
      expect((await call(fetch, "GET", `/v1/planes?minRating=${bad}`)).status).toBe(400);
    }
  });

  it("avisos de comunidad y la descarga de datos con la forma del contrato", async () => {
    const { fetch } = installMaqueta();
    const page = contract("NotificationPage").parse(
      await (await call(fetch, "GET", "/v1/notificaciones")).json(),
    ) as {
      items: { type: string; planId: string | null; detail: { note: string | null } | null }[];
    };
    expect(page.items.find((item) => item.type === "review_prompt")?.planId).toBe(KIOTO_PLAN);
    // El aviso de cambio lleva lo que escribió quien avisó (nunca quién).
    expect(page.items.find((item) => item.type === "stop_notice")).toMatchObject({
      planId: LISBOA_PLAN,
      actorName: null,
      detail: { note: "Ahora abre a las 10" },
    });
    expect(page.items.find((item) => item.type === "review_created")?.planId).toBe(LISBOA_PLAN);
    await call(fetch, "PUT", `/v1/creadores-ocultos/${LUCIA_ID}`);
    const data = contract("DataExport").parse(
      await (await call(fetch, "GET", "/v1/perfil/yo/datos")).json(),
    ) as { comunidad?: { hiddenCreators: unknown[] } };
    // Con la forma de la API: quién y desde cuándo, sin el nombre.
    expect(data.comunidad?.hiddenCreators).toEqual([
      { profileId: LUCIA_ID, createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown },
    ]);
  });
});
