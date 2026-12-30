import { DomainError } from "@app/shared";
import type { Memory } from "../domain/memory.js";
import { memoryVisibleTo } from "../domain/memory.js";
import type { Photo } from "../domain/photo.js";
import type { Video } from "../domain/video.js";
import { toMemoryView, type MemoryView } from "./memory-use-cases.js";
import { toView as toPhotoView, type MediosDeps, type PhotoView } from "./photo-use-cases.js";
import { FORMER_MEMBER, memberRole } from "./trip-members.js";
import { toView as toVideoView, type VideoView } from "./video-use-cases.js";

/** Entradas por página del diario. */
export const DIARY_PAGE_SIZE = 50;

export type DiaryMediaView =
  { kind: "photo"; photo: PhotoView } | { kind: "video"; video: VideoView };

/**
 * Una entrada del diario: un recuerdo con sus fotos o su vídeo, o un medio suelto del álbum (sin
 * recuerdo, `memory: null`, sin nota, de quien lo subió).
 */
export type DiaryEntryView = {
  memory: MemoryView | null;
  author: { name: string } | null;
  media: DiaryMediaView[];
  dayNumber: number | null;
  stopId: string | null;
  at: Date;
};

const invalid = () => new DomainError("INVALID_REQUEST", "Petición no válida", 400);

type Keyed = { key: string; entry: DiaryEntryView };

const compare = (a: Keyed, b: Keyed) =>
  a.entry.at.getTime() - b.entry.at.getTime() || a.key.localeCompare(b.key);

// --- Cursor: la última entrada de la página (instante y clave), opaco para la app. ---

function encodeCursor(k: Keyed): string {
  return btoa(JSON.stringify([k.entry.at.getTime(), k.key]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeCursor(cursor: string): { at: number; key: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(atob(cursor.replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalid();
  const [at, key] = parsed as unknown[];
  if (typeof at !== "number" || !Number.isFinite(at) || typeof key !== "string") throw invalid();
  return { at, key };
}

/** Los medios que ve esta persona: los de un recuerdo `private` ajeno no cuentan. */
async function loadVisible(deps: MediosDeps, profileId: string, tripId: string) {
  const [memories, photos, videos, names] = await Promise.all([
    deps.memories.listByTrip(tripId),
    deps.repo.listAllInTrip(tripId),
    deps.videos.listByTrip(tripId),
    deps.members.namesOf(tripId),
  ]);
  const byId = new Map(memories.map((m) => [m.id, m]));
  const visible = (memoryId: string | null) => {
    if (memoryId === null) return true;
    const memory = byId.get(memoryId);
    return !memory || memoryVisibleTo(memory, profileId);
  };
  return {
    memories: memories.filter((m) => memoryVisibleTo(m, profileId)),
    // Un vídeo pendiente no existe para nadie más que para quien lo sube (y no sale en listas).
    photos: photos.filter((p) => visible(p.memoryId)),
    videos: videos.filter((v) => v.ready && visible(v.memoryId)),
    names,
    privateIds: new Set(memories.filter((m) => m.visibility === "private").map((m) => m.id)),
  };
}

const nameOf = (names: Map<string, string>, profileId: string | null) =>
  profileId === null ? null : { name: names.get(profileId) ?? FORMER_MEMBER };

/**
 * El diario del viaje: recuerdos (con su nota y sus medios) y medios sueltos, por fecha de alta
 * ascendente, de `DIARY_PAGE_SIZE` en `DIARY_PAGE_SIZE`, con filtro opcional por día. Un recuerdo
 * `private` y sus medios solo salen a su autor; un vídeo pendiente no sale nunca.
 */
export async function listDiary(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  options: { dayNumber?: number; cursor?: string },
): Promise<{ entries: DiaryEntryView[]; nextCursor: string | null }> {
  await memberRole(deps.members, profileId, tripId);
  const after = options.cursor === undefined ? null : decodeCursor(options.cursor);
  const { memories, photos, videos, names, privateIds } = await loadVisible(
    deps,
    profileId,
    tripId,
  );

  const mediaOf = (p: Photo | Video): DiaryMediaView =>
    "thumbKey" in p
      ? { kind: "photo", photo: toPhotoView(p, profileId, names, privateIds) }
      : { kind: "video", video: toVideoView(p, profileId, names, privateIds) };
  const memoryIds = new Set(memories.map((m) => m.id));
  const keyed: Keyed[] = [];
  const entryOfMemory = (m: Memory): Keyed => ({
    key: m.id,
    entry: {
      memory: toMemoryView(m, profileId, names),
      author: nameOf(names, m.authorProfileId),
      media: [
        ...photos.filter((p) => p.memoryId === m.id).map(mediaOf),
        ...videos.filter((v) => v.memoryId === m.id).map(mediaOf),
      ],
      dayNumber: m.dayNumber,
      stopId: m.stopId,
      at: m.createdAt,
    },
  });
  for (const m of memories) keyed.push(entryOfMemory(m));
  // Sin recuerdo (o con uno ya borrado): una entrada por medio, sin nota, del grupo.
  for (const item of [
    ...photos.filter((p) => p.memoryId === null || !memoryIds.has(p.memoryId)),
    ...videos.filter((v) => v.memoryId === null || !memoryIds.has(v.memoryId)),
  ]) {
    keyed.push({
      key: item.id,
      entry: {
        memory: null,
        author: nameOf(names, item.uploadedBy),
        media: [mediaOf(item)],
        dayNumber: item.dayNumber,
        stopId: item.stopId,
        at: item.createdAt,
      },
    });
  }

  const wanted = keyed
    .filter((k) => options.dayNumber === undefined || k.entry.dayNumber === options.dayNumber)
    .sort(compare)
    .filter(
      (k) =>
        after === null ||
        k.entry.at.getTime() > after.at ||
        (k.entry.at.getTime() === after.at && k.key.localeCompare(after.key) > 0),
    );
  const page = wanted.slice(0, DIARY_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    entries: page.map((k) => k.entry),
    nextCursor: wanted.length > DIARY_PAGE_SIZE && last ? encodeCursor(last) : null,
  };
}

export type StopMediaView = { stopId: string; photos: PhotoView[]; videos: VideoView[] };

/**
 * Fotos y vídeos del viaje agrupados por parada, en el orden de las paradas del viaje; solo las que
 * tienen medios. Sin lo de recuerdos `private` ajenos, sin vídeos pendientes y sin lo que apunta a
 * una parada que ya no está.
 */
export async function mediaByStop(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
): Promise<{ stops: StopMediaView[] }> {
  await memberRole(deps.members, profileId, tripId);
  const plan = await deps.members.planOf(tripId);
  if (!plan) throw new DomainError("NOT_FOUND", "No encontrado", 404);
  const { photos, videos, names, privateIds } = await loadVisible(deps, profileId, tripId);
  const stops: StopMediaView[] = [];
  for (const stopId of plan.stopIds) {
    const stopPhotos = photos.filter((p) => p.stopId === stopId);
    const stopVideos = videos.filter((v) => v.stopId === stopId);
    if (stopPhotos.length === 0 && stopVideos.length === 0) continue;
    stops.push({
      stopId,
      photos: stopPhotos.map((p) => toPhotoView(p, profileId, names, privateIds)),
      videos: stopVideos.map((v) => toVideoView(v, profileId, names, privateIds)),
    });
  }
  return { stops };
}
