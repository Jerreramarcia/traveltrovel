import { describe, expect, it } from "vitest";
import {
  exifJpeg,
  jpegOf,
  photoInput,
  setupMedios,
  storePhoto,
  storeVideo,
  TRIP_ID,
  videoInput,
} from "../testing/use-case-setup.js";
import { createMemory } from "./memory-use-cases.js";
import { createReviewMediaStore } from "./review-media.js";

const REVIEW = "80000000-0000-4000-8000-000000000001";
const MEDIA = "80000000-0000-4000-8000-0000000000a1";
const MEMORY = "60000000-0000-4000-8000-000000000001";

const bytesOf = async (body: ReadableStream) =>
  new Uint8Array(await new Response(body).arrayBuffer());

describe("ReviewMediaStore", () => {
  it("copies a trip photo to the review keys and serves it", async () => {
    const { deps, tom, ana, storage } = setupMedios();
    const store = createReviewMediaStore(deps);
    const photo = await storePhoto(deps, tom, photoInput());
    const copied = await store.copyFromTrip(ana, TRIP_ID, photo.id, REVIEW, MEDIA);
    expect(copied).toEqual({
      mainKey: `reviews/${REVIEW}/${MEDIA}/main.jpg`,
      previewKey: `reviews/${REVIEW}/${MEDIA}/preview.jpg`,
      width: 2048,
      height: 1536,
    });
    expect(storage.keys().filter((k) => k.startsWith("reviews/"))).toHaveLength(2);
    const served = await store.serve(`reviews/${REVIEW}/${MEDIA}/preview.jpg`);
    expect(served?.contentType).toBe("image/jpeg");
    expect(await store.serve(`reviews/${REVIEW}/${MEDIA}/otra.jpg`)).toBeNull();
    // Solo sirve claves de fotos de reseña.
    const other = storage.keys().find((k) => !k.startsWith("reviews/"));
    expect(other).toBeDefined();
    expect(await store.serve(other ?? "")).toBeNull();
  });

  it("does not copy a video, a photo of another trip, a private one of someone else or for a non-member", async () => {
    const { deps, tom, ana, zed } = setupMedios();
    const store = createReviewMediaStore(deps);
    const video = videoInput();
    await storeVideo(deps, tom, { durationSeconds: 4 }, video);
    await createMemory(deps, tom, TRIP_ID, {
      id: MEMORY,
      note: null,
      dayNumber: 2,
      stopId: null,
      visibility: "private",
    });
    const secret = await storePhoto(deps, tom, photoInput({ memoryId: MEMORY }));
    const open = await storePhoto(deps, tom, photoInput());
    expect(await store.copyFromTrip(ana, TRIP_ID, video.id, REVIEW, MEDIA)).toBeNull();
    expect(await store.copyFromTrip(ana, TRIP_ID, secret.id, REVIEW, MEDIA)).toBeNull();
    expect(await store.copyFromTrip(zed, TRIP_ID, open.id, REVIEW, MEDIA)).toBeNull();
    // Quien lo subió sí ve su recuerdo privado.
    expect(await store.copyFromTrip(tom, TRIP_ID, secret.id, REVIEW, MEDIA)).not.toBeNull();
  });

  it("keeps an upload pending for its uploader, attaches it and discards it", async () => {
    const { deps, ana, tom, storage } = setupMedios();
    const store = createReviewMediaStore(deps);
    const image = jpegOf(2000, 7);
    const keys = await store.putUpload(ana, MEDIA, { image, thumb: jpegOf(100) });
    expect(keys).toEqual({
      mainKey: `reviews/pending/${ana}/${MEDIA}/main.jpg`,
      previewKey: `reviews/pending/${ana}/${MEDIA}/preview.jpg`,
    });
    expect(await store.attachUpload(MEDIA, tom, REVIEW)).toBeNull();
    // Cada copia va a su carpeta: dos guardados a la vez con la misma subida no comparten
    // ficheros, y el que pierde borra solo los suyos.
    const first = await store.attachUpload(MEDIA, ana, REVIEW);
    const second = await store.attachUpload(MEDIA, ana, REVIEW);
    expect(first?.mainKey).toMatch(new RegExp(`^reviews/${REVIEW}/${MEDIA}/[^/]+/main\\.jpg$`));
    expect(first?.previewKey).toMatch(
      new RegExp(`^reviews/${REVIEW}/${MEDIA}/[^/]+/preview\\.jpg$`),
    );
    expect(second?.mainKey).not.toBe(first?.mainKey);
    await store.discard([second as NonNullable<typeof second>]);
    const served = await store.serve(first?.mainKey ?? "");
    expect(await bytesOf(served?.body as ReadableStream)).toEqual(new Uint8Array(image));
    expect(await store.serve(first?.previewKey ?? "")).not.toBeNull();
    expect(await store.serve(second?.mainKey ?? "")).toBeNull();
    await store.discardUpload(ana, MEDIA);
    expect(storage.keys().filter((k) => k.startsWith("reviews/pending/"))).toEqual([]);
    await store.remove(REVIEW, MEDIA);
    expect(storage.keys().filter((k) => k.startsWith("reviews/"))).toEqual([]);
  });

  it("refuses an upload with metadata (422) or too large (413)", async () => {
    const { deps, ana, storage } = setupMedios();
    const store = createReviewMediaStore(deps);
    await expect(
      store.putUpload(ana, MEDIA, { image: exifJpeg(), thumb: jpegOf(100) }),
    ).rejects.toMatchObject({ code: "PHOTO_HAS_METADATA", status: 422 });
    await expect(
      store.putUpload(ana, MEDIA, { image: jpegOf(1_048_577), thumb: jpegOf(100) }),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE", status: 413 });
    expect(storage.keys().filter((k) => k.startsWith("reviews/"))).toEqual([]);
  });

  it("deletes every file of a review", async () => {
    const { deps, tom, ana, storage } = setupMedios();
    const store = createReviewMediaStore(deps);
    const photo = await storePhoto(deps, tom, photoInput());
    await store.copyFromTrip(ana, TRIP_ID, photo.id, REVIEW, MEDIA);
    await store.deleteForReview(REVIEW);
    expect(storage.keys().filter((k) => k.startsWith("reviews/"))).toEqual([]);
  });
});
