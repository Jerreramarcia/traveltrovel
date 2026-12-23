import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { GroupRepository } from "./group-repository.js";

/**
 * Registra la sección `grupo` de la descarga de datos: las participaciones de la persona (también
 * las de los viajes de los que salió) y las invitaciones que creó. Nunca el token: es una
 * credencial para entrar en el viaje, no un dato de la persona.
 */
export function registerGroupExport(
  registry: DataExportRegistry,
  deps: { repo: GroupRepository },
): void {
  registry.register("grupo", async ({ profileId }) => {
    const participations = await deps.repo.listParticipationsOf(profileId);
    const invitations = await deps.repo.listInvitationsCreatedBy(profileId);
    return {
      participations: participations.map((p) => ({
        tripId: p.tripId,
        role: p.role,
        displayName: p.displayName,
        joinedAt: p.joinedAt,
        leftAt: p.leftAt,
      })),
      invitations: invitations.map((i) => ({
        tripId: i.tripId,
        kind: i.kind,
        role: i.role,
        inviteeName: i.inviteeName,
        createdAt: i.createdAt,
        expiresAt: i.expiresAt,
      })),
    };
  });
}
