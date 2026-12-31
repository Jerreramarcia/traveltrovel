import {
  createMemoryRoute,
  deleteMemoryRoute,
  deletePhotoRoute,
  deleteVideoRoute,
  getDiaryRoute,
  listStopMediaRoute,
  updateMemoryRoute,
  type DiaryEntry as DiaryEntryResponse,
  type Memory as MemoryResponse,
  getPhotoImageRoute,
  getPhotoThumbRoute,
  getVideoPosterRoute,
  getVideoRoute,
  putVideoRoute,
  listPhotosRoute,
  listVideosRoute,
  PHOTO_MAX_BYTES,
  THUMB_MAX_BYTES,
  updatePhotoRoute,
  updateVideoRoute,
  uploadPhotoRoute,
  uploadVideoRoute,
  VIDEO_MAX_BYTES,
  type Photo as PhotoResponse,
  type Video as VideoResponse,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { FileStorage } from "../../../platform/file-storage.js";
import type { ErrorReporter, Logger } from "../../../platform/observability.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import {
  rawBodyLimit,
  readRawUpload,
  readUpload,
  uploadBodyLimit,
} from "../../../platform/upload.js";
import { currentProfile } from "../../perfil/index.js";
import {
  handleAccountDeleted,
  type AccountDeletedEvent,
  type MediosCleanup,
  type TripDeletedEvent,
} from "../application/cleanup.js";
import { registerPhotoExport } from "../application/export.js";
import { listDiary, mediaByStop, type DiaryEntryView } from "../application/diary-use-cases.js";
import type { MemoryRepository } from "../application/memory-repository.js";
import {
  createMemory,
  deleteMemory,
  updateMemory,
  type MemoryView,
} from "../application/memory-use-cases.js";
import type { PhotoRepository } from "../application/photo-repository.js";
import type { PlanMediaRepository } from "../application/plan-media-repository.js";
import {
  deletePhoto,
  getPhotoFile,
  listPhotos,
  updatePhoto,
  uploadPhoto,
  type MediosDeps,
  type PhotoView,
} from "../application/photo-use-cases.js";
import type { TripMembers } from "../application/trip-members.js";
import type { VideoRepository } from "../application/video-repository.js";
import {
  deleteVideo,
  getVideoFile,
  createVideo,
  uploadVideoFile,
  listVideos,
  updateVideo,
  type VideoView,
} from "../application/video-use-cases.js";

/**
 * Límites de `medios`, por perfil. Deben escalar (`scaledLimit`) a un binding de
 * `RATE_LIMIT_BINDINGS`: 30 por 60 s ya existe.
 * - `photoUploadPerProfile`: subir fotos y vídeos (la app sube de una en una y espera si se pasa).
 * - `photoEditPerProfile`: recolocar y borrar fotos y vídeos (comparten el cupo).
 */
export const MEDIOS_RATE_POLICIES = {
  photoUploadPerProfile: { limit: 30, windowSeconds: 60 },
  photoEditPerProfile: { limit: 30, windowSeconds: 60 },
} as const;

export type MediosRoutesDeps = {
  repo: PhotoRepository;
  videos: VideoRepository;
  memories: MemoryRepository;
  planMedia: PlanMediaRepository;
  /** Personas y plan del viaje (lo implementa `app.ts` sobre `grupo` y `viajes`). */
  members: TripMembers;
  storage: FileStorage;
  /** Borrado de las fotos de un viaje (filas y prefijo de ficheros). */
  cleanup: MediosCleanup;
  events: EventBus;
  /** Aquí registra `medios` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Para los fallos de los suscriptores, que nunca se propagan. */
  logger: Pick<Logger, "error">;
  /** Para el aviso de espacio (Sentry y registros). */
  errorReporter: ErrorReporter;
  rateLimiter: RateLimiter;
  newId(): string;
  now(): Date;
};

/** Los ficheros no cambian nunca (cada foto tiene su id): la app los guarda para siempre. */
const FILE_CACHE_CONTROL = "private, max-age=31536000, immutable";

/** La foto grande y la miniatura van en la misma petición. */
const UPLOAD_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES;

const videoOf = (v: VideoView): VideoResponse => ({ ...v, createdAt: v.createdAt.toISOString() });

const photoOf = (p: PhotoView): PhotoResponse => ({ ...p, createdAt: p.createdAt.toISOString() });

const memoryOf = (m: MemoryView): MemoryResponse => ({
  ...m,
  createdAt: m.createdAt.toISOString(),
});

const entryOf = (e: DiaryEntryView): DiaryEntryResponse => ({
  memory: e.memory && memoryOf(e.memory),
  author: e.author,
  media: e.media.map((m) =>
    m.kind === "photo"
      ? { kind: "photo" as const, photo: photoOf(m.photo) }
      : { kind: "video" as const, video: videoOf(m.video) },
  ),
  dayNumber: e.dayNumber,
  stopId: e.stopId,
  at: e.at.toISOString(),
});

/**
 * Las rutas de `medios`. Van detrás de `registerViajesRoutes`: su middleware de `/v1/viajes/*`
 * ya deja la sesión y el perfil.
 */
export function registerMediosRoutes(app: OpenAPIHono, deps: MediosRoutesDeps): void {
  const useCaseDeps: MediosDeps = {
    repo: deps.repo,
    videos: deps.videos,
    memories: deps.memories,
    planMedia: deps.planMedia,
    members: deps.members,
    storage: deps.storage,
    errorReporter: deps.errorReporter,
    newId: () => deps.newId(),
    now: () => deps.now(),
  };

  registerPhotoExport(deps.dataExport, {
    repo: deps.repo,
    videos: deps.videos,
    memories: deps.memories,
  });

  // El bus es síncrono y un error convertiría en un 500 una escritura ya confirmada.
  const safely = <E extends TripDeletedEvent | AccountDeletedEvent>(
    type: E["type"],
    handle: (e: E) => Promise<void>,
  ) => {
    deps.events.subscribe<E>(type, async (event) => {
      try {
        await handle(event);
      } catch (error) {
        deps.logger.error(`medios: ${type} handler failed`, {
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    });
  };
  safely<TripDeletedEvent>("viajes.TripDeleted", (e) => deps.cleanup.deleteTripData(e.tripId));
  safely<AccountDeletedEvent>("identidad.AccountDeleted", (e) =>
    handleAccountDeleted(
      {
        repo: deps.repo,
        videos: deps.videos,
        memories: deps.memories,
        storage: deps.storage,
      },
      e,
    ),
  );

  const allow = async (key: string, policy: { limit: number; windowSeconds: number }) => {
    const { allowed } = await deps.rateLimiter.hit(key, policy.limit, policy.windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  };
  const allowEdit = (profileId: string) =>
    allow(`medios:editar:${profileId}`, MEDIOS_RATE_POLICIES.photoEditPerProfile);

  app.openapi(listPhotosRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { limit, cursor } = c.req.valid("query");
    const page = await listPhotos(useCaseDeps, currentProfile(c).id, tripId, {
      limit,
      ...(cursor === undefined ? {} : { cursor }),
    });
    return c.json({ photos: page.photos.map(photoOf), nextCursor: page.nextCursor }, 200);
  });

  // El tope del cuerpo va delante de todo: se corta antes de leerlo.
  app.openapi(
    { ...uploadPhotoRoute, middleware: [uploadBodyLimit(UPLOAD_MAX_BYTES)] },
    async (c) => {
      const { tripId } = c.req.valid("param");
      const profileId = currentProfile(c).id;
      await allow(`medios:subir:${profileId}`, MEDIOS_RATE_POLICIES.photoUploadPerProfile);
      const form = c.req.valid("form");
      const read = (field: string, maxBytes: number) =>
        readUpload(c, {
          field,
          maxBytes,
          types: ["image/jpeg"],
          bodyMaxBytes: UPLOAD_MAX_BYTES,
        });
      const photo = await uploadPhoto(
        useCaseDeps,
        profileId,
        tripId,
        {
          id: form.id,
          takenAt: form.takenAt ?? null,
          dayNumber: form.dayNumber ?? null,
          stopId: form.stopId ?? null,
          memoryId: form.memoryId ?? null,
          width: form.width,
          height: form.height,
          placedBy: form.placedBy ?? null,
        },
        async () => ({
          image: (await read("image", PHOTO_MAX_BYTES)).bytes,
          thumb: (await read("thumb", THUMB_MAX_BYTES)).bytes,
        }),
      );
      return c.json(photoOf(photo), 201);
    },
  );

  const headersOf = (file: { id: string; size: number }) => ({
    "Content-Type": "image/jpeg",
    "Content-Length": String(file.size),
    "Cache-Control": FILE_CACHE_CONTROL,
    ETag: `"${file.id}"`,
    // Siempre un JPEG ya comprobado: el cliente no debe adivinar otro tipo. Se ve en la app.
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  });
  app.openapi(getPhotoImageRoute, async (c) => {
    const { tripId, photoId } = c.req.valid("param");
    const file = await getPhotoFile(useCaseDeps, currentProfile(c).id, tripId, photoId, "image");
    return c.body(file.body, 200, headersOf(file));
  });
  app.openapi(getPhotoThumbRoute, async (c) => {
    const { tripId, photoId } = c.req.valid("param");
    const file = await getPhotoFile(useCaseDeps, currentProfile(c).id, tripId, photoId, "thumb");
    return c.body(file.body, 200, headersOf(file));
  });

  app.openapi(updatePhotoRoute, async (c) => {
    const { tripId, photoId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    const photo = await updatePhoto(useCaseDeps, profileId, tripId, photoId, c.req.valid("json"));
    return c.json(photoOf(photo), 200);
  });

  app.openapi(deletePhotoRoute, async (c) => {
    const { tripId, photoId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    await deletePhoto(useCaseDeps, profileId, tripId, photoId);
    return c.body(null, 204);
  });

  // --- Vídeos ---------------------------------------------------------------------------------

  // Paso 1: metadatos y portada. Es lo que cuenta para el límite de subidas.
  app.openapi(
    { ...uploadVideoRoute, middleware: [uploadBodyLimit(THUMB_MAX_BYTES)] },
    async (c) => {
      const { tripId } = c.req.valid("param");
      const profileId = currentProfile(c).id;
      await allow(`medios:subir:${profileId}`, MEDIOS_RATE_POLICIES.photoUploadPerProfile);
      const form = c.req.valid("form");
      const video = await createVideo(
        useCaseDeps,
        profileId,
        tripId,
        {
          id: form.id,
          memoryId: form.memoryId ?? null,
          takenAt: form.takenAt ?? null,
          dayNumber: form.dayNumber ?? null,
          stopId: form.stopId ?? null,
          width: form.width,
          height: form.height,
        },
        async () =>
          (
            await readUpload(c, {
              field: "poster",
              maxBytes: THUMB_MAX_BYTES,
              types: ["image/jpeg"],
            })
          ).bytes,
      );
      return c.json(videoOf(video), 201);
    },
  );

  // Paso 2: el vídeo tal cual en el cuerpo. El tope va delante de todo y se lee una sola vez.
  app.openapi({ ...putVideoRoute, middleware: [rawBodyLimit(VIDEO_MAX_BYTES)] }, async (c) => {
    const { tripId, videoId } = c.req.valid("param");
    const video = await uploadVideoFile(
      useCaseDeps,
      currentProfile(c).id,
      tripId,
      videoId,
      async () =>
        (
          await readRawUpload(c, {
            maxBytes: VIDEO_MAX_BYTES,
            types: ["video/mp4", "video/quicktime"],
          })
        ).bytes,
    );
    return c.json(videoOf(video), 200);
  });

  const videoHeaders = (
    contentType: string,
    length: number,
    etag: string,
  ): Record<string, string> => ({
    "Content-Type": contentType,
    "Content-Length": String(length),
    "Cache-Control": FILE_CACHE_CONTROL,
    ETag: `"${etag}"`,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  });
  app.openapi(listVideosRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const query = c.req.valid("query");
    const page = await listVideos(useCaseDeps, currentProfile(c).id, tripId, {
      limit: query.limit,
      ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
    });
    return c.json({ videos: page.videos.map(videoOf), nextCursor: page.nextCursor }, 200);
  });

  app.openapi(updateVideoRoute, async (c) => {
    const { tripId, videoId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    const video = await updateVideo(useCaseDeps, profileId, tripId, videoId, c.req.valid("json"));
    return c.json(videoOf(video), 200);
  });

  app.openapi(getVideoRoute, async (c) => {
    const { tripId, videoId } = c.req.valid("param");
    const file = await getVideoFile(
      useCaseDeps,
      currentProfile(c).id,
      tripId,
      videoId,
      "video",
      c.req.header("range"),
    );
    if (file.kind === "unsatisfiable") {
      return c.json({ error: { code: "INVALID_REQUEST", message: "Rango no satisfacible" } }, 416, {
        "Content-Range": `bytes */${String(file.size)}`,
      });
    }
    const headers = {
      ...videoHeaders(file.contentType, file.range?.length ?? file.size, file.id),
      "Accept-Ranges": "bytes",
    };
    if (!file.range) return c.body(file.body, 200, headers);
    const { offset, length } = file.range;
    return c.body(file.body, 206, {
      ...headers,
      "Content-Range": `bytes ${String(offset)}-${String(offset + length - 1)}/${String(file.size)}`,
    });
  });
  app.openapi(getVideoPosterRoute, async (c) => {
    const { tripId, videoId } = c.req.valid("param");
    const file = await getVideoFile(useCaseDeps, currentProfile(c).id, tripId, videoId, "poster");
    if (file.kind !== "file") throw new DomainError("NOT_FOUND", "No encontrado", 404);
    return c.body(file.body, 200, videoHeaders("image/jpeg", file.size, `${file.id}-poster`));
  });

  app.openapi(deleteVideoRoute, async (c) => {
    const { tripId, videoId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    await deleteVideo(useCaseDeps, profileId, tripId, videoId);
    return c.body(null, 204);
  });

  // --- Recuerdos y diario ---------------------------------------------------------------------

  app.openapi(createMemoryRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    const memory = await createMemory(useCaseDeps, profileId, tripId, c.req.valid("json"));
    return c.json(memoryOf(memory), 201);
  });

  app.openapi(updateMemoryRoute, async (c) => {
    const { tripId, memoryId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    const memory = await updateMemory(
      useCaseDeps,
      profileId,
      tripId,
      memoryId,
      c.req.valid("json"),
    );
    return c.json(memoryOf(memory), 200);
  });

  app.openapi(deleteMemoryRoute, async (c) => {
    const { tripId, memoryId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowEdit(profileId);
    await deleteMemory(useCaseDeps, profileId, tripId, memoryId);
    return c.body(null, 204);
  });

  app.openapi(getDiaryRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { dayNumber, cursor } = c.req.valid("query");
    const page = await listDiary(useCaseDeps, currentProfile(c).id, tripId, {
      ...(dayNumber === undefined ? {} : { dayNumber }),
      ...(cursor === undefined ? {} : { cursor }),
    });
    return c.json({ entries: page.entries.map(entryOf), nextCursor: page.nextCursor }, 200);
  });

  app.openapi(listStopMediaRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { stops } = await mediaByStop(useCaseDeps, currentProfile(c).id, tripId);
    return c.json(
      {
        stops: stops.map((s) => ({
          stopId: s.stopId,
          photos: s.photos.map(photoOf),
          videos: s.videos.map(videoOf),
        })),
      },
      200,
    );
  });
}
