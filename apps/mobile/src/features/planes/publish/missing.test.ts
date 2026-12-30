import "../../../lib/i18n";
import { stopId } from "../testing";
import { missingFor } from "./missing";
import { draftFixture } from "./testing";

const details = {
  title: "Kioto en 3 días",
  summary: "Tres días andando por Kioto, sin prisa.",
  categories: ["cultura" as const],
  forWhom: "",
  pace: null,
  bestTime: "",
  budgetPerDayEur: null,
  tips: ["Uno", "Dos", "Tres"],
};
const labels = (missing: { label: string }[]) => missing.map((one) => one.label);

describe("missingFor", () => {
  it("paso 1: no falta nada", () => {
    expect(missingFor(1, draftFixture())).toEqual([]);
  });

  it("paso 2: dice los campos con sus valores actuales", () => {
    const draft = draftFixture({
      details: { ...details, summary: "Corto", categories: [] },
    });
    expect(missingFor(2, draft)).toEqual([
      { key: "summary", label: "resumen", target: { field: "summary" } },
      { key: "categories", label: "categoría", target: { field: "categories" } },
    ]);
    expect(missingFor(2, draftFixture({ details }))).toEqual([]);
  });

  it("paso 2: título corto", () => {
    const draft = draftFixture({ details: { ...details, title: "  ab " } });
    expect(labels(missingFor(2, draft))).toEqual(["título"]);
  });

  it("paso 2: los consejos generales son opcionales", () => {
    expect(missingFor(2, draftFixture({ details: { ...details, tips: [] } }))).toEqual([]);
    expect(missingFor(2, draftFixture({ details: { ...details, tips: ["Uno"] } }))).toEqual([]);
  });

  it("paso 3: agrupa por lo que falta y lleva a la primera parada", () => {
    const draft = draftFixture();
    const [first, second] = draft.itinerary[0]?.stops ?? [];
    if (first) Object.assign(first, { priceLevel: null });
    if (second) Object.assign(second, { priceLevel: null, time: null });
    expect(missingFor(3, draft)).toEqual([
      { key: "time", label: "hora en 1 parada", target: { stopId: stopId(2) } },
      { key: "price", label: "precio en 2 paradas", target: { stopId: stopId(1) } },
    ]);
  });

  it("paso 3: sin nombre, sin ubicación o sin paradas", () => {
    const draft = draftFixture();
    const first = draft.itinerary[0]?.stops[0];
    if (first) Object.assign(first, { name: "", lat: null });
    expect(missingFor(3, draft).map((one) => one.key)).toEqual(["name", "location"]);
    expect(labels(missingFor(3, draftFixture({ itinerary: [] })))).toEqual(["paradas"]);
  });

  it("paso 4: lo de los pasos anteriores y las fotos que aún suben", () => {
    const draft = draftFixture({ details });
    expect(missingFor(4, draft)).toEqual([]);
    expect(missingFor(4, draft, { uploading: 0 })).toEqual([]);
    expect(labels(missingFor(4, draft, { uploading: 2 }))).toEqual(["2 fotos subiendo"]);
    expect(labels(missingFor(4, draftFixture(), { uploading: 1 }))).toEqual([
      "resumen",
      "categoría",
      "1 foto subiendo",
    ]);
  });
});
