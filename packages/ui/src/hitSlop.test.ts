import { hitSlopTo44 } from "./hitSlop";

describe("hitSlopTo44", () => {
  it("da lo que falta por cada lado hasta 44", () => {
    expect(hitSlopTo44(32)).toBe(6);
    expect(hitSlopTo44(40)).toBe(2);
  });

  it("redondea hacia arriba para no quedarse corto", () => {
    expect(hitSlopTo44(43)).toBe(1);
  });

  it("no añade nada a partir de 44", () => {
    expect(hitSlopTo44(44)).toBe(0);
    expect(hitSlopTo44(50)).toBe(0);
  });
});
