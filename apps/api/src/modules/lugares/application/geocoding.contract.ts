import { describe, expect, it } from "vitest";
import type { Geocoding } from "./ports.js";

/** Batería que debe pasar todo adaptador de Geocoding. `make` debe conocer al menos 2 sitios con "Plaza". */
export function describeGeocodingContract(name: string, make: () => Geocoding): void {
  describe(`Geocoding (${name})`, () => {
    it("search respeta limit y devuelve source search", async () => {
      const results = await make().search("Plaza", { limit: 1 });
      expect(results).toHaveLength(1);
      expect(results.every((p) => p.source === "search")).toBe(true);
    });

    it("search devuelve más de un resultado si el limit lo permite", async () => {
      const results = await make().search("Plaza", { limit: 10 });
      expect(results.length).toBeGreaterThan(1);
      expect(results.length).toBeLessThanOrEqual(10);
    });

    it("una consulta sin resultados da []", async () => {
      expect(await make().search("zzzz-no-existe", { limit: 5 })).toEqual([]);
    });

    it("reverse devuelve un sitio o null", async () => {
      const place = await make().reverse({ lat: 0.001, lng: -179.9 });
      expect(place === null || typeof place.name === "string").toBe(true);
    });
  });
}
