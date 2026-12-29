import type { QueryClient } from "@tanstack/react-query";
import { downloadWithSession, fileCache } from "../sinconexion";
import { useOptionalSession } from "../identidad";
import { getPlan, planMediaUri, type PlanDetail, type PlanMedia } from "./api";
import { planKey, unwrapPlan } from "./hooks";

// Un plan guardado se abre sin red: su ficha va en la caché guardada del móvil y sus miniaturas (con
// wifi) en los ficheros de la cuenta, `plans/<planId>/<mediaId>-thumb.jpg`. Las fotos grandes y los
// vídeos no se guardan, como las fotos de un viaje.

/** Clave de la miniatura (o portada de un vídeo) de un medio en los ficheros de la cuenta. */
export const planThumbKey = (planId: string, mediaId: string) =>
  `plans/${planId}/${mediaId}-thumb.jpg`;

const thumbUrl = (planId: string, media: Pick<PlanMedia, "id" | "kind">, profileId: string) =>
  downloadWithSession(
    profileId,
    planMediaUri(planId, media.id, media.kind === "video" ? "portada" : "miniatura"),
  );

/** Miniaturas que se guardan de un plan como mucho: las primeras del orden del plan. */
export const MAX_SAVED_THUMBS = 60;

/** Planes guardados que se bajan en cada descarga como mucho: los guardados más recientemente. */
export const MAX_SAVED_PLANS_PREFETCH = 20;

/**
 * Dirección en el móvil de la miniatura de un medio (si ya está guardada) para pintarla sin red.
 * Sin sesión, siempre `null`.
 */
export function useSavedThumb(): (planId: string, mediaId: string) => string | null {
  const session = useOptionalSession()?.session ?? null;
  const profileId = session?.user.id ?? null;
  return (planId, mediaId) =>
    profileId === null ? null : fileCache.peek(profileId, planThumbKey(planId, mediaId));
}

/**
 * Baja a la caché la ficha del plan y, con `wifi`, sus miniaturas a los ficheros de la cuenta.
 * Devuelve la ficha o `null` si no se pudo (p. ej. el plan ya no se ve) o si `isActive` dejó de ser
 * cierto (se cambió de cuenta o se cortó la red: no se escribe nada más). Nunca lanza.
 */
export async function prefetchPlanForOffline(
  queryClient: QueryClient,
  planId: string,
  {
    profileId,
    wifi,
    isActive = () => true,
  }: { profileId: string; wifi: boolean; isActive?: () => boolean },
): Promise<PlanDetail | null> {
  let plan: PlanDetail;
  try {
    plan = unwrapPlan(await getPlan(planId));
  } catch {
    return null;
  }
  if (!isActive()) return null;
  queryClient.setQueryData(planKey(profileId, planId), plan);
  if (!wifi) return plan;
  for (const media of plan.media.slice(0, MAX_SAVED_THUMBS)) {
    if (!isActive()) return plan;
    await fileCache.get(
      profileId,
      planThumbKey(planId, media.id),
      thumbUrl(planId, media, profileId),
    );
  }
  return plan;
}

/** Olvida las miniaturas guardadas de un plan (ya no está guardado). */
export function forgetPlanFiles(profileId: string, planId: string): void {
  fileCache.clearPlan(profileId, planId);
}
