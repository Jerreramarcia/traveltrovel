import type { IconName } from "@app/ui";
import type { MyPlan } from "./publish/api";

// Los motivos de rechazo, los mismos para quien revisa y para el autor.

export type ReasonCode = NonNullable<MyPlan["rejection"]>["reasons"][number]["reason"];

export const REASON_ICONS: Record<ReasonCode, IconName> = {
  missing_prices: "euro",
  photos_not_own: "image",
  personal_data: "shield",
  copied_content: "copy",
  offensive: "alert-triangle",
  other: "help",
};

/** En el orden en que se ofrecen al rechazar. */
export const REASON_CODES = Object.keys(REASON_ICONS) as ReasonCode[];

/** El nombre del motivo para quien revisa: el de «Corregir», salvo lo que se dice del autor. */
export const reviewerReasonKey = (reason: ReasonCode) =>
  reason === "photos_not_own"
    ? ("planes.review.photosNotTheirs" as const)
    : (`planes.mine.fix.sections.${reason}` as const);
