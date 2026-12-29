import { describe, expect, it } from "vitest";
import { destinationMismatch, startDaysThatFit } from "./fit.js";

describe("startDaysThatFit", () => {
  it("un plan de 4 días en un viaje de 5 empieza el día 1 o el 2", () => {
    expect(startDaysThatFit(4, 5)).toEqual([1, 2]);
  });
  it("si es más largo que el viaje, no cabe", () => {
    expect(startDaysThatFit(4, 3)).toEqual([]);
  });
  it("si dura lo mismo, solo el día 1", () => {
    expect(startDaysThatFit(3, 3)).toEqual([1]);
  });
  it("un plan sin días no cabe en ninguno", () => {
    expect(startDaysThatFit(0, 3)).toEqual([]);
  });
});

describe("destinationMismatch", () => {
  const lisboa = [{ lat: 38.72, lng: -9.14 }];
  it("mismo destino: no", () => {
    expect(destinationMismatch(lisboa, [{ lat: 38.7, lng: -9.2 }])).toBe(false);
  });
  it("a más de 150 km: sí", () => {
    expect(destinationMismatch(lisboa, [{ lat: 40.41, lng: -3.7 }])).toBe(true);
  });
  it("un viaje sin paradas no avisa", () => {
    expect(destinationMismatch(lisboa, [])).toBe(false);
  });
});
