import { describe, expect, it } from "vitest";
import {
  PHOTO_MAX_BYTES,
  PhotoSchema,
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
});
