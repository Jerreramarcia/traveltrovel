import type { MyPlan, RejectInput, ReviewPlan } from "@app/contracts";
import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { Plan, PlanVersion } from "../domain/plan.js";
import type { PlanApproved, PlanRejected, PlanReview } from "../domain/review.js";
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
  return {
    ...view,
    media: view.media.map((m) => ({ ...m, people: people.get(m.id) ?? "none" })),
    selection: draft?.selection ?? [],
  };
}

const reviewOf = (
  deps: ReviewDeps,
  plan: Plan,
  version: number,
  reviewerProfileId: string,
  decision: PlanReview["decision"],
  reasons: PlanReview["reasons"],
  note: string | null,
): PlanReview => ({
  id: deps.newId(),
  planId: plan.id,
  version,
  decision,
  reasons,
  note,
  reviewerProfileId,
  createdAt: deps.now(),
});

/**
 * Los medios que sobran de una versión aprobada: lo que no está en la selección del autor. Se hace
 * también aquí (además de al enviar) por si el `arrange` del envío falló tras confirmarse.
 */
async function tidyMedia(deps: ReviewDeps, planId: string, version: number): Promise<void> {
  const draft = await deps.plans.getDraft(planId, version);
  if (!draft) return;
  const rows = await deps.media.listForPlan(planId, version);
  const wanted = (m: (typeof rows)[number]) =>
    draft.selection.some((s) =>
      m.sourceMediaId === null
        ? s.source.kind === "plan" && s.source.mediaId === m.id
        : s.source.kind === "trip" && s.source.mediaId === m.sourceMediaId && s.stopId === m.stopId,
    );
  await deps.media.arrange(
    planId,
    version,
    rows.filter(wanted).map((m) => ({
      mediaId: m.id,
      stopId: m.stopId,
      position: m.position,
      people: m.people,
    })),
  );
}

/**
 * Publica la versión en revisión y sustituye a la publicada, si la había. Un plan que el autor ha
 * ocultado sigue oculto. Lo que falla después de confirmar (índice, ficheros) se avisa, no rompe.
 */
export async function approve(
  deps: ReviewDeps,
  profileId: string,
  planId: string,
): Promise<MyPlan> {
  await requireReviewer(deps, profileId);
  const now = deps.now();
  const done = await deps.plans.withTransaction(async (tx) => {
    // Dos decisiones a la vez: la segunda espera aquí y ve la versión ya decidida.
    const locked = await tx.findByIdForUpdate(planId);
    if (!locked) throw notFound();
    const version = await versionInReview(tx, locked);
    await tx.putVersion({ ...version, state: "published", publishedAt: now });
    const next: Plan = {
      ...locked,
      status: locked.status === "hidden" ? "hidden" : "published",
      publishedVersion: version.version,
      updatedAt: now,
    };
    await tx.update(next);
    await tx.addReview(reviewOf(deps, locked, version.version, profileId, "approved", [], null));
    return { next, version, previous: locked.publishedVersion };
  });
  const { next, version, previous } = done;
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
