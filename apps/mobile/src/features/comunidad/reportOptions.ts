import type { TFunction } from "i18next";
import type { CreateReportInput, ModerateInput, ReportTarget, StopNoticeKind } from "./api";

// Los valores de `@app/contracts` que pinta la app, en su orden: los motivos de cada cosa
// denunciable (spec §2.5.3), las normas de la comunidad (el motivo de «Ocultar») y los cambios de
// una parada. Si la API añade uno, esto deja de compilar hasta que se añada aquí con su texto.

type ReasonOf<T extends ReportTarget> = Extract<CreateReportInput, { targetType: T }>["reason"];
export type ReportReason = ReasonOf<ReportTarget>;
export type CommunityRule = NonNullable<ModerateInput["reason"]>;

const order = <T extends string>(values: Record<T, number>) =>
  (Object.keys(values) as T[]).sort((a, b) => values[a] - values[b]);

export const REPORT_REASONS: { [T in ReportTarget]: readonly ReasonOf<T>[] } = {
  plan: order<ReasonOf<"plan">>({
    false_info: 0,
    not_own_photos: 1,
    offensive: 2,
    spam: 3,
    other: 4,
  }),
  plan_media: order<ReasonOf<"plan_media">>({
    unwanted_person: 0,
    not_own_photo: 1,
    offensive: 2,
    other: 3,
  }),
  review: order<ReasonOf<"review">>({ not_traveled: 0, offensive: 1, spam: 2, other: 3 }),
  list: order<ReasonOf<"list">>({ offensive: 0, spam: 1, other: 2 }),
};

export const COMMUNITY_RULES = order<CommunityRule>({
  own: 0,
  photos: 1,
  prices: 2,
  personal: 3,
  affiliate: 4,
});

export const STOP_NOTICE_KINDS = order<StopNoticeKind>({ closed: 0, hours: 1, price: 2, other: 3 });

/** ¿Es `reason` un motivo de `target`? La bandeja recibe los motivos como texto. */
export function isReasonOf<T extends ReportTarget>(
  target: T,
  reason: string,
): reason is ReasonOf<T> {
  return (REPORT_REASONS[target] as readonly string[]).includes(reason);
}

/** ¿Es `rule` una norma? Los avisos de moderación la traen como texto. */
export function isCommunityRule(rule: string | null | undefined): rule is CommunityRule {
  return (COMMUNITY_RULES as readonly (string | null | undefined)[]).includes(rule);
}

/** El texto del motivo de una cosa; uno que la app no conoce sale tal cual. */
export function reasonLabel(t: TFunction, target: ReportTarget, reason: string): string {
  switch (target) {
    case "plan":
      return isReasonOf("plan", reason) ? t(`comunidad.report.reasons.plan.${reason}`) : reason;
    case "plan_media":
      return isReasonOf("plan_media", reason)
        ? t(`comunidad.report.reasons.plan_media.${reason}`)
        : reason;
    case "review":
      return isReasonOf("review", reason) ? t(`comunidad.report.reasons.review.${reason}`) : reason;
    case "list":
      return isReasonOf("list", reason) ? t(`comunidad.report.reasons.list.${reason}`) : reason;
  }
}

/** ¿Es `kind` un cambio de parada? Los avisos de cambio lo traen como texto. */
export function isStopNoticeKind(kind: string | null | undefined): kind is StopNoticeKind {
  return (STOP_NOTICE_KINDS as readonly (string | null | undefined)[]).includes(kind);
}

/** ¿Es `target` algo que se denuncia? */
export function isReportTarget(target: string | null | undefined): target is ReportTarget {
  return target != null && Object.hasOwn(REPORT_REASONS, target);
}
