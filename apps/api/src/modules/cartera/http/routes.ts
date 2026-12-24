import {
  BOOKING_FILE_MAX_BYTES,
  BOOKING_FILE_TYPES,
  createBookingRoute,
  deleteBookingFileRoute,
  deleteBookingRoute,
  getBookingFileRoute,
  getBookingRoute,
  listBookingsRoute,
  updateBookingRoute,
  uploadBookingFileRoute,
  type Booking as BookingResponse,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { FileStorage } from "../../../platform/file-storage.js";
import type { Logger } from "../../../platform/observability.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import { readUpload, uploadBodyLimit } from "../../../platform/upload.js";
import { currentProfile } from "../../perfil/index.js";
import {
  deleteBookingFile,
  getBookingFile,
  uploadBookingFile,
} from "../application/booking-files.js";
import type { BookingRepository } from "../application/booking-repository.js";
import {
  createBooking,
  deleteBooking,
  getBooking,
  listBookings,
  updateBooking,
  type BookingView,
  type CarteraDeps,
} from "../application/booking-use-cases.js";
import {
  handleAccountDeleted,
  handleGuestClaimUndone,
  handleMemberLeft,
  type AccountDeletedEvent,
  type CarteraCleanup,
  type GuestClaimUndoneEvent,
  type MemberLeftEvent,
  type TripDeletedEvent,
} from "../application/cleanup.js";
import { registerBookingExport } from "../application/export.js";
import type { TripMembers } from "../application/trip-members.js";

/**
 * Límites de `cartera`, por perfil. Deben escalar (`scaledLimit`) a un binding de
 * `RATE_LIMIT_BINDINGS`: 30 por 60 s ya existe.
 * - `bookingWritePerProfile`: crear, editar y borrar reservas, y subir y borrar ficheros
 *   (comparten el cupo).
 */
export const CARTERA_RATE_POLICIES = {
  bookingWritePerProfile: { limit: 30, windowSeconds: 60 },
} as const;

export type CarteraRoutesDeps = {
  repo: BookingRepository;
  /** Personas del viaje (lo implementa `app.ts` sobre `grupo`). */
  members: TripMembers;
  storage: FileStorage;
  /** Borrado de los datos de un viaje (filas y prefijo de ficheros). */
  cleanup: CarteraCleanup;
  events: EventBus;
  /** Aquí registra `cartera` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Para los fallos de los suscriptores, que nunca se propagan. */
  logger: Pick<Logger, "error">;
  rateLimiter: RateLimiter;
  newId(): string;
  now(): Date;
};

/** Los ficheros no cambian nunca (cada uno tiene su id): la app los guarda para siempre. */
const FILE_CACHE_CONTROL = "private, max-age=31536000, immutable";

const bookingOf = (b: BookingView): BookingResponse => ({
  ...b,
  updatedAt: b.updatedAt.toISOString(),
});

/**
 * Las rutas de `cartera`. Van detrás de `registerViajesRoutes`: su middleware de `/v1/viajes/*`
 * ya deja la sesión y el perfil.
 */
export function registerCarteraRoutes(app: OpenAPIHono, deps: CarteraRoutesDeps): void {
  const useCaseDeps: CarteraDeps = {
    repo: deps.repo,
    members: deps.members,
    storage: deps.storage,
    newId: () => deps.newId(),
    now: () => deps.now(),
  };
  const cleanupDeps = { repo: deps.repo, storage: deps.storage };

  registerBookingExport(deps.dataExport, { repo: deps.repo });

  // El bus es síncrono y un error convertiría en un 500 una escritura ya confirmada.
  const safely = <
    E extends TripDeletedEvent | AccountDeletedEvent | MemberLeftEvent | GuestClaimUndoneEvent,
  >(
    type: E["type"],
    handle: (e: E) => Promise<void>,
  ) => {
    deps.events.subscribe<E>(type, async (event) => {
      try {
        await handle(event);
      } catch (error) {
        deps.logger.error(`cartera: ${type} handler failed`, {
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    });
  };
  safely<TripDeletedEvent>("viajes.TripDeleted", (e) => deps.cleanup.deleteTripData(e.tripId));
  safely<AccountDeletedEvent>("identidad.AccountDeleted", (e) =>
    handleAccountDeleted(cleanupDeps, e),
  );
  safely<MemberLeftEvent>("grupo.MemberLeft", (e) => handleMemberLeft(cleanupDeps, e));
  safely<GuestClaimUndoneEvent>("grupo.GuestClaimUndone", (e) =>
    handleGuestClaimUndone(cleanupDeps, e),
  );

  const allowWrite = async (profileId: string) => {
    const policy = CARTERA_RATE_POLICIES.bookingWritePerProfile;
    const { allowed } = await deps.rateLimiter.hit(
      `cartera:escribir:${profileId}`,
      policy.limit,
      policy.windowSeconds,
    );
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  };

  app.openapi(listBookingsRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const list = await listBookings(useCaseDeps, currentProfile(c).id, tripId);
    return c.json({ bookings: list.map(bookingOf) }, 200);
  });

  app.openapi(createBookingRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    const body = c.req.valid("json");
    const created = await createBooking(useCaseDeps, profileId, tripId, {
      kind: body.kind,
      title: body.title,
      startDate: body.startDate,
      startTime: body.startTime,
      endDate: body.endDate,
      endTime: body.endTime,
      locator: body.locator,
      notes: body.notes,
      price: body.price,
      code: body.code,
      visibility: body.visibility,
      ...(body.id === undefined ? {} : { id: body.id }),
    });
    return c.json(bookingOf(created), 201);
  });

  app.openapi(getBookingRoute, async (c) => {
    const { tripId, bookingId } = c.req.valid("param");
    return c.json(
      bookingOf(await getBooking(useCaseDeps, currentProfile(c).id, tripId, bookingId)),
      200,
    );
  });

  app.openapi(updateBookingRoute, async (c) => {
    const { tripId, bookingId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    const updated = await updateBooking(
      useCaseDeps,
      profileId,
      tripId,
      bookingId,
      c.req.valid("json"),
    );
    return c.json(bookingOf(updated), 200);
  });

  app.openapi(deleteBookingRoute, async (c) => {
    const { tripId, bookingId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    await deleteBooking(useCaseDeps, profileId, tripId, bookingId);
    return c.body(null, 204);
  });

  // El tope del cuerpo va delante de todo: se corta antes de leerlo.
  app.openapi(
    { ...uploadBookingFileRoute, middleware: [uploadBodyLimit(BOOKING_FILE_MAX_BYTES)] },
    async (c) => {
      const { tripId, bookingId } = c.req.valid("param");
      const profileId = currentProfile(c).id;
      await allowWrite(profileId);
      const { id } = c.req.valid("form");
      const booking = await uploadBookingFile(
        useCaseDeps,
        profileId,
        tripId,
        bookingId,
        async () => ({
          ...(await readUpload(c, {
            field: "file",
            maxBytes: BOOKING_FILE_MAX_BYTES,
            types: BOOKING_FILE_TYPES,
          })),
          ...(id === undefined ? {} : { id }),
        }),
      );
      return c.json(bookingOf(booking), 201);
    },
  );

  app.openapi(getBookingFileRoute, async (c) => {
    const { tripId, bookingId, fileId } = c.req.valid("param");
    const file = await getBookingFile(useCaseDeps, currentProfile(c).id, tripId, bookingId, fileId);
    return c.body(file.body, 200, {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Cache-Control": FILE_CACHE_CONTROL,
      ETag: `"${file.id}"`,
      // El tipo es el detectado al subir: el cliente no debe adivinar otro. Se ve en la app.
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    });
  });

  app.openapi(deleteBookingFileRoute, async (c) => {
    const { tripId, bookingId, fileId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    await deleteBookingFile(useCaseDeps, profileId, tripId, bookingId, fileId);
    return c.body(null, 204);
  });
}
