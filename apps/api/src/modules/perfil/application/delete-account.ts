import { err, ok, type Result } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { AccountDeleted, AuthError } from "../../identidad/index.js";
import type { ProfileRepository } from "./profile-repository.js";

export type DeleteAccountDeps = {
  repo: ProfileRepository;
  events: EventBus;
  /** Borra la identidad en el proveedor de auth; lo cablea `http/` con `AuthProvider`. */
  deleteIdentity(authId: string): Promise<Result<void, AuthError>>;
  logger?: Pick<Logger, "error">;
  now?: () => Date;
};

export type DeleteAccountFailure =
  | { kind: "invalid_confirmation" }
  | { kind: "identity"; error: AuthError }
  /** El perfil ya no estaba (borrado en paralelo). */
  | { kind: "not_found" };

export const DELETE_CONFIRMATION = "ELIMINAR";

/**
 * Orden del spec §7.7: primero la identidad (si falla, no se toca nada), luego se anonimiza el
 * perfil de una vez y por último se avisa con `AccountDeleted`. Las aceptaciones legales no se
 * borran: quedan como prueba, ligadas al id del perfil anonimizado.
 */
export async function deleteAccount(
  deps: DeleteAccountDeps,
  input: { profileId: string; authId: string; confirmation: string },
): Promise<Result<void, DeleteAccountFailure>> {
  if (input.confirmation !== DELETE_CONFIRMATION) return err({ kind: "invalid_confirmation" });
  const now = deps.now ?? (() => new Date());

  const identity = await deps.deleteIdentity(input.authId);
  if (!identity.ok) return err({ kind: "identity", error: identity.error });

  const anonymized = await deps.repo.anonymize(input.profileId, now());
  if (!anonymized.ok) return err({ kind: "not_found" });

  const event: AccountDeleted = {
    type: "identidad.AccountDeleted",
    occurredAt: now(),
    authId: input.authId,
    profileId: input.profileId,
  };
  try {
    await deps.events.publish(event);
  } catch (error) {
    // La cuenta ya está borrada: un suscriptor roto no debe hacer creer a la persona que falló.
    deps.logger?.error("AccountDeleted subscriber failed", {
      name: error instanceof Error ? error.name : typeof error,
    });
  }
  return ok(undefined);
}
