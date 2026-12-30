import { addDays, KIOTO_DAY1_STOP_IDS, KIOTO_STOP_IDS, TRIP_IDS } from "./fixtures";
import type { Trip } from "./types";

// Álbum de la maqueta: las fotos del boceto en Kioto (12 el primer día, la mayoría en Gion; 19 el
// segundo, la mayoría en Fushimi Inari; 3 sin ubicación). No sirve imágenes (la app pinta el
// degradado del hueco) ni mira roles.

// Forma de `Photo` del contrato (aún no está en el cliente generado: ver `features/medios/api`).
type Photo = {
  id: string;
  tripId: string;
  dayNumber: number | null;
  stopId: string | null;
  takenAt: string | null;
  width: number;
  height: number;
  uploadedBy: { name: string } | null;
  mine: boolean;
  private: boolean;
  createdAt: string;
};

export const MAQUETA_VIDEO_ID = "f4000000-0000-4000-8000-000000000001";

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type MediosDeps = {
  route: (key: string, handler: Handler) => void;
  tripOr404: (id: string | undefined, then: (trip: Trip) => Response) => Response;
  trips: () => Trip[];
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  newId: () => string;
  now: Date;
};

const AUTHORS = [{ name: "Marta R." }, { name: "Ana" }, { name: "Juanma" }] as const;

function fixturePhotos(trip: Trip, now: Date): Photo[] {
  const photos: Photo[] = [];
  const add = (dayNumber: number | null, stopId: string | null, count: number) => {
    for (let i = 0; i < count; i++) {
      const n = photos.length + 1;
      const author = AUTHORS[n % AUTHORS.length] ?? AUTHORS[0];
      const hour = String(9 + (i % 10)).padStart(2, "0");
      photos.push({
        id: `f3000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
        tripId: trip.id,
        dayNumber,
        stopId,
        takenAt: dayNumber === null ? null : `${addDays(trip.startDate, dayNumber - 1)}T${hour}:00`,
        width: n % 3 === 0 ? 1536 : 2048,
        height: n % 3 === 0 ? 2048 : 1536,
        uploadedBy: author,
        mine: author.name === "Juanma",
        private: false,
        createdAt: now.toISOString(),
      });
    }
  };
  const [arashiyama, gion] = KIOTO_DAY1_STOP_IDS;
  const [fushimi, , , kiyomizu] = KIOTO_STOP_IDS;
  add(1, gion, 7);
  add(1, arashiyama, 5);
  add(2, fushimi, 10);
  add(2, kiyomizu, 5);
  add(2, null, 4);
  add(null, null, 3);
  // Una tuya del segundo día es de un recuerdo «Solo tú» (boceto FotosViaje).
  const secret = photos.find((photo) => photo.dayNumber === 2 && photo.mine);
  if (secret !== undefined) secret.private = true;
  // La última, de alguien que ya no tiene cuenta.
  const last = photos[photos.length - 1];
  if (last !== undefined) {
    last.uploadedBy = null;
    last.mine = false;
  }
  return photos;
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

export function registerMedios({
  route,
  tripOr404,
  trips,
  reply,
  fail,
  newId,
  now,
}: MediosDeps): void {
  const photos = new Map<string, Photo[]>();
  const kioto = trips().find((trip) => trip.id === TRIP_IDS.kioto);
  if (kioto !== undefined) photos.set(kioto.id, fixturePhotos(kioto, now));
  const of = (tripId: string) => photos.get(tripId) ?? [];
  const find = (tripId: string, photoId: string | undefined) =>
    of(tripId).find((photo) => photo.id === photoId);

  // Un vídeo de 24 s en Gion (boceto EditarMediaParada).
  type Video = Omit<Photo, "takenAt"> & {
    memoryId: string | null;
    ready: boolean;
    takenAt: string | null;
    durationSeconds: number;
  };
  const videos: Video[] =
    kioto === undefined
      ? []
      : [
          {
            id: MAQUETA_VIDEO_ID,
            tripId: kioto.id,
            memoryId: null,
            ready: true,
            dayNumber: 1,
            stopId: KIOTO_DAY1_STOP_IDS[1],
            // Entre las primeras fotos del día, como en el boceto FotosViaje.
            takenAt: `${addDays(kioto.startDate, 0)}T09:30`,
            durationSeconds: 24,
            width: 1280,
            height: 720,
            uploadedBy: { name: "Ana" },
            mine: false,
            private: false,
            createdAt: now.toISOString(),
          },
        ];
  // Los recuerdos «Solo tú» creados en esta sesión: sus fotos salen marcadas.
  const privateMemories = new Set<string>();
  // El diario del boceto DiarioViaje: un recuerdo tuyo con nota y tres fotos en Gion, el vídeo de
  // Ana y, sueltas, las fotos del segundo día.
  const note = "La sala del fondo, tal como decía Marta.";
  // Lo cambiado y lo borrado en esta sesión del recuerdo de ejemplo.
  let memoryChanges: Record<string, unknown> = {};
  let memoryDeleted = false;
  route("GET /v1/viajes/:tripId/diario", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const gion = KIOTO_DAY1_STOP_IDS[1];
      const day1 = addDays(trip.startDate, 0);
      const at = now.toISOString();
      const mine = of(trip.id)
        .filter((photo) => photo.stopId === gion)
        .slice(0, 3)
        .map((photo) => ({ ...photo, mine: true, takenAt: `${day1}T16:02` }));
      const clips = videos.filter((video) => video.tripId === trip.id);
      const entries =
        mine.length === 0 || memoryDeleted
          ? []
          : [
              {
                memory: {
                  id: "f5000000-0000-4000-8000-000000000001",
                  tripId: trip.id,
                  note,
                  dayNumber: 1,
                  stopId: gion,
                  visibility: "group",
                  author: { name: "Juanma" },
                  mine: true,
                  createdAt: at,
                  ...memoryChanges,
                },
                author: { name: "Juanma" },
                media: mine.map((photo) => ({ kind: "photo", photo })),
                dayNumber: 1,
                stopId: gion,
                at,
              },
              ...clips.map((video) => ({
                memory: null,
                author: video.uploadedBy,
                media: [{ kind: "video", video: { ...video, takenAt: `${day1}T18:40` } }],
                dayNumber: video.dayNumber,
                stopId: video.stopId,
                at,
              })),
              ...of(trip.id)
                .filter((photo) => photo.dayNumber === 2)
                .map((photo) => ({
                  memory: null,
                  author: photo.uploadedBy,
                  media: [{ kind: "photo", photo }],
                  dayNumber: photo.dayNumber,
                  stopId: photo.stopId,
                  at,
                })),
            ];
      return reply(200, { entries, nextCursor: null });
    }),
  );
  route("POST /v1/viajes/:tripId/recuerdos", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const id = text(body["id"]) ?? newId();
      if (body["visibility"] === "private") privateMemories.add(id);
      return reply(201, {
        ...body,
        id,
        tripId: trip.id,
        author: { name: "Juanma" },
        mine: true,
        createdAt: now.toISOString(),
      });
    }),
  );
  route("PATCH /v1/viajes/:tripId/recuerdos/:memoryId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      memoryChanges = { ...memoryChanges, ...body };
      return reply(200, {
        id: params["memoryId"],
        tripId: trip.id,
        note,
        dayNumber: 1,
        stopId: KIOTO_DAY1_STOP_IDS[1],
        visibility: "group",
        author: { name: "Juanma" },
        mine: true,
        createdAt: now.toISOString(),
        ...memoryChanges,
      });
    }),
  );
  route("DELETE /v1/viajes/:tripId/recuerdos/:memoryId", ({ params }) =>
    tripOr404(params["tripId"], () => {
      memoryDeleted = true;
      return reply(204);
    }),
  );
  route("GET /v1/viajes/:tripId/medios-por-parada", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const own = videos.filter((video) => video.tripId === trip.id);
      const ids = new Set(
        [...of(trip.id), ...own].flatMap((one) => (one.stopId === null ? [] : [one.stopId])),
      );
      return reply(200, {
        stops: [...ids].map((stopId) => ({
          stopId,
          photos: of(trip.id).filter((photo) => photo.stopId === stopId),
          videos: own.filter((video) => video.stopId === stopId),
        })),
      });
    }),
  );
  route("GET /v1/viajes/:tripId/videos", ({ params }) =>
    tripOr404(params["tripId"], (trip) =>
      reply(200, {
        videos: videos.filter((video) => video.tripId === trip.id),
        nextCursor: null,
      }),
    ),
  );
  route("PATCH /v1/viajes/:tripId/videos/:videoId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const video = videos.find((v) => v.tripId === trip.id && v.id === params["videoId"]);
      if (video === undefined) return fail(404, "NOT_FOUND");
      video.dayNumber = typeof body["dayNumber"] === "number" ? body["dayNumber"] : null;
      video.stopId = text(body["stopId"]);
      return reply(200, video);
    }),
  );
  route("DELETE /v1/viajes/:tripId/videos/:videoId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const at = videos.findIndex((v) => v.tripId === trip.id && v.id === params["videoId"]);
      if (at === -1) return fail(404, "NOT_FOUND");
      videos.splice(at, 1);
      return reply(204);
    }),
  );
  route("GET /v1/viajes/:tripId/fotos", ({ params }) =>
    tripOr404(params["tripId"], (trip) => reply(200, { photos: of(trip.id), nextCursor: null })),
  );
  // Subida multipart: la maqueta lee los campos de texto y no guarda las imágenes.
  route("POST /v1/viajes/:tripId/fotos", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const id = text(body["id"]) ?? newId();
      const existing = find(trip.id, id);
      if (existing !== undefined) return reply(201, existing);
      const dayNumber = text(body["dayNumber"]);
      const created: Photo = {
        id,
        tripId: trip.id,
        dayNumber: dayNumber === null ? null : Number(dayNumber),
        stopId: text(body["stopId"]),
        takenAt: text(body["takenAt"]),
        width: Number(text(body["width"]) ?? "2048"),
        height: Number(text(body["height"]) ?? "1536"),
        uploadedBy: { name: "Juanma" },
        mine: true,
        private: privateMemories.has(text(body["memoryId"]) ?? ""),
        createdAt: now.toISOString(),
      };
      photos.set(trip.id, [...of(trip.id), created]);
      return reply(201, created);
    }),
  );
  route("PATCH /v1/viajes/:tripId/fotos/:photoId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const photo = find(trip.id, params["photoId"]);
      if (photo === undefined) return fail(404, "NOT_FOUND");
      const updated: Photo = {
        ...photo,
        dayNumber: typeof body["dayNumber"] === "number" ? body["dayNumber"] : null,
        stopId: text(body["stopId"]),
      };
      photos.set(
        trip.id,
        of(trip.id).map((other) => (other.id === photo.id ? updated : other)),
      );
      return reply(200, updated);
    }),
  );
  route("DELETE /v1/viajes/:tripId/fotos/:photoId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      if (find(trip.id, params["photoId"]) === undefined) return fail(404, "NOT_FOUND");
      photos.set(
        trip.id,
        of(trip.id).filter((other) => other.id !== params["photoId"]),
      );
      return reply(204);
    }),
  );
}
