import { buildAlbum } from "./album";
import {
  albumFixture,
  photoFixture,
  photoId,
  STOP_FUSHIMI,
  STOP_GION,
  STOP_NISHIKI,
  tripFixture,
} from "./testing";

describe("buildAlbum", () => {
  it("groups by day with its main stop (the one with most photos) and counts «Sin ubicación»", () => {
    const album = buildAlbum(albumFixture(), tripFixture());
    expect(album.total).toBe(14);
    expect(album.placed).toBe(11);
    expect(
      album.days.map((day) => ({
        dayNumber: day.dayNumber,
        date: day.date,
        stop: day.mainStop?.place.name ?? null,
        count: day.photos.length,
      })),
    ).toEqual([
      { dayNumber: 1, date: "2030-10-14", stop: "Gion", count: 5 },
      { dayNumber: 2, date: "2030-10-15", stop: "Fushimi Inari", count: 6 },
    ]);
    expect(album.unplaced.map((photo) => photo.id)).toEqual([
      photoId(12),
      photoId(13),
      photoId(14),
    ]);
    // El visor recorre las fotos en el mismo orden que el álbum.
    expect(album.order.map((photo) => photo.id)).toEqual(
      Array.from({ length: 14 }, (_, index) => photoId(index + 1)),
    );
  });

  it("days without photos are not shown and days come in order", () => {
    const album = buildAlbum(
      [
        photoFixture({ id: photoId(1), dayNumber: 3, stopId: null }),
        photoFixture({ id: photoId(2), dayNumber: 1, stopId: null }),
      ],
      tripFixture(),
    );
    expect(album.days.map((day) => day.dayNumber)).toEqual([1, 3]);
    expect(album.days[0]?.mainStop).toBeNull();
    expect(album.order.map((photo) => photo.id)).toEqual([photoId(2), photoId(1)]);
  });

  it("on a tie the main stop is the first one in the plan", () => {
    const album = buildAlbum(
      [
        photoFixture({ id: photoId(1), stopId: STOP_NISHIKI }),
        photoFixture({ id: photoId(2), stopId: STOP_GION }),
      ],
      tripFixture(),
    );
    expect(album.days[0]?.mainStop?.id).toBe(STOP_GION);
  });

  it("a day beyond the trip goes to «Sin ubicación»; an unknown stop keeps its day", () => {
    const album = buildAlbum(
      [
        photoFixture({ id: photoId(1), dayNumber: 9, stopId: null }),
        photoFixture({
          id: photoId(2),
          dayNumber: 2,
          stopId: "0190a000-0000-7000-8000-0000000000ff",
        }),
        photoFixture({ id: photoId(3), dayNumber: 2, stopId: STOP_FUSHIMI }),
      ],
      tripFixture(),
    );
    expect(album.unplaced.map((photo) => photo.id)).toEqual([photoId(1)]);
    expect(album.days[0]?.photos).toHaveLength(2);
    expect(album.days[0]?.mainStop?.id).toBe(STOP_FUSHIMI);
  });
});
