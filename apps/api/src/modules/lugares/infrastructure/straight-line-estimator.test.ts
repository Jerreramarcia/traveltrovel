import { describe, expect, it } from "vitest";
import { describeTravelTimeEstimatorContract } from "../application/travel-time-estimator.contract.js";
import { StraightLineEstimator } from "./straight-line-estimator.js";

describeTravelTimeEstimatorContract("línea recta", () => new StraightLineEstimator());

function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

describe("StraightLineEstimator", () => {
  const sol = { lat: 40.4169, lng: -3.70345 };
  const mayor = { lat: 40.41553, lng: -3.70742 };

  it("Sol a Plaza Mayor: 1,3 x Haversine a 4,8 km/h, minutos hacia arriba", async () => {
    const e = await new StraightLineEstimator().estimate(sol, mayor);
    expect(e.estimator).toBe("straight-line");
    expect(e.mode).toBe("walk");
    expect(Math.abs(e.distanceMeters - 1.3 * haversine(sol, mayor))).toBeLessThanOrEqual(1);
    expect(e.minutes).toBe(Math.ceil(e.distanceMeters / (4800 / 60)));
  });

  it("mismo punto: distancia 0 y 1 minuto", async () => {
    const e = await new StraightLineEstimator().estimate(sol, sol);
    expect(e).toMatchObject({ distanceMeters: 0, minutes: 1 });
  });
});
