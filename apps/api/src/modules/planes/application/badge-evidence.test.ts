import { describe, expect, it } from "vitest";
import { buildPlan } from "../testing/fixtures.js";
import { badgeEvidence, type EvidencePhoto } from "./badge-evidence.js";

/** Dos días: el 1 con paradas a las 09:00, 10:00 y 11:00 y el 2 con una; 60 min y 5 de traslado. */
function version() {
  const built = buildPlan({ title: "Lisboa", city: "Lisboa", days: 2 });
  const v = built.versions[0];
  if (!v) throw new Error("sin versión");
  return v;
}

const TRIP = {
  startDate: "2027-03-10",
  endDate: "2027-03-12",
  stopDays: new Map<string, number>(),
};

describe("badgeEvidence", () => {
  it("cuenta por parada las fotos del viaje, las datadas en su día y las colocadas por GPS", () => {
    const v = version();
    const [a, b, c] = v.itinerary[0]?.stops ?? [];
    if (!a || !b || !c) throw new Error("faltan paradas");
    const photo = (stopId: string, over: Partial<EvidencePhoto> = {}): EvidencePhoto => ({
      stopId,
      takenAt: "2027-03-10T10:15",
      dayNumber: 1,
      placedBy: "gps",
      ...over,
    });
    const evidence = badgeEvidence(
      v,
      [
        photo(a.id),
        photo(a.id, { placedBy: "manual" }),
        photo(b.id, { placedBy: "time" }),
        photo(b.id, { takenAt: null, placedBy: "gps" }),
        photo(b.id),
        // Fuera de las fechas del viaje, de otro día o sin decir cómo se colocó (antes de la 6b).
        photo(c.id, { takenAt: "2027-03-20T10:00" }),
        photo(c.id, { dayNumber: 2, placedBy: "time" }),
        photo(c.id, { placedBy: null }),
      ],
      TRIP,
    );
    expect(evidence.stops.slice(0, 3)).toEqual([
      { stopId: a.id, name: a.name, tripPhotos: 2, datedInTrip: 2, placedByGps: 1 },
      { stopId: b.id, name: b.name, tripPhotos: 3, datedInTrip: 2, placedByGps: 2 },
      { stopId: c.id, name: c.name, tripPhotos: 3, datedInTrip: 1, placedByGps: 1 },
    ]);
    // Una parada tiene pruebas con al menos una datada y al menos una por GPS (la tercera también,
    // aunque no sean la misma foto). La del día 2 no tiene fotos.
    expect(evidence.summary).toEqual({ stopsWithEvidence: 3, totalStops: 4 });
  });

  it("con 3 paradas, 2 con foto datada y por GPS dan 2 de 3; placedBy null no es GPS", () => {
    const v = version();
    const three = { ...v, itinerary: [v.itinerary[0] as (typeof v.itinerary)[0]] };
    const [a, b, c] = three.itinerary[0]?.stops ?? [];
    if (!a || !b || !c) throw new Error("faltan paradas");
    const base = { takenAt: "2027-03-11T12:00", dayNumber: 1 };
    const evidence = badgeEvidence(
      three,
      [
        { ...base, stopId: a.id, placedBy: "gps" },
        { ...base, stopId: b.id, placedBy: "gps" },
        { ...base, stopId: c.id, placedBy: null },
      ],
      TRIP,
    );
    expect(evidence.summary).toEqual({ stopsWithEvidence: 2, totalStops: 3 });
    expect(evidence.stops[2]).toMatchObject({ tripPhotos: 1, datedInTrip: 1, placedByGps: 0 });
  });

  it("el día de una parada es el del viaje del que salió, si se sabe", () => {
    const v = version();
    const stop = v.itinerary[1]?.stops[0];
    if (!stop) throw new Error("sin parada");
    // El día 2 del plan salió del día 3 del viaje (el 2 del viaje no tenía paradas).
    const evidence = badgeEvidence(
      v,
      [{ stopId: stop.id, takenAt: "2027-03-12T09:00", dayNumber: 3, placedBy: "gps" }],
      { ...TRIP, stopDays: new Map([[stop.id, 3]]) },
    );
    expect(evidence.stops[3]).toMatchObject({ datedInTrip: 1, placedByGps: 1 });
    expect(evidence.summary.stopsWithEvidence).toBe(1);
  });

  it("por día, lo planeado (duraciones y traslados) frente a las horas desde la primera parada", () => {
    const v = version();
    const evidence = badgeEvidence(v, [], TRIP);
    // Día 1: 3 × (60 min + 5 de traslado); desde las 09:00 hasta las 24:00 son 900 minutos.
    // Día 2: una parada de 60 min con su traslado de 5, desde las 09:00.
    expect(evidence.days).toEqual([
      { dayNumber: 1, plannedMinutes: 195, availableMinutes: 900 },
      { dayNumber: 2, plannedMinutes: 65, availableMinutes: 900 },
    ]);
  });

  it("sin hora en la primera parada, el día tiene 960 minutos (de 08:00 a 24:00)", () => {
    const v = version();
    const day = v.itinerary[0];
    const first = day?.stops[0];
    if (!day || !first) throw new Error("sin parada");
    const untimed = {
      ...v,
      itinerary: [{ ...day, stops: [{ ...first, time: "" }, ...day.stops.slice(1)] }],
    };
    expect(badgeEvidence(untimed, [], TRIP).days[0]?.availableMinutes).toBe(960);
  });
});
