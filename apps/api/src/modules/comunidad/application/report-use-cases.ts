import type { CreateReportInput, Report as ReportView } from "@app/contracts";
import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import { normalizeReport, type Report, type ReportTargetType } from "../domain/report.js";
import type {
  ModerationTargets,
  PlanFacts,
  PlanStops,
  ReviewEligibility,
  ReviewerCheck,
  TargetFacts,
} from "./ports.js";
import type { ReportRepository } from "./report-repository.js";
import type { ReviewRepository } from "./review-repository.js";

/** Lo que usan denuncias, bandeja y avisos de cambio. */
export type ModerationUseCaseDeps = {
  reports: ReportRepository;
  reviews: ReviewRepository;
  plans: PlanFacts;
  targets: ModerationTargets;
  reviewers: ReviewerCheck;
  eligibility: ReviewEligibility;
  stops: PlanStops;
  events: Pick<EventBus, "publish">;
  logger: Pick<Logger, "error">;
  newId(): string;
  now(): Date;
};

/** Tope diario de denuncias por perfil, contado en la base (además del límite por minuto). */
export const REPORTS_PER_DAY = 30;
export const DAY_MS = 24 * 60 * 60 * 1000;

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/** Una cosa denunciable tal como está ahora, con el plan al que pertenece y su texto (reseñas). */
export type ResolvedTarget = TargetFacts & { planId: string | null; text: string | null };

/**
 * Lo que se sabe de la cosa: las reseñas las lee `comunidad`; lo demás, su módulo dueño por
 * `ModerationTargets`. `null` si ya no existe. Nunca mira quién denunció.
 */
export async function resolveTarget(
  deps: Pick<ModerationUseCaseDeps, "reviews" | "plans" | "targets">,
  target: { targetType: ReportTargetType; targetId: string; planId: string | null },
): Promise<ResolvedTarget | null> {
  if (target.targetType === "review") {
    const review = await deps.reviews.findById(target.targetId);
    if (!review) return null;
    const plan = await deps.plans.of(review.planId);
    return {
      authorProfileId: review.authorProfileId,
      title: plan?.title ?? "",
      visible: review.status === "visible" && plan?.visible === true,
      planId: review.planId,
      text: review.text,
    };
  }
  const facts = await deps.targets.describe({
    targetType: target.targetType,
    targetId: target.targetId,
    planId: target.planId,
  });
  if (!facts) return null;
  const planId =
    target.targetType === "plan"
      ? target.targetId
      : target.targetType === "plan_media"
        ? target.planId
        : null;
  return { ...facts, planId, text: null };
}

const viewOf = (r: Report): ReportView => ({
  id: r.id,
  targetType: r.targetType,
  targetId: r.targetId,
  planId: r.planId,
  reason: r.reason,
  text: r.text,
  createdAt: r.createdAt.toISOString(),
});

/**
 * Denuncia una cosa que se ve públicamente (plan, foto o vídeo de un plan, reseña o lista). Una
 * abierta por persona y cosa: repetirla mientras sigue abierta devuelve la que ya hay
 * (`created: false`), también si llegan dos a la vez (lo garantiza el índice único parcial). Una vez
 * decidida, se puede volver a denunciar: la cosa puede haber vuelto tras una retirada. Nada se oculta
 * solo.
 */
export async function createReport(
  deps: Pick<ModerationUseCaseDeps, "reports" | "reviews" | "plans" | "targets" | "newId" | "now">,
  profileId: string,
  input: CreateReportInput,
): Promise<{ report: ReportView; created: boolean }> {
  const clean = normalizeReport(input);
  const existing = async () =>
    deps.reports.findOpenByReporter(profileId, clean.targetType, clean.targetId);
  const before = await existing();
  if (before) return { report: viewOf(before), created: false };
  const target = await resolveTarget(deps, clean);
  if (!target?.visible) throw notFound();
  const now = deps.now();
  if (
    (await deps.reports.countSince(profileId, new Date(now.getTime() - DAY_MS))) >= REPORTS_PER_DAY
  ) {
    throw new DomainError("RATE_LIMITED", "Demasiadas denuncias hoy", 429);
  }
  const report: Report = {
    id: deps.newId(),
    reporterProfileId: profileId,
    ...clean,
    // El de una reseña sale de la propia reseña.
    planId: target.planId,
    status: "open",
    decidedBy: null,
    action: null,
    decisionReason: null,
    decidedAt: null,
    createdAt: now,
  };
  if (await deps.reports.insert(report)) return { report: viewOf(report), created: true };
  // Otra petición suya llegó a la vez y entró antes.
  const winner = await existing();
  if (!winner) throw new Error("La denuncia no entró y no hay otra");
  return { report: viewOf(winner), created: false };
}
