import { getNetwork } from "../sinconexion";

/**
 * El texto de una foto de la reseña que no se ha podido subir. El 429 es el mismo tope que el de
 * publicar (por minuto o por día): se dice igual, sin prometer cuándo se podrá.
 */
export function uploadFailureKey(failure: { status: number; code?: string | undefined }) {
  if (failure.status === 429 || failure.code === "RATE_LIMITED") {
    return "comunidad.rate.errors.rateLimited" as const;
  }
  return getNetwork().online
    ? ("comunidad.rate.errors.photo" as const)
    : ("sinconexion.needsNetwork" as const);
}
