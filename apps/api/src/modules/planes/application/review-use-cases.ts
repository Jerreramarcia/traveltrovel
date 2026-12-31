import type {
  ApprovePlanInput,
  BadgeEvidence,
  MyPlan,
  RejectInput,
  ReviewPlan,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import { selectedMedia, stopsOf } from "../domain/draft.js";
import type { Plan, PlanVersion } from "../domain/plan.js";
import type {
  BadgeDenied,
  BadgeGranted,
  PlanApproved,
  PlanRejected,
  PlanReview,
} from "../domain/review.js";
import { badgeEvidence, type EvidencePhoto } from "./badge-evidence.js";
import { myPlanOf, type DraftDeps } from "./draft-use-cases.js";
import { planViewOf } from "./public-use-cases.js";
import { reindexPlan } from "./reindex.js";

export type ReviewDeps = DraftDeps & {
  events: EventBus;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const conflict = (message: string) => new DomainError("ID_CONFLICT", message, 409);
const invalid = (message: string) => new DomainError("INVALID_REQUEST", message, 400);

/** Solo las cuentas revisoras; al resto, un 404 (no se revela que la revisión existe). */
async function requireReviewer(deps: ReviewDeps, profileId: string): Promise<void> {
  if (!(await deps.plans.isReviewer(profileId))) throw notFound();
}

/** La versión que espera revisión de un plan: la en curso, si está `in_review`. */
async function versionInReview(repo: DraftDeps["plans"], plan: Plan): Promise<PlanVersion> {
  const version = await repo.getVersion(plan.id, plan.currentVersion);
  if (version?.state !== "in_review") throw conflict("El plan no está en revisión");
  return version;
}

/** La cola de planes enviados, el más antiguo primero. Filtra por el estado de la VERSIÓN. */
export async function listReviewQueue(deps: ReviewDeps, profileId: string): Promise<MyPlan[]> {
  await requireReviewer(deps, profileId);
  const queue: MyPlan[] = [];
  for (const { planId, version } of await deps.plans.listInReview()) {
    const plan = await deps.plans.findById(planId);
    if (plan) queue.push(await myPlanOf(deps, plan, version));
  }
  return queue;
}

/** El plan enviado como lo verá el viajero, con la selección de fotos y vídeos del autor. */
export async function getForReview(
  deps: ReviewDeps,
  profileId: string,
  planId: string,
): Promise<ReviewPlan> {
  await requireReviewer(deps, profileId);
  const plan = await deps.plans.findById(planId);
  if (!plan) throw notFound();
  const version = await deps.plans.getVersion(plan.id, plan.currentVersion);
  if (version?.state !== "in_review") throw notFound();
  const media = await deps.media.listForPlan(plan.id, version.version);
  const draft = await deps.plans.getDraft(plan.id, version.version);
  const view = await planViewOf(deps, plan, version, media, {
    hiddenByAuthor: false,
    saved: false,
  });
  const people = new Map(media.map((m) => [m.id, m.people]));
  const requested = version.badgeRequested === true;
  const current = plan.verified === true;
  return {
    ...view,
    media: view.media.map((m) => ({ ...m, people: people.get(m.id) ?? "none" })),
    selection: draft?.selection ?? [],
    badge: {
      requested,
      current,
      evidence:
        requested || current
          ? await evidenceFor(
              deps,
              plan,
              version,
              selectedMedia(draft?.selection ?? [], media),
              draft,
            )
          : null,
    },
  };
}

/**
 * Las pruebas de «Plan probado» de la versión en revisión, con las fotos que salen en ella: las
 * copias de fotos del viaje de origen (también las difuminadas) y lo que `medios` sabe de cada una.
 * `null` si el plan no sale de un viaje o el viaje ya no existe.
 */
async function evidenceFor(
  deps: ReviewDeps,
  plan: Plan,
  version: PlanVersion,
  media: Awaited<ReturnType<ReviewDeps["media"]["listForPlan"]>>,
  draft: Awaited<ReturnType<ReviewDeps["plans"]["getDraft"]>>,
): Promise<BadgeEvidence | null> {
  if (plan.sourceTripId === null) return null;
  const trip = await deps.trips.readForEvidence(plan.sourceTripId);
  if (!trip) return null;
  const origins = media.flatMap((m) => {
    const origin = m.sourceMediaId ?? m.blurredFrom;
    return m.kind === "photo" && m.stopId !== null && origin !== null
      ? [{ stopId: m.stopId, origin }]
      : [];
  });
  const facts = new Map(
    (
      await deps.tripMedia.photoEvidence(plan.sourceTripId, [
        ...new Set(origins.map((o) => o.origin)),
      ])
    ).map((f) => [f.id, f]),
  );
  const photos: EvidencePhoto[] = origins.flatMap(({ stopId, origin }) => {
    const found = facts.get(origin);
    return found
      ? [{ stopId, takenAt: found.takenAt, dayNumber: found.dayNumber, placedBy: found.placedBy }]
      : [];
  });
  // El día del viaje de cada parada del plan, por la parada del viaje de la que sale.
  const tripDay = new Map(trip.stops.map((s) => [s.id, s.dayNumber]));
  const stopDays = new Map(
    stopsOf(draft?.itinerary ?? []).flatMap((s) => {
      const day = s.sourceStopId === null ? undefined : tripDay.get(s.sourceStopId);
      return day === undefined ? [] : [[s.id, day] as const];
    }),
  );
  return badgeEvidence(version, photos, {
    startDate: trip.startDate,
    endDate: trip.endDate,
    stopDays,
  });
}

const reviewOf = (
  deps: ReviewDeps,
  plan: Plan,
  version: number,
  reviewerProfileId: string,
  decision: PlanReview["decision"],
  reasons: PlanReview["reasons"],
  note: string | null,
  badge: { decision: "granted" | "denied"; reason: string | null } | null = null,
): PlanReview => ({
  id: deps.newId(),
  planId: plan.id,
  version,
  decision,
  reasons,
  note,
  reviewerProfileId,
  createdAt: deps.now(),
  ...(badge ? { badgeDecision: badge.decision } : {}),
  ...(badge?.reason ? { badgeReason: badge.reason } : {}),
});

/**
 * La decisión de la insignia al aprobar: obligatoria si la versión la pidió; negarla una pedida
 * pide un motivo; concederla, que se haya pedido o que el plan ya la tenga (se conserva). Sin
 * decisión y sin pedirla, el plan se queda como está (una versión nueva la conserva).
 */
function badgeDecisionOf(
  version: PlanVersion,
  plan: Plan,
  input: ApprovePlanInput,
): { decision: "granted" | "denied"; reason: string | null } | null {
  const requested = version.badgeRequested === true;
  const badge = input.badge;
  if (!badge) {
    if (requested) throw invalid("Hay que decidir la insignia que pidió el autor");
    return null;
  }
  const reason = badge.reason?.trim() || null;
  if (badge.grant) {
    if (!requested && plan.verified !== true) throw invalid("El autor no ha pedido la insignia");
    return { decision: "granted", reason: null };
  }
  if (requested && reason === null) throw invalid("Negar la insignia pide un motivo");
  // Ni pedida ni concedida: no hay nada que negar ni quitar.
  if (!requested && plan.verified !== true) return null;
  return { decision: "denied", reason };
}

/**
 * Los medios que sobran de una versión aprobada: lo que no está en la selección del autor. Se hace
 * también aquí (además de al enviar) por si el `arrange` del envío falló tras confirmarse.
 */
async function tidyMedia(deps: ReviewDeps, planId: string, version: number): Promise<void> {
  const draft = await deps.plans.getDraft(planId, version);
  if (!draft) return;
  const rows = await deps.media.listForPlan(planId, version);
  await deps.media.arrange(
    planId,
    version,
    selectedMedia(draft.selection, rows).map((m) => ({
      mediaId: m.id,
      stopId: m.stopId,
      position: m.position,
      people: m.people,
    })),
  );
}

/**
 * Publica la versión en revisión y sustituye a la publicada, si la había. Un plan que el autor ha
 * ocultado sigue oculto; uno retirado por moderación vuelve a publicado. La insignia se decide
 * aparte (`badgeDecisionOf`). Lo que falla después de confirmar (índice, ficheros) se avisa, no
 * rompe.
 */
export async function approve(
  deps: ReviewDeps,
  profileId: string,
  planId: string,
  input: ApprovePlanInput = {},
): Promise<MyPlan> {
  await requireReviewer(deps, profileId);
  const now = deps.now();
  const done = await deps.plans.withTransaction(async (tx) => {
    // Dos decisiones a la vez: la segunda espera aquí y ve la versión ya decidida.
    const locked = await tx.findByIdForUpdate(planId);
    if (!locked) throw notFound();
    const version = await versionInReview(tx, locked);
    const badge = badgeDecisionOf(version, locked, input);
    await tx.putVersion({ ...version, state: "published", publishedAt: now });
    const next: Plan = {
      ...locked,
      status: locked.status === "hidden" ? "hidden" : "published",
      publishedVersion: version.version,
      updatedAt: now,
      removedAt: null,
      removedReason: null,
      ...(badge?.decision === "granted" && locked.verified !== true
        ? { verified: true, verifiedBy: profileId, verifiedAt: now }
        : {}),
      ...(badge?.decision === "denied"
        ? { verified: false, verifiedBy: null, verifiedAt: null }
        : {}),
    };
    await tx.update(next);
    await tx.addReview(
      reviewOf(deps, locked, version.version, profileId, "approved", [], null, badge),
    );
    return {
      next,
      version,
      previous: locked.publishedVersion,
      badge,
      had: locked.verified === true,
    };
  });
  const { next, version, previous, badge, had } = done;
  const after = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      deps.errorReporter.capture(error);
    }
  };
  await after(() => reindexPlan(deps, planId));
  await after(() => tidyMedia(deps, planId, version.version));
  if (previous !== null && previous !== version.version) {
    await after(() => deps.media.deleteVersion(planId, previous));
  }
  if (next.authorProfileId !== null) {
    const event: PlanApproved = {
      type: "planes.PlanApproved",
      occurredAt: now,
      planId,
      planTitle: version.title,
      authorProfileId: next.authorProfileId,
    };
    await deps.events.publish(event);
    // Conservarla (ya la tenía) no avisa otra vez.
    if (badge?.decision === "granted" && !had) {
      const granted: BadgeGranted = {
        type: "planes.BadgeGranted",
        occurredAt: now,
        planId,
        planTitle: version.title,
        authorProfileId: next.authorProfileId,
      };
      await deps.events.publish(granted);
    } else if (badge?.decision === "denied") {
      const denied: BadgeDenied = {
        type: "planes.BadgeDenied",
        occurredAt: now,
        planId,
        planTitle: version.title,
        authorProfileId: next.authorProfileId,
        reason: badge.reason,
      };
      await deps.events.publish(denied);
    }
  }
  return myPlanOf(deps, next);
}

/** Rechaza la versión en revisión con motivos (al menos uno) y una nota; el autor la corrige y reenvía. */
export async function reject(
  deps: ReviewDeps,
  profileId: string,
  planId: string,
  input: RejectInput,
): Promise<MyPlan> {
  await requireReviewer(deps, profileId);
  if (input.reasons.length === 0) throw invalid("Hay que marcar al menos un motivo");
  const now = deps.now();
  // Las paradas y medios marcados se comprueban antes de abrir la transacción: `medios` usa la
  // conexión de fuera. Dentro se vuelve a mirar que la versión siga en revisión.
  const current = await deps.plans.findById(planId);
  if (!current) throw notFound();
  const seen = await versionInReview(deps.plans, current);
  const stopIds = new Set(seen.itinerary.flatMap((d) => d.stops.map((s) => s.id)));
  const mediaIds = new Set((await deps.media.listForPlan(planId, seen.version)).map((m) => m.id));
  for (const r of input.reasons) {
    if ((r.stopIds ?? []).some((id) => !stopIds.has(id))) throw invalid("Parada desconocida");
    if ((r.mediaIds ?? []).some((id) => !mediaIds.has(id))) throw invalid("Medio desconocido");
  }
  const { next, version } = await deps.plans.withTransaction(async (tx) => {
    const locked = await tx.findByIdForUpdate(planId);
    if (!locked) throw notFound();
    const version = await versionInReview(tx, locked);
    await tx.putVersion({ ...version, state: "rejected" });
    // Un plan ya publicado sigue publicado: lo rechazado es su versión siguiente.
    const next: Plan = {
      ...locked,
      status: locked.publishedVersion === null ? "rejected" : locked.status,
      updatedAt: now,
    };
    await tx.update(next);
    await tx.addReview(
      reviewOf(deps, locked, version.version, profileId, "rejected", input.reasons, input.note),
    );
    return { next, version };
  });
  if (next.authorProfileId !== null) {
    const event: PlanRejected = {
      type: "planes.PlanRejected",
      occurredAt: now,
      planId,
      planTitle: version.title,
      authorProfileId: next.authorProfileId,
    };
    await deps.events.publish(event);
  }
  return myPlanOf(deps, next);
}

/** Destaca o quita de destacados un plan publicado (y a la vista). */
export async function setFeatured(
  deps: ReviewDeps,
  profileId: string,
  planId: string,
  featured: boolean,
): Promise<MyPlan> {
  await requireReviewer(deps, profileId);
  const plan = await deps.plans.findById(planId);
  if (!plan) throw notFound();
  if (plan.status !== "published") throw conflict("El plan no está publicado");
  const next: Plan = { ...plan, featured, updatedAt: deps.now() };
  await deps.plans.update(next);
  await reindexPlan(deps, planId);
  return myPlanOf(deps, next);
}
