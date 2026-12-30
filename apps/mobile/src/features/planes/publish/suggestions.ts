import { i18n } from "../../../lib/i18n";
import { CATEGORIES } from "../categories";
import type { Draft, MyPlan } from "./api";
import { MIN_SUMMARY } from "./missing";

// Lo que «Detalles» trae ya puesto para retocar. Solo sale de datos que ya se tienen: si no
// alcanzan, no se propone nada.

type Category = Draft["details"]["categories"][number];

/** Paradas que el resumen nombra; las demás solo se cuentan. */
const NAMED = 3;
/** Hasta aquí un tramo se hace andando sin pensarlo (el viaje estima todos los tramos a pie). */
const SHORT_WALK_MINUTES = 20;

/** «3 paradas en Kioto: A, B y C.», o vacío si no llega al mínimo de enviar. */
export function suggestSummary(draft: Draft): string {
  const stops = draft.itinerary.flatMap((day) => day.stops);
  const names = stops.map((stop) => stop.name.trim()).filter((name) => name !== "");
  if (names.length === 0) return "";
  const shown = names.slice(0, NAMED);
  const rest = stops.length - shown.length;
  const last = shown.at(-1) ?? "";
  // «e» delante de «i» o «hi», no delante de «hi» + vocal («y hielo», «y hiato»).
  const and = /^h?[iíIÍ]/i.test(last) && !/^hi[aeiouáéíóú]/i.test(last) ? "andE" : "and";
  const list =
    rest > 0
      ? i18n.t("planes.publish.details.suggested.more", { names: shown.join(", "), count: rest })
      : shown.length > 1
        ? i18n.t(`planes.publish.details.suggested.${and}`, {
            names: shown.slice(0, -1).join(", "),
            last,
          })
        : last;
  const text = draft.city
    ? i18n.t("planes.publish.details.suggested.inCity", {
        count: stops.length,
        city: draft.city,
        names: list,
      })
    : i18n.t("planes.publish.details.suggested.plain", { count: stops.length, names: list });
  return text.length < MIN_SUMMARY ? "" : text;
}

/** Todos los tramos entre paradas, a pie y cortos (y al menos uno). */
function walkable(draft: Draft): boolean {
  const legs = draft.itinerary.flatMap((day) =>
    day.stops.slice(0, -1).map((stop) => stop.travelToNext),
  );
  return (
    legs.length > 0 &&
    legs.every((leg) => leg !== null && leg.mode === "a pie" && leg.minutes <= SHORT_WALK_MINUTES)
  );
}

/**
 * La categoría que se propone: «A pie» si el recorrido se hace andando; si no, la que más repite
 * el autor en sus otros planes (a igualdad, por el orden de las categorías); si no, ninguna.
 */
export function suggestCategory(draft: Draft, mine: MyPlan[] | undefined): Category | null {
  if (walkable(draft)) return "a-pie";
  const used = (mine ?? [])
    .filter((plan) => plan.id !== draft.planId)
    .flatMap((plan) => plan.categories);
  const times = (category: Category) => used.filter((one) => one === category).length;
  const [top] = [...CATEGORIES].sort((a, b) => times(b) - times(a));
  return top !== undefined && times(top) > 0 ? top : null;
}
