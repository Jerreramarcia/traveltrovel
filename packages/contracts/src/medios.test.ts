import { describe, expect, it } from "vitest";
import {
  PHOTO_MAX_BYTES,
  PhotoSchema,
  PhotoUploadSchema,
  PhotoUpdateSchema,
  THUMB_MAX_BYTES,
  TRIP_MAX_PHOTOS,
  listPhotosRoute,
  uploadPhotoRoute,
} from "./index.js";

describe("medios", () => {
  it("exports limits", () => {
    expect(PHOTO_MAX_BYTES).toBe(1_048_576);
    expect(THUMB_MAX_BYTES).toBe(102_400);
    expect(TRIP_MAX_PHOTOS).toBe(1000);
  });
  it("documents errors", () => {
    expect(Object.keys(uploadPhotoRoute.responses)).toEqual(
      expect.arrayContaining(["201", "404", "409", "413", "415", "422"]),
    );
    expect(Object.keys(listPhotosRoute.responses)).toEqual(expect.arrayContaining(["200", "404"]));
  });
  it("photo schema and patch", () => {
    expect(PhotoUpdateSchema.safeParse({ dayNumber: null, stopId: null }).success).toBe(true);
    expect(PhotoSchema.shape.takenAt.safeParse("2026-12-23T10:30").success).toBe(true);
    expect(PhotoSchema.shape.takenAt.safeParse("2026-12-23T10:30:00Z").success).toBe(false);
  });
  it("width and height go up to 65535 (a larger value is a 400, never a 500)", () => {
    const { width, height } = PhotoUploadSchema.shape;
    for (const side of [width, height]) {
      expect(side.safeParse("65535").success).toBe(true);
      expect(side.safeParse("65536").success).toBe(false);
      expect(side.safeParse("99999999999").success).toBe(false);
    }
  });
});
