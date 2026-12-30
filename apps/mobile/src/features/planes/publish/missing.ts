import { i18n } from "../../../lib/i18n";
import type { Draft, DraftStop } from "./api";

export type Missing = {
  key: string;
  label: string;
  target: { field: string } | { stopId: string };
};

const MIN_TITLE = 4;
const MIN_SUMMARY = 20;
const MIN_TIPS = 3;

const field = (
  key: "title" | "summary" | "categories" | "tips" | "stops",
  label: string,
): Missing => ({ key, label, target: { field: key } });

function detailsMissing({ details }: Draft): Missing[] {
  const tips = details.tips.filter((tip) => tip.trim() !== "").length;
  return [
    details.title.trim().length < MIN_TITLE
      ? field("title", i18n.t("planes.publish.missing.title"))
      : null,
    details.summary.trim().length < MIN_SUMMARY
      ? field("summary", i18n.t("planes.publish.missing.summary"))
      : null,
    details.categories.length === 0
      ? field("categories", i18n.t("planes.publish.missing.categories"))
      : null,
    tips < MIN_TIPS ? field("tips", i18n.t("planes.publish.missing.tips")) : null,
  ].filter((one) => one !== null);
}

const STOP_CHECKS = [
  ["name", (stop: DraftStop) => stop.name === ""],
  ["location", (stop: DraftStop) => stop.lat === null || stop.lng === null],
  ["time", (stop: DraftStop) => stop.time === null],
  ["price", (stop: DraftStop) => stop.priceLevel === null],
] as const;

/** Una falta por cosa, con cuántas paradas la tienen; lleva a la primera. */
function stopsMissing({ itinerary }: Draft): Missing[] {
  const stops = itinerary.flatMap((day) => day.stops);
  if (stops.length === 0) return [field("stops", i18n.t("planes.publish.missing.stops"))];
  return STOP_CHECKS.flatMap(([key, lacks]) => {
    const found = stops.filter(lacks);
    const [first] = found;
    return first === undefined
      ? []
      : [
          {
            key,
            label: i18n.t(`planes.publish.missing.${key}`, { count: found.length }),
            target: { stopId: first.id },
          },
        ];
  });
}

/**
 * Lo que falta en un paso del asistente, con los valores que hay ahora. El 4 (enviar) suma lo de
 * los anteriores y las fotos que aún se están subiendo.
 */
export function missingFor(
  step: 1 | 2 | 3 | 4,
  draft: Draft,
  extra: { uploading: number; failed?: number; unanswered?: number } = { uploading: 0 },
): Missing[] {
  if (step === 1) return [];
  if (step === 2) return detailsMissing(draft);
  if (step === 3) return stopsMissing(draft);
  return [
    ...detailsMissing(draft),
    ...stopsMissing(draft),
    ...mediaMissing("uploading", extra.uploading),
    ...mediaMissing("failed", extra.failed ?? 0),
    ...mediaMissing("unanswered", extra.unanswered ?? 0),
  ];
}

const mediaMissing = (key: "uploading" | "failed" | "unanswered", count: number): Missing[] =>
  count > 0
    ? [{ key, label: i18n.t(`planes.publish.missing.${key}`, { count }), target: { field: key } }]
    : [];
