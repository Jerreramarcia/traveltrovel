import { placePhoto } from "./placePhoto";

// Viaje del 14 al 17 de octubre de 2026: el 15 es el día 2.
const trip = { startDate: "2026-10-14", endDate: "2026-10-17" };
const STOP_DAY2 = "0190a000-0000-7000-8000-0000000000c2";
const STOP_DAY2_FAR = "0190a000-0000-7000-8000-0000000000c3";
const STOP_DAY1 = "0190a000-0000-7000-8000-0000000000c1";
// Un grado de latitud son unos 111.195 m.
const metersNorth = (meters: number) => meters / 111_195;
const stops = [
  { id: STOP_DAY1, dayNumber: 1, lat: 35, lng: 135.77 },
  { id: STOP_DAY2, dayNumber: 2, lat: 35, lng: 135.77 },
  { id: STOP_DAY2_FAR, dayNumber: 2, lat: 35.1, lng: 135.77 },
];

describe("placePhoto", () => {
  it("a photo from the 15th 300 m from a day-2 stop goes to that stop", () => {
    const coords = { lat: 35 + metersNorth(300), lng: 135.77 };
    expect(placePhoto({ takenAt: "2026-10-15T09:30", coords }, trip, stops)).toEqual({
      dayNumber: 2,
      stopId: STOP_DAY2,
      placedBy: "gps",
    });
  });

  it("at 1.200 m from every stop it keeps day 2 without a stop", () => {
    const coords = { lat: 35 + metersNorth(1200), lng: 135.77 };
    expect(placePhoto({ takenAt: "2026-10-15T09:30", coords }, trip, stops)).toEqual({
      dayNumber: 2,
      stopId: null,
      placedBy: "time",
    });
  });

  it("picks the nearest stop of the same day, never one of another day", () => {
    // Al lado de la parada del día 1, pero la foto es del día 2.
    const coords = { lat: 35.1 - metersNorth(200), lng: 135.77 };
    expect(placePhoto({ takenAt: "2026-10-15T18:00", coords }, trip, stops).stopId).toBe(
      STOP_DAY2_FAR,
    );
    expect(
      placePhoto({ takenAt: "2026-10-16T10:00", coords: { lat: 35, lng: 135.77 } }, trip, stops),
    ).toEqual({ dayNumber: 3, stopId: null, placedBy: "time" });
  });

  it("a photo from the 13th (before the trip) is all null", () => {
    expect(
      placePhoto({ takenAt: "2026-10-13T20:00", coords: { lat: 35, lng: 135.77 } }, trip, stops),
    ).toEqual({ dayNumber: null, stopId: null, placedBy: "manual" });
  });

  it("a photo after the trip is all null; the last day still counts", () => {
    expect(placePhoto({ takenAt: "2026-10-18T08:00", coords: null }, trip, stops)).toEqual({
      dayNumber: null,
      stopId: null,
      placedBy: "manual",
    });
    expect(placePhoto({ takenAt: "2026-10-17T23:59", coords: null }, trip, stops)).toEqual({
      dayNumber: 4,
      stopId: null,
      placedBy: "time",
    });
  });

  it("without takenAt it is all null, even with coordinates", () => {
    expect(placePhoto({ takenAt: null, coords: { lat: 35, lng: 135.77 } }, trip, stops)).toEqual({
      dayNumber: null,
      stopId: null,
      placedBy: "manual",
    });
  });

  it("with a date and no coordinates it goes to its day without a stop", () => {
    expect(placePhoto({ takenAt: "2026-10-14T12:00", coords: null }, trip, stops)).toEqual({
      dayNumber: 1,
      stopId: null,
      placedBy: "time",
    });
  });
});
