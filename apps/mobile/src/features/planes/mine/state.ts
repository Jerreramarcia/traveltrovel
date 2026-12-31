import type { StatusTone } from "@app/ui";
import type { TFunction } from "i18next";
import { shortDate } from "../../viajes";
import type { MyPlan } from "../publish/api";

/** El día (`3 nov`) de un instante, en la hora del móvil. */
export function dayOf(instant: string): string {
  const date = new Date(instant);
  const pad = (value: number) => String(value).padStart(2, "0");
  const iso = `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  // Sin el día de la semana (`Mar 3 nov`).
  return shortDate(iso).split(" ").slice(1).join(" ");
}

/**
 * La etiqueta de estado. Uno publicado o retirado con su versión nueva rechazada pide «Revisar»:
 * esa versión es lo que tiene que corregir.
 */
export function badgeOf(t: TFunction, plan: MyPlan): { label: string; tone: StatusTone } {
  if ((plan.status === "published" || plan.status === "removed") && plan.rejection !== null) {
    return { label: t("planes.mine.badgeFix"), tone: "danger" };
  }
  const tones = {
    draft: "muted",
    in_review: "warning",
    published: "accent",
    rejected: "danger",
    hidden: "muted",
    // Retirado por moderación (6b): solo lo ve su autor.
    removed: "danger",
  } as const;
  return { label: t(`planes.publish.status.${plan.status}`), tone: tones[plan.status] };
}

/** Por qué se retiró: el motivo es una norma de la comunidad; uno desconocido sale tal cual. */
export function removedLine(t: TFunction, reason: string): string {
  const rule = t(`comunidad.rules.${reason}` as never, { defaultValue: reason });
  return t("planes.mine.removed.reason", { reason: rule });
}

/** La línea de debajo del título en «Mis planes». */
export function lineOf(t: TFunction, plan: MyPlan): string {
  // Retirado con la versión nueva rechazada: primero lo que hay que corregir para que vuelva.
  if (plan.rejection !== null) {
    return t("planes.mine.toFix", { count: plan.rejection.reasons.length });
  }
  if (plan.removal !== null) return removedLine(t, plan.removal.reason);
  if (plan.status === "hidden") {
    return plan.hiddenAt === null
      ? t("planes.mine.hidden")
      : t("planes.mine.hiddenOn", { date: dayOf(plan.hiddenAt) });
  }
  if (plan.hasDraftVersion) {
    return plan.draftStep === null
      ? t("planes.mine.versionInReview")
      : t("planes.mine.versionDraft", { step: plan.draftStep });
  }
  if (plan.status === "draft") return t("planes.mine.unfinished", { step: plan.draftStep ?? 1 });
  if (plan.status === "in_review") return t("planes.mine.waiting");
  return `${t("planes.plan.days", { count: plan.days })} · ${t("planes.plan.stops", { count: plan.stops })}`;
}

/**
 * A dónde se va a cambiar las fotos de un plan: al álbum de la parada, si se sabe cuál es; si no,
 * al paso de las paradas.
 */
export const photoFixHref = (planId: string, stopId?: string) =>
  stopId === undefined
    ? (`/publicar/${planId}/paradas` as const)
    : (`/publicar/${planId}/fotos/${stopId}` as const);
