import { InMemoryFileStorage } from "../../../platform/in-memory-file-storage.js";
import type { MediosDeps, PhotoInput } from "../application/photo-use-cases.js";
import { InMemoryPhotoRepository } from "../infrastructure/in-memory-photo-repository.js";
import { InMemoryMemoryRepository } from "../infrastructure/in-memory-memory-repository.js";
import { InMemoryPlanMediaRepository } from "../infrastructure/in-memory-plan-media-repository.js";
import { InMemoryVideoRepository } from "../infrastructure/in-memory-video-repository.js";
import { fakeVideo, type FakeVideoOptions } from "../../../platform/testing/video-fixtures.js";
import { createVideo, uploadVideoFile, type VideoInput } from "../application/video-use-cases.js";
import { uploadPhoto } from "../application/photo-use-cases.js";
import { FakeTripMembers } from "./fake-trip-members.js";

export const TRIP_ID = "30000000-0000-4000-8000-000000000001";
export const OTHER_TRIP_ID = "30000000-0000-4000-8000-000000000002";
export const STOP_ID = "50000000-0000-4000-8000-000000000001";
export const OTHER_STOP_ID = "50000000-0000-4000-8000-000000000002";
export const NOW = new Date("2026-12-20T12:00:00.000Z");

const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02];
/** SOI, APP1 `Exif\0\0` y SOS: lo que deja una cámara (con o sin GPS). */
export const JPEG_EXIF_HEAD = [
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02,
];

/** Un JPEG sin metadatos de `size` bytes; `fill` cambia los bytes de la imagen. */
export function jpegOf(size: number, fill = 0): ArrayBuffer {
  const bytes = new Uint8Array(size).fill(fill);
  bytes.set(JPEG_HEAD);
  return bytes.buffer;
}

export const exifJpeg = (): ArrayBuffer => new Uint8Array([...JPEG_EXIF_HEAD, 1, 2, 3]).buffer;

/**
 * Un viaje de 8 días con dos paradas y una persona de cada rol (Ana organiza, Tom viaja, Sol solo
 * gastos, Vera solo ve), y otro viaje con su parada. Todo en memoria.
 */
export function setupMedios() {
  const members = new FakeTripMembers();
  const ana = members.add(TRIP_ID, "Ana", "organizer");
  const tom = members.add(TRIP_ID, "Tom", "traveler");
  const sol = members.add(TRIP_ID, "Sol", "spender");
  const vera = members.add(TRIP_ID, "Vera", "viewer");
  const zed = members.add(OTHER_TRIP_ID, "Zed", "organizer");
  members.setPlan(TRIP_ID, { startDate: "2027-03-10", endDate: "2027-03-17", stopIds: [STOP_ID] });
  members.setPlan(OTHER_TRIP_ID, {
    startDate: "2027-05-01",
    endDate: "2027-05-03",
    stopIds: [OTHER_STOP_ID],
  });
  const repo = new InMemoryPhotoRepository();
  const videos = new InMemoryVideoRepository();
  const memories = new InMemoryMemoryRepository();
  const planMedia = new InMemoryPlanMediaRepository();
  const reports: unknown[] = [];
  const storage = new InMemoryFileStorage();
  const clock = { now: NOW.getTime() };
  let ids = 0;
  const deps: MediosDeps = {
    repo,
    videos,
    memories,
    planMedia,
    members,
    storage,
    errorReporter: { capture: (error) => void reports.push(error) },
    newId: () => `40000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date(clock.now),
  };
  return {
    deps,
    members,
    repo,
    videos,
    memories,
    planMedia,
    reports,
    storage,
    clock,
    ana,
    tom,
    sol,
    vera,
    zed,
  };
}

let photoIds = 0;
/** Ids de foto distintos en cada llamada, como los que elige la app. */
export const newPhotoId = () => `01900000-0000-7000-8000-${String(++photoIds).padStart(12, "0")}`;

export function photoInput(overrides: Partial<PhotoInput> = {}): PhotoInput {
  return {
    id: newPhotoId(),
    takenAt: "2027-03-11T09:15",
    dayNumber: 2,
    stopId: STOP_ID,
    memoryId: null,
    width: 2048,
    height: 1536,
    ...overrides,
  };
}

export const files = (fill = 0) => ({ image: jpegOf(4096, fill), thumb: jpegOf(512, fill) });

let videoIds = 0;
export const newVideoId = () => `01900000-0000-7000-8e00-${String(++videoIds).padStart(12, "0")}`;

export function videoInput(overrides: Partial<VideoInput> = {}): VideoInput {
  return {
    id: newVideoId(),
    memoryId: null,
    takenAt: "2027-03-11T09:15",
    dayNumber: 2,
    stopId: STOP_ID,
    width: 1280,
    height: 720,
    ...overrides,
  };
}

/** Sube una foto (con su recuerdo si lo lleva) y devuelve la vista. */
export async function storePhoto(
  deps: MediosDeps,
  profileId: string,
  input: PhotoInput = photoInput(),
  tripId = TRIP_ID,
) {
  return uploadPhoto(deps, profileId, tripId, input, files());
}

/** Un MP4 (o MOV) de mentira y su portada; `posterFill` cambia los bytes de la portada. */
export const videoFiles = (options: FakeVideoOptions = {}, posterFill = 0) => {
  const bytes = fakeVideo(options);
  return {
    video: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    poster: jpegOf(512, posterFill),
  };
};

/** Los dos pasos de una subida de vídeo; devuelve la vista final, los ficheros y la entrada. */
export async function storeVideo(
  deps: MediosDeps,
  profileId: string,
  options: FakeVideoOptions = {},
  input: VideoInput = videoInput(),
  tripId = TRIP_ID,
) {
  const files = videoFiles(options);
  await createVideo(deps, profileId, tripId, input, files.poster);
  const view = await uploadVideoFile(deps, profileId, tripId, input.id, files.video);
  return { view, files, input };
}
