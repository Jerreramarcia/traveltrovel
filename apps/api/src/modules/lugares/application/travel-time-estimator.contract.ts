import { describe, expect, it } from "vitest";
import type { TravelTimeEstimator } from "./ports.js";

const SOL = { lat: 40.4169, lng: -3.70345 };
const MAYOR = { lat: 40.41553, lng: -3.70742 };

/** Batería que debe pasar todo adaptador de TravelTimeEstimator. */
export function describeTravelTimeEstimatorContract(
  name: string,
  make: () => TravelTimeEstimator,
): void {
  describe(`TravelTimeEstimator (${name})`, () => {
    it("minutos >= 1 y distancia >= 0", async () => {
      const e = await make().estimate(SOL, MAYOR);
      expect(e.minutes).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(e.minutes)).toBe(true);
      expect(e.distanceMeters).toBeGreaterThanOrEqual(0);
      expect(e.mode).toBe("walk");
      expect(e.estimator.length).toBeGreaterThan(0);
    });

    it("mismo punto: minutos >= 1", async () => {
      const e = await make().estimate(SOL, SOL);
      expect(e.minutes).toBeGreaterThanOrEqual(1);
      expect(e.distanceMeters).toBeGreaterThanOrEqual(0);
    });

    it("es simétrico", async () => {
      const a = await make().estimate(SOL, MAYOR);
      const b = await make().estimate(MAYOR, SOL);
      expect(a).toEqual(b);
    });
  });
}
