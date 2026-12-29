import type { Trip } from "../../viajes";
import { tripStopOf } from "./album";
import { draftFixture, draftStop } from "./testing";

const stop = (id: string) => ({ id, place: { name: "Gion", lat: 35, lng: 135.7 } });
// Dos visitas al mismo sitio, los días 1 y 2.
const trip = {
  days: [
    { dayNumber: 1, stops: [stop("t1")] },
    { dayNumber: 2, stops: [stop("t2")] },
  ],
} as unknown as Trip;
const draft = (first: string | null, second: string | null) =>
  draftFixture({
    itinerary: [
      {
        day: 1,
        title: "Día 1",
        excursion: null,
        stops: [
          draftStop(1, "Gion", { sourceStopId: first }),
          draftStop(2, "Gion", { sourceStopId: second }),
        ],
      },
    ],
  });
const found = (value: ReturnType<typeof draft>, n: number) =>
  tripStopOf(value, trip, value.itinerary[0]?.stops[n]?.id ?? "")?.stopId;

describe("tripStopOf", () => {
  it("follows the trip stop the draft comes from, even after reordering", () => {
    expect(found(draft("t2", "t1"), 0)).toBe("t2");
    expect(found(draft("t2", "t1"), 1)).toBe("t1");
  });

  it("is nothing when that trip stop is gone", () => {
    expect(found(draft("x", null), 0)).toBeUndefined();
  });

  it("matches by place and order when the draft does not know it", () => {
    expect(found(draft(null, null), 0)).toBe("t1");
    expect(found(draft(null, null), 1)).toBe("t2");
  });
});
