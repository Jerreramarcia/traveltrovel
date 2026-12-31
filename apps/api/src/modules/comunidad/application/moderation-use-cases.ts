import type { ModerationItem, ModerationQueue } from "@app/contracts";
import { DomainError } from "@app/shared";
import {
  checkModeration,
  decodeGroupCursor,
  encodeGroupCursor,
  parseTargetKey,
  previewOf,
  targetKeyOf,
  type CommunityRule,
  type ContentModerated,
  type ModerationAction,
  type ReportResolved,
  type ReportTargetType,
} from "../domain/report.js";
import type { ModeratedTarget } from "./ports.js";
import type { OpenGroup, ReportTargetRef } from "./report-repository.js";
import { resolveTarget, type ModerationUseCaseDeps } from "./report-use-cases.js";
import { publishRating, ratingIn, type TimedRating } from "./review-use-cases.js";

export type { ModerationUseCaseDeps } from "./report-use-cases.js";

/** Cosas por página de la bandeja. */
export const MODERATION_PAGE_SIZE = 20;

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/** Solo las cuentas revisoras; al resto, un 404 (no se revela que la bandeja existe). */
async function requireReviewer(deps: Pick<ModerationUseCaseDeps, "reviewers">, profileId: string) {
  if (!(await deps.reviewers.isReviewer(profileId))) throw notFound();
}

const sameTarget = (a: ReportTargetRef, b: ReportTargetRef) =>
  a.targetType === b.targetType && a.targetId === b.targetId;

/**
 * La bandeja: lo denunciado y abierto, agrupado por cosa, de lo más denunciado a lo menos (y luego
 * de lo más antiguo). Cada cosa lleva cuántas denuncias, sus motivos y sus textos, y nunca quién
 * denunció.
 */
export async function moderationQueue(
  deps: ModerationUseCaseDeps,
  profileId: string,
  query: { cursor?: string },
): Promise<ModerationQueue> {
  await requireReviewer(deps, profileId);
  const after = query.cursor === undefined ? null : decodeGroupCursor(query.cursor);
  const groups = await deps.reports.listOpenGroups({ limit: MODERATION_PAGE_SIZE + 1, after });
  const page = groups.slice(0, MODERATION_PAGE_SIZE);
  const open = await deps.reports.listOpenFor(page);
  const items: ModerationItem[] = [];
  for (const group of page)
    items.push(
      await itemOf(
        deps,
        group,
        open.filter((r) => sameTarget(r, group)),
      ),
    );
  const last = page[page.length - 1];
  return {
    items,
    nextCursor:
      groups.length > MODERATION_PAGE_SIZE && last
        ? encodeGroupCursor({
            count: last.count,
            firstAt: last.firstAt,
            targetKey: targetKeyOf(last.targetType, last.targetId),
          })
        : null,
  };
}

async function itemOf(
  deps: ModerationUseCaseDeps,
  group: OpenGroup,
  reports: { reason: string; text: string | null }[],
): Promise<ModerationItem> {
  const target = await resolveTarget(deps, group);
  const reasons = new Map<string, number>();
  for (const r of reports) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
  return {
    targetKey: targetKeyOf(group.targetType, group.targetId),
    targetType: group.targetType,
    targetId: group.targetId,
    planId: target?.planId ?? group.planId,
    // Si la cosa ya no existe (su autor la borró), sin vista previa: se puede descartar.
    preview: target ? previewOf(group.targetType, target) : "",
    count: group.count,
    reasons: [...reasons]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
    texts: reports.flatMap((r) => (r.text === null ? [] : [r.text])),
    firstAt: group.firstAt.toISOString(),
  };
}

/**
 * Oculta una reseña: estado `hidden` por el camino de escritura completa del repositorio, con el
 * plan reservado, y la nota recalculada en la misma transacción (su hora ordena las notas).
 */
async function hideReview(
  deps: ModerationUseCaseDeps,
  reviewId: string,
): Promise<{ moderated: ModeratedTarget; planId: string; rating: TimedRating } | null> {
  const found = await deps.reviews.findById(reviewId);
  if (!found) return null;
  // Lo de `planes` se pide antes de la transacción (`createDb` va con `max: 1`).
  const title = (await deps.plans.of(found.planId))?.title ?? "";
  return deps.reviews.withTransaction(async (tx) => {
    await tx.lockPlan(found.planId);
    const review = await tx.findById(reviewId);
    if (!review) return null;
    await tx.update({ ...review, status: "hidden" });
    return {
      moderated: { authorProfileId: review.authorProfileId, title },
      planId: review.planId,
      rating: await ratingIn(deps, tx, review.planId),
    };
  });
}

/** Hace la acción de «Ocultar» en el módulo dueño de la cosa. `null`: ya no existe. */
async function hide(
  deps: ModerationUseCaseDeps,
  target: { targetType: ReportTargetType; targetId: string; planId: string | null },
  reason: CommunityRule,
): Promise<ModeratedTarget | null> {
  switch (target.targetType) {
    case "review": {
      const hidden = await hideReview(deps, target.targetId);
      if (!hidden) return null;
      await publishRating(deps, hidden.planId, hidden.rating);
      return hidden.moderated;
    }
    case "plan":
      return deps.targets.hidePlan(target.targetId, reason);
    case "plan_media":
      return target.planId === null
        ? null
        : deps.targets.hidePlanMedia(target.planId, target.targetId, reason);
    case "list":
      return deps.targets.hideList(target.targetId);
  }
}

/**
 * Decide sobre una cosa denunciada (`<tipo>:<id>`) y cierra todas sus denuncias abiertas:
 * - `hide` (con una norma) la oculta en su módulo y avisa a su autor;
 * - `dismiss` no toca nada;
 * - `revoke_badge` (con una norma) quita «Plan probado» (solo un plan) y avisa a su autor.
 *
 * En los tres casos se avisa una vez a todas las personas que la denunciaron. Sin denuncias
 * abiertas, 404.
 */
export async function moderate(
  deps: ModerationUseCaseDeps,
  profileId: string,
  targetKey: string,
  input: { action: ModerationAction; reason?: string | undefined },
): Promise<void> {
  await requireReviewer(deps, profileId);
  const { targetType, targetId } = parseTargetKey(targetKey);
  checkModeration(input.action, input.reason, targetType);
  const ref = { targetType, targetId };
  const open = await deps.reports.listOpenFor([ref]);
  const first = open[0];
  if (!first) throw notFound();
  const target = { ...ref, planId: first.planId };

  let moderated: ModeratedTarget | null = null;
  if (input.action === "hide") {
    moderated = await hide(deps, target, input.reason as CommunityRule);
    if (!moderated) throw notFound();
  } else if (input.action === "revoke_badge") {
    const plan = await deps.targets.describe({ ...target, targetType: "plan" });
    if (!plan) throw notFound();
    if (!(await deps.targets.revokeBadge(targetId))) {
      throw new DomainError("INVALID_REQUEST", "El plan no tiene la insignia", 409);
    }
    moderated = { authorProfileId: plan.authorProfileId, title: plan.title };
  }

  const reporters = await deps.reports.close(ref, {
    status: input.action === "dismiss" ? "dismissed" : "actioned",
    decidedBy: profileId,
    action: input.action,
    decisionReason: input.reason ?? null,
    decidedAt: deps.now(),
  });
  // Otra revisora lo decidió a la vez: sus avisos ya salieron.
  if (reporters.length === 0) return;
  if (moderated?.authorProfileId) {
    const event: ContentModerated = {
      type: "comunidad.ContentModerated",
      occurredAt: deps.now(),
      authorProfileId: moderated.authorProfileId,
      targetType: input.action === "revoke_badge" ? "badge" : targetType,
      // El plan de la cosa: el propio plan, el de la foto o el de la reseña; ninguno en una lista.
      planId: targetType === "plan" ? targetId : target.planId,
      title: moderated.title,
      reason: input.reason as CommunityRule,
    };
    await deps.events.publish(event);
  }
  const resolved: ReportResolved = {
    type: "comunidad.ReportResolved",
    occurredAt: deps.now(),
    reporterProfileIds: reporters,
  };
  await deps.events.publish(resolved);
}
