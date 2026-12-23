import { DomainError, type Currency } from "@app/shared";

/** Rol en el viaje de quien tiene cuenta y está activo. */
export type TripRole = "organizer" | "traveler" | "spender" | "viewer";

/** Una persona del viaje (con o sin cuenta, activa o no), tal como la ve `gastos`. */
export type ParticipantInfo = {
  id: string;
  profileId: string | null;
  /** «Antiguo miembro» si borró su cuenta: lo deja así `grupo`. */
  name: string;
  /** `guest` es una persona sin cuenta. */
  role: TripRole | "guest";
  joinedAt: Date;
  /** `null` mientras sigue en el viaje. */
  leftAt: Date | null;
};

/**
 * Puerto por el que `gastos` pregunta por las personas y el viaje. Se conecta en `app.ts` sobre
 * `grupo` y `viajes`; `gastos` no importa ninguno de los dos.
 */
export interface TripParticipants {
  /** Rol de una persona con cuenta si es miembro activo; `null` si no. */
  roleOf(tripId: string, profileId: string): Promise<TripRole | null>;
  /** Todas las personas del viaje, también las que salieron, por `joinedAt` ascendente. */
  list(tripId: string): Promise<ParticipantInfo[]>;
  /** `timeZone`: zona IANA del destino; con ella se mira el día de un gasto repetido. */
  tripInfo(tripId: string): Promise<{ name: string; currency: Currency; timeZone: string } | null>;
  /** Ids de participante de una cuenta en todos sus viajes, también de los que salió (exportación). */
  participantIdsOf(profileId: string): Promise<string[]>;
}

/** El nombre de quien ya no está o no se encuentra: nunca se enseña un id. */
export const FORMER_MEMBER = "Antiguo miembro";

/** Nombre y estado de cada persona, para pintar un gasto o un pago. */
export class PeopleIndex {
  private readonly byId: Map<string, ParticipantInfo>;

  constructor(readonly people: ParticipantInfo[]) {
    this.byId = new Map(people.map((p) => [p.id, p]));
  }

  get(id: string): ParticipantInfo | undefined {
    return this.byId.get(id);
  }

  /** Quien ya no está en el viaje cuenta como inactivo. */
  isActive(id: string): boolean {
    const p = this.byId.get(id);
    return p !== undefined && p.leftAt === null;
  }

  name(id: string): string {
    return this.byId.get(id)?.name ?? FORMER_MEMBER;
  }

  /** El nombre de la persona del viaje con esa cuenta, o «Antiguo miembro». */
  nameOfProfile(profileId: string | null): string {
    const found =
      profileId === null ? undefined : this.people.find((p) => p.profileId === profileId);
    return found?.name ?? FORMER_MEMBER;
  }
}

export type TripAccess = {
  role: TripRole;
  tripName: string;
  currency: Currency;
  timeZone: string;
  people: PeopleIndex;
  /** La persona que pregunta, como participante. */
  me: ParticipantInfo;
};

/** Leer: cualquier miembro. Escribir (gastos, pagos, recordar, exportar): todos menos `viewer`. */
export type GastosAction = "read" | "write";

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/**
 * Toda decisión de acceso a los gastos de un viaje pasa por aquí: sin rol, 404 (como si no
 * existiera); con un rol que no basta, 403. Se llama antes de abrir una transacción.
 */
export async function loadAccess(
  participants: TripParticipants,
  profileId: string,
  tripId: string,
  action: GastosAction,
): Promise<TripAccess> {
  const role = await participants.roleOf(tripId, profileId);
  if (!role) throw notFound();
  if (action === "write" && role === "viewer") {
    throw new DomainError("FORBIDDEN", "Sin permiso", 403);
  }
  const info = await participants.tripInfo(tripId);
  if (!info) throw notFound();
  const people = new PeopleIndex(await participants.list(tripId));
  const me = people.people.find((p) => p.profileId === profileId && p.leftAt === null);
  if (!me) throw notFound();
  return {
    role,
    tripName: info.name,
    currency: info.currency,
    timeZone: info.timeZone,
    people,
    me,
  };
}
