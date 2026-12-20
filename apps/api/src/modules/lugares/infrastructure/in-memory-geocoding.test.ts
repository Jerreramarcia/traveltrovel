import { describe, expect, it } from "vitest";
import { describeGeocodingContract } from "../application/geocoding.contract.js";
import { InMemoryGeocoding } from "./in-memory-geocoding.js";

describeGeocodingContract("memoria", () => new InMemoryGeocoding());

describe("InMemoryGeocoding", () => {
  it("busca por subcadena sin tildes ni mayúsculas", async () => {
    const r = await new InMemoryGeocoding().search("PUERTA DEL SOL", { limit: 5 });
    expect(r.map((p) => p.name)).toContain("Puerta del Sol");
    const r2 = await new InMemoryGeocoding().search("alcala", { limit: 5 });
    expect(r2.map((p) => p.name)).toContain("Puerta de Alcalá");
  });
});
