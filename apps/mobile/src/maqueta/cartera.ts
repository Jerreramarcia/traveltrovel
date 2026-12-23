import { addDays, TRIP_IDS } from "./fixtures";
import type { Trip } from "./types";

// Reservas de la maqueta: las del boceto de la Cartera en Kioto (vuelo y hotel el primer día, la
// ceremonia del té con QR el segundo) y una privada. Sin ficheros: la maqueta no sirve imágenes.
// No valida cuerpos ni mira roles.

// Forma de `Booking` del contrato (aún no está en el cliente generado: ver `features/cartera/api`).
type Booking = {
  id: string;
  tripId: string;
  kind: "flight" | "lodging" | "transport" | "activity" | "other";
  title: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  locator: string | null;
  notes: string | null;
  price: { amountMinor: number; currency: "EUR" } | null;
  code: { text: string; format: "qr" | "aztec" | "pdf417" | "other" } | null;
  visibility: "group" | "private";
  files: { id: string; contentType: string; size: number; position: number }[];
  createdBy: { name: string } | null;
  mine: boolean;
  updatedAt: string;
};

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type CarteraDeps = {
  route: (key: string, handler: Handler) => void;
  tripOr404: (id: string | undefined, then: (trip: Trip) => Response) => Response;
  trips: () => Trip[];
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  newId: () => string;
  now: Date;
};

export const BOOKING_IDS = {
  vuelo: "e2000000-0000-4000-8000-000000000001",
  hotel: "e2000000-0000-4000-8000-000000000002",
  te: "e2000000-0000-4000-8000-000000000003",
  seguro: "e2000000-0000-4000-8000-000000000004",
} as const;

const baseOf = (trip: Trip, now: Date) => ({
  tripId: trip.id,
  startTime: null as string | null,
  endDate: null as string | null,
  endTime: null as string | null,
  locator: null as string | null,
  notes: null as string | null,
  price: null as Booking["price"],
  code: null as Booking["code"],
  visibility: "group" as const,
  files: [] as Booking["files"],
  createdBy: { name: "Juanma" } as Booking["createdBy"],
  mine: true,
  updatedAt: now.toISOString(),
});

function fixtureBookings(trip: Trip, now: Date): Booking[] {
  const base = baseOf(trip, now);
  return [
    {
      ...base,
      id: BOOKING_IDS.vuelo,
      kind: "flight",
      title: "Vuelo Madrid → Osaka",
      startDate: trip.startDate,
      startTime: "07:40",
      locator: "X9K2LM",
      notes: "Terminal 4 · Asiento 14A",
      price: { amountMinor: 61200, currency: "EUR" },
    },
    {
      ...base,
      id: BOOKING_IDS.hotel,
      kind: "lodging",
      title: "Hotel en Gion · 3 noches",
      startDate: trip.startDate,
      startTime: "13:30",
      endDate: trip.endDate,
      endTime: "11:00",
      locator: "HK4F2Q",
    },
    {
      ...base,
      id: BOOKING_IDS.te,
      kind: "activity",
      title: "Ceremonia del té",
      startDate: addDays(trip.startDate, 1),
      startTime: "15:30",
      notes: "2 plazas",
      code: { text: "TT-TE-2-PLAZAS-1530", format: "qr" },
      createdBy: { name: "Ana" },
      mine: false,
    },
    {
      ...base,
      id: BOOKING_IDS.seguro,
      kind: "other",
      title: "Seguro de viaje",
      startDate: trip.startDate,
      locator: "SV-88213",
      visibility: "private",
    },
  ];
}

export function registerCartera({
  route,
  tripOr404,
  trips,
  reply,
  fail,
  newId,
  now,
}: CarteraDeps): void {
  const bookings = new Map<string, Booking[]>();
  const kioto = trips().find((trip) => trip.id === TRIP_IDS.kioto);
  if (kioto !== undefined) bookings.set(kioto.id, fixtureBookings(kioto, now));
  const of = (tripId: string) => bookings.get(tripId) ?? [];
  const find = (tripId: string, bookingId: string | undefined) =>
    of(tripId).find((booking) => booking.id === bookingId);

  const fromBody = (body: Record<string, unknown>, previous: Booking): Booking => ({
    ...previous,
    ...(body as Partial<Booking>),
    id: previous.id,
    tripId: previous.tripId,
    files: previous.files,
    updatedAt: now.toISOString(),
  });

  route("GET /v1/viajes/:tripId/reservas", ({ params }) =>
    tripOr404(params["tripId"], (trip) => reply(200, { bookings: of(trip.id) })),
  );
  route("POST /v1/viajes/:tripId/reservas", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const id = typeof body["id"] === "string" ? body["id"] : newId();
      const existing = find(trip.id, id);
      if (existing !== undefined) return reply(201, existing);
      const created = fromBody(body, {
        ...baseOf(trip, now),
        id,
        kind: "other",
        title: "",
        startDate: trip.startDate,
      });
      bookings.set(trip.id, [...of(trip.id), created]);
      return reply(201, created);
    }),
  );
  route("GET /v1/viajes/:tripId/reservas/:bookingId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const booking = find(trip.id, params["bookingId"]);
      return booking === undefined ? fail(404, "NOT_FOUND") : reply(200, booking);
    }),
  );
  route("PUT /v1/viajes/:tripId/reservas/:bookingId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const booking = find(trip.id, params["bookingId"]);
      if (booking === undefined) return fail(404, "NOT_FOUND");
      const updated = fromBody(body, booking);
      bookings.set(
        trip.id,
        of(trip.id).map((other) => (other.id === booking.id ? updated : other)),
      );
      return reply(200, updated);
    }),
  );
  route("DELETE /v1/viajes/:tripId/reservas/:bookingId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      if (find(trip.id, params["bookingId"]) === undefined) return fail(404, "NOT_FOUND");
      bookings.set(
        trip.id,
        of(trip.id).filter((other) => other.id !== params["bookingId"]),
      );
      return reply(204);
    }),
  );
  // La maqueta acepta la subida pero no guarda el fichero (no podría servirlo a una <Image>).
  route("POST /v1/viajes/:tripId/reservas/:bookingId/ficheros", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const booking = find(trip.id, params["bookingId"]);
      return booking === undefined ? fail(404, "NOT_FOUND") : reply(201, booking);
    }),
  );
}
