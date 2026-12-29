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
});
