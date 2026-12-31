import { describe, expect, it } from "vitest";
import {
  ERROR_CODES,
  MemoryCreateSchema,
  PLAN_STOP_MAX_PHOTOS,
  VIDEO_MAX_BYTES,
  VIDEO_MAX_SECONDS,
  getDiaryRoute,
  getVideoRoute,
  listStopMediaRoute,
  uploadVideoRoute,
  putVideoRoute,
  VideoSchema,
  VideoUploadSchema,
  PHOTO_MAX_BYTES,
  PhotoSchema,
  PHOTO_PLACED_BY,
  PhotoUploadSchema,
  PhotoUpdateSchema,
  THUMB_MAX_BYTES,
  TRIP_MAX_PHOTOS,
  listPhotosRoute,
  listVideosRoute,
  updateVideoRoute,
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

describe("medios de la fase 6a", () => {
  const id = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";
  it("exports the new limits and errors", () => {
    expect(VIDEO_MAX_BYTES).toBe(52_428_800);
    expect(VIDEO_MAX_SECONDS).toBe(30);
    expect(PLAN_STOP_MAX_PHOTOS).toBe(12);
    expect(ERROR_CODES).toEqual(
      expect.arrayContaining([
        "VIDEO_TOO_LONG",
        "PLAN_DOES_NOT_FIT",
        "PLAN_MEDIA_MISSING",
        "PLAN_ALREADY_EXISTS",
        "PLAN_NOT_SUBMITTABLE",
      ]),
    );
  });
  it("video upload documents 413, 415 and 422", () => {
    expect(Object.keys(uploadVideoRoute.responses)).toEqual(
      expect.arrayContaining(["201", "404", "409", "413", "415", "422"]),
    );
    expect(Object.keys(getVideoRoute.responses)).toEqual(expect.arrayContaining(["200", "206"]));
  });
  it("video upload is two steps: metadata and poster, then the raw video by PUT", () => {
    expect(VideoUploadSchema.shape).not.toHaveProperty("video");
    expect(VideoUploadSchema.shape).toHaveProperty("poster");
    expect(VideoSchema.shape).toHaveProperty("ready");
    expect(putVideoRoute.method).toBe("put");
    expect(putVideoRoute.path).toBe("/v1/viajes/{tripId}/videos/{videoId}/video");
    expect(Object.keys(putVideoRoute.responses)).toEqual(
      expect.arrayContaining(["200", "403", "404", "409", "413", "415", "422"]),
    );
    expect(Object.keys(getVideoRoute.responses)).toContain("416");
  });
  it("memory note is capped at 500 and visibility is group or private", () => {
    const memory = { id, note: null, dayNumber: 1, stopId: null, visibility: "group" };
    expect(MemoryCreateSchema.safeParse(memory).success).toBe(true);
    expect(MemoryCreateSchema.safeParse({ ...memory, note: "x".repeat(501) }).success).toBe(false);
    expect(MemoryCreateSchema.safeParse({ ...memory, visibility: "trip" }).success).toBe(false);
  });
  it("photo upload accepts memoryId", () => {
    expect(PhotoUploadSchema.shape).toHaveProperty("memoryId");
  });
  it("photo upload says how the photo was placed, and the photo never returns it", () => {
    const { placedBy } = PhotoUploadSchema.shape;
    expect(PHOTO_PLACED_BY).toEqual(["gps", "time", "manual"]);
    expect(placedBy.parse("gps")).toBe("gps");
    expect(placedBy.parse(undefined)).toBeUndefined();
    expect(placedBy.safeParse("wifi").success).toBe(false);
    expect(PhotoSchema.shape).not.toHaveProperty("placedBy");
  });
  it("diary documents its route", () => {
    expect(Object.keys(getDiaryRoute.responses)).toEqual(expect.arrayContaining(["200", "404"]));
    expect(Object.keys(listStopMediaRoute.responses)).toContain("200");
  });
});

describe("fase 6c: vídeos del viaje y `private`", () => {
  it("PhotoSchema y VideoSchema exigen `private`", () => {
    const base = {
      id: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11",
      tripId: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11",
      dayNumber: null,
      stopId: null,
      takenAt: null,
      width: 10,
      height: 10,
      uploadedBy: null,
      mine: true,
      createdAt: "2026-12-29T10:00:00.000Z",
    };
    const video = { ...base, memoryId: null, ready: true, durationSeconds: 3 };
    for (const [schema, value] of [
      [PhotoSchema, base],
      [VideoSchema, video],
    ] as const) {
      expect(schema.safeParse(value).success).toBe(false);
      expect(schema.safeParse({ ...value, private: false }).success).toBe(true);
    }
  });
  it("lista y mueve vídeos", () => {
    expect(listVideosRoute.path).toBe("/v1/viajes/{tripId}/videos");
    expect(listVideosRoute.method).toBe("get");
    expect(updateVideoRoute.path).toBe("/v1/viajes/{tripId}/videos/{videoId}");
    expect(updateVideoRoute.method).toBe("patch");
  });
});
