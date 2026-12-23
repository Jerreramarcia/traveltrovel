import { coordsFromExif, takenAtFromExif } from "./exif";

describe("takenAtFromExif", () => {
  it("reads DateTimeOriginal as local camera time, without a zone", () => {
    expect(takenAtFromExif({ DateTimeOriginal: "2026:10:15 09:30:00" })).toBe("2026-10-15T09:30");
  });

  it("ignores the offset: no zone conversion", () => {
    expect(
      takenAtFromExif({ DateTimeOriginal: "2026:10:15 23:59:59", OffsetTimeOriginal: "+09:00" }),
    ).toBe("2026-10-15T23:59");
  });

  it("gives null without EXIF, without the date or with a broken one", () => {
    expect(takenAtFromExif(null)).toBeNull();
    expect(takenAtFromExif(undefined)).toBeNull();
    expect(takenAtFromExif({})).toBeNull();
    expect(takenAtFromExif({ DateTimeOriginal: "0000:00:00 00:00:00" })).toBeNull();
    expect(takenAtFromExif({ DateTimeOriginal: "2026:13:01 25:00:00" })).toBeNull();
    expect(takenAtFromExif({ DateTimeOriginal: 1234 })).toBeNull();
  });
});

describe("coordsFromExif", () => {
  it("reads signed decimal coordinates (Android)", () => {
    expect(coordsFromExif({ GPSLatitude: -33.86, GPSLongitude: 151.2 })).toEqual({
      lat: -33.86,
      lng: 151.2,
    });
  });

  it("applies the S and W references (iOS)", () => {
    expect(
      coordsFromExif({
        GPSLatitude: 33.86,
        GPSLatitudeRef: "S",
        GPSLongitude: 3.7,
        GPSLongitudeRef: "W",
      }),
    ).toEqual({ lat: -33.86, lng: -3.7 });
  });

  it("gives null without GPS or with impossible values", () => {
    expect(coordsFromExif(null)).toBeNull();
    expect(coordsFromExif({ GPSLatitude: 35 })).toBeNull();
    expect(coordsFromExif({ GPSLatitude: 95, GPSLongitude: 10 })).toBeNull();
    expect(coordsFromExif({ GPSLatitude: "x", GPSLongitude: 10 })).toBeNull();
  });
});
