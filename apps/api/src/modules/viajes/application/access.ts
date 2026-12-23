import { DomainError } from "@app/shared";
import type { Trip } from "../domain/trip.js";
import type { TripMembership, TripRole } from "./trip-membership.js";
import type { TripRepository } from "./trip-repository.js";

/** Lo que se quiere hacer con un viaje: leerlo, editar el plan (viaje y paradas) o gestionarlo. */
export type TripAction = "read" | "editPlan" | "manage";

const ALLOWED: Record<TripRole, readonly TripAction[]> = {
  organizer: ["read", "editPlan", "manage"],
  traveler: ["read", "editPlan"],
  spender: ["read"],
  viewer: ["read"],
};

/** Toda decisión de acceso a un viaje pasa por aquí. */
export function can(role: TripRole, action: TripAction): boolean {
  return ALLOWED[role].includes(action);
}

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);

async function authorize(
  trip: Trip | null,
  membership: TripMembership,
  profileId: string,
  action: TripAction,
): Promise<{ trip: Trip; role: TripRole }> {
  // Quien no es miembro activo recibe el mismo 404 que si el viaje no existiera.
  if (!trip) throw notFound();
  const role = await membership.roleOf(trip.id, profileId);
  if (!role) throw notFound();
  if (!can(role, action)) throw forbidden();
  return { trip, role };
}

/** Carga el viaje con el rol de la persona: sin rol, 404; con un rol que no basta, 403. */
export async function loadTrip(
  deps: { repo: TripRepository; membership: TripMembership },
  profileId: string,
  tripId: string,
  action: TripAction,
): Promise<{ trip: Trip; role: TripRole }> {
  return await authorize(await deps.repo.findById(tripId), deps.membership, profileId, action);
}

/**
 * Dentro de una transacción que escribe: bloquea la fila del viaje con el repositorio de la
 * transacción y la devuelve; si ya no existe, 404. El acceso se decide antes con `loadTrip`, fuera
 * de la transacción: en Workers cada petición tiene una sola conexión, y la transacción la ocupa
 * entera, así que dentro no se puede preguntar a nada que use la conexión de fuera (como
 * `TripMembership`) sin quedarse esperando para siempre. Si el rol cambia entre las dos cosas, la
 * escritura se hace con el permiso que tenía al empezar (la misma carrera que ya aceptan archivar,
 * reabrir y borrar).
 */
export async function lockTrip(repo: TripRepository, tripId: string): Promise<Trip> {
  const trip = await repo.findByIdForUpdate(tripId);
  if (!trip) throw notFound();
  return trip;
}
