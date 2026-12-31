import { searchFromParams } from "./searchParams";

describe("searchFromParams", () => {
  it("reads the text, a known duration and a known category", () => {
    expect(searchFromParams({ q: "lisboa", duracion: "4+", categoria: "a-pie" })).toEqual({
      q: "lisboa",
      duracion: "4+",
      categoria: "a-pie",
    });
  });

  it("ignores unknown values and says nothing when there is nothing", () => {
    expect(searchFromParams({ duracion: "9", categoria: "playa" })).toBeUndefined();
    expect(searchFromParams({})).toBeUndefined();
  });

  it("reads «Solo Plan probado», «Valoración de 4,5 o más» and «Mejor valorados»", () => {
    expect(
      searchFromParams({ probado: "si", valoracion: "4.5", orden: "mejor-valorados" }),
    ).toEqual({ verified: true, minRating: true, order: "best_rated" });
    expect(searchFromParams({ probado: "no", valoracion: "3", orden: "precio" })).toBeUndefined();
  });
});
