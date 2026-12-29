import type { Draft } from "./api";

export type Problem = {
  /** El paso que lo arregla. */
  step: 2 | 3 | 4;
  /** El código de la API (`summary`, `stop:<id>:time`, `day:<n>:stops`…). */
  code: string;
};

const DETAILS = ["title", "summary", "categories", "tips"];

/** A qué paso lleva cada cosa que la API dice que falta. */
export const problemsOf = (missing: readonly string[]): Problem[] =>
  missing.map((code) => ({
    code,
    step: DETAILS.includes(code) ? 2 : code === "confirmed" ? 4 : 3,
  }));

/** Las partes de un código de parada o de día, con el nombre de la parada del borrador. */
export function describeProblem(
  draft: Draft,
  code: string,
):
  | { kind: "field"; field: string }
  | { kind: "day"; day: number }
  | { kind: "stop"; name: string; field: string } {
  const [head, id, field] = code.split(":");
  if (head === "day") return { kind: "day", day: Number(id) };
  if (head === "stop") {
    const stop = draft.itinerary.flatMap((day) => day.stops).find((one) => one.id === id);
    return { kind: "stop", name: stop?.name ?? "", field: field ?? "" };
  }
  return { kind: "field", field: code };
}
