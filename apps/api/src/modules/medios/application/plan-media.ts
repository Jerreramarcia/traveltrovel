import { PHOTO_MAX_BYTES, THUMB_MAX_BYTES } from "@app/contracts";
import { DomainError, inspectJpegMetadata } from "@app/shared";
import {
  planMediaKeys,
  planPrefix,
  planVersionPrefix,
  type PlanMedia,
  type PlanMediaKind,
  type PlanPeople,
} from "../domain/plan-media.js";
import type { PlacedBy } from "../domain/photo.js";
import { parseByteRange } from "../domain/video.js";
import { privateMemories } from "./memory-access.js";
import type { MediosDeps } from "./photo-use-cases.js";
import { warnIfStorageHigh } from "./storage-warning.js";
import { memberRole } from "./trip-members.js";

/**
 * Un medio del viaje tal como lo ve `planes` al elegir lo que se publica. Solo hay fotos y vídeos
 * listos (un vídeo pendiente no es elegible). `visibleToProfile` es `false` si es de un recuerdo
 * `private` ajeno: se puede decir que está, pero no copiarlo.
 */
export type TripMediaForPlan = {
  id: string;
  kind: PlanMediaKind;
  stopId: string | null;
  width: number;
  height: number;
  /** Solo los vídeos. */
  durationSeconds: number | null;
  size: number;
  storageKey: string;
  thumbOrPosterKey: string;
  visibleToProfile: boolean;
};

/** Puerto de `medios` para `planes`: qué fotos y vídeos del viaje se pueden elegir. */
export interface TripMediaSource {
  /**
   * Los medios del viaje con esos ids; los que no existen (o son vídeos pendientes) no salen.
   * 404 si `profileId` no es miembro activo del viaje.
   */
  getForPlan(profileId: string, tripId: string, mediaIds: string[]): Promise<TripMediaForPlan[]>;
  /**
   * Fecha, día y cómo se colocó cada foto de ese viaje, para las pruebas de «Plan probado» que ve la
   * revisora (no es del viaje: no se pide que sea miembro). Los ids que no son fotos de ese viaje
   * no salen. Nunca da coordenadas: no se guardan.
   */
  photoEvidence(
    tripId: string,
    photoIds: string[],
  ): Promise<
    { id: string; takenAt: string | null; dayNumber: number | null; placedBy: PlacedBy | null }[]
  >;
}

export type CopyFromTripInput = {
  planId: string;
  version: number;
  tripId: string;
  items: {
    mediaId: string;
    /** Parada del plan a la que va (no tiene por qué ser la del viaje). */
    stopId: string | null;
    position: number;
    people?: PlanPeople;
  }[];
};

export type CopyFromPlanInput = {
  planId: string;
  fromVersion: number;
  toVersion: number;
  items: {
    /** Medio de `fromVersion`. */
    mediaId: string;
    /** Parada de `toVersion` a la que va. */
    stopId: string | null;
    position: number;
    people: PlanPeople;
  }[];
};

export type PutBlurredPhotoInput = {
  /**
   * Id elegido por el cliente. Repetir con lo mismo (plan, versión, parada, datos y bytes) devuelve
   * lo guardado sin escribir nada; con otra cosa, 409 `ID_CONFLICT`. Sin él, uno nuevo.
   */
  id?: string;
  planId: string;
  version: number;
  stopId: string | null;
  position: number;
  width: number;
  height: number;
  /** Foto del viaje de la que sale (la difuminada), si la hay. */
  sourceMediaId?: string | null;
  blurredFrom?: string | null;
  people?: PlanPeople;
  /** Foto y miniatura de una foto nueva (la difuminada). */
  files: { image: ArrayBuffer; thumb: ArrayBuffer };
};

export type PlanMediaFile =
  | {
      kind: "file";
      body: ReadableStream;
      contentType: string;
      /** Tamaño del fichero entero. */
      size: number;
      /** El trozo servido (206), o `null` si es entero (200). */
      range: { offset: number; length: number } | null;
    }
  | { kind: "unsatisfiable"; size: number };

/** Puerto de `medios` para `planes`: los ficheros propios de los planes, por versión. */
export interface PlanMediaStore {
  /**
   * Copia en R2 (`FileStorage.copy`, sin leer los vídeos en memoria) los medios del viaje a claves
   * del plan y crea sus filas. Si falta alguno (borrado, vídeo pendiente o de un recuerdo private
   * ajeno) no copia nada y devuelve los que faltan en `missing`. Si algo falla a medias, borra lo
   * copiado y lanza el error: nunca queda nada en R2 sin fila.
   */
  copyFromTrip(
    profileId: string,
    input: CopyFromTripInput,
  ): Promise<{ media: PlanMedia[]; missing: string[] }>;
  /**
   * Copia en R2 medios de una versión del plan a otra (la publicada a la siguiente) y crea sus
   * filas, que conservan de qué foto del viaje salen (`sourceMediaId`) y de cuál son copia
   * difuminada (`blurredFrom`). Un id que no es de `fromVersion` es un error. Si algo falla a
   * medias, borra lo copiado y lanza: nunca queda nada en R2 sin fila.
   */
  copyFromPlan(input: CopyFromPlanInput): Promise<(PlanMedia & { fromId: string })[]>;
  /** Guarda una foto nueva (la difuminada) con los mismos topes y comprobación que las del viaje. */
  putBlurredPhoto(input: PutBlurredPhotoInput): Promise<PlanMedia>;
  /** Los medios de una versión de un plan, por posición. */
  listForPlan(planId: string, version: number): Promise<PlanMedia[]>;
  /** Los medios de cualquier plan que salen de esas fotos o vídeos del viaje (copias y difuminadas). */
  listBySources(sourceMediaIds: string[]): Promise<PlanMedia[]>;
  /**
   * Deja en esa versión solo los medios de `keep` (con su parada, posición y personas nuevas) y
   * borra los demás, filas y ficheros. Los ids que no son de esa versión se ignoran. Devuelve los
   * que quedan, por posición.
   */
  arrange(
    planId: string,
    version: number,
    keep: { mediaId: string; stopId: string | null; position: number; people: PlanPeople }[],
  ): Promise<PlanMedia[]>;
  /** Borra solo esos medios de esa versión (filas y ficheros); los demás ids se ignoran. */
  removeMany(planId: string, version: number, mediaIds: string[]): Promise<void>;
  /** Borra filas y ficheros de una versión. */
  deleteVersion(planId: string, version: number): Promise<void>;
  /** Borra filas y ficheros de todas las versiones de un plan. */
  deletePlan(planId: string): Promise<void>;
  /**
   * El fichero (`main`) o su miniatura o portada (`preview`) de un medio de esa versión del plan, o
   * `null` si no es de ella. Con `rangeHeader`, solo el vídeo (`main`) sirve un trozo. No decide
   * quién puede verlo: eso es de `planes`.
   */
  serve(
    planId: string,
    version: number,
    mediaId: string,
    variant: "main" | "preview",
    rangeHeader?: string,
  ): Promise<PlanMediaFile | null>;
}

const tooLarge = () => new DomainError("FILE_TOO_LARGE", "El fichero es demasiado grande", 413);
const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);
const hasMetadata = () =>
  new DomainError("PHOTO_HAS_METADATA", "La foto lleva metadatos: hay que quitarlos antes", 422);

type Deps = Pick<
  MediosDeps,
  | "repo"
  | "videos"
  | "memories"
  | "planMedia"
  | "members"
  | "storage"
  | "errorReporter"
  | "newId"
  | "now"
>;

export function createTripMediaSource(deps: Deps): TripMediaSource {
  return {
    async getForPlan(profileId, tripId, mediaIds) {
      await memberRole(deps.members, profileId, tripId);
      const wanted = new Set(mediaIds);
      const [photos, videos, { hidden }] = await Promise.all([
        deps.repo.listAllInTrip(tripId),
        deps.videos.listByTrip(tripId),
        privateMemories(deps, tripId, profileId),
      ]);
      const visible = (memoryId: string | null) => memoryId === null || !hidden.has(memoryId);
      const out: TripMediaForPlan[] = [];
      for (const p of photos) {
        if (!wanted.has(p.id)) continue;
        out.push({
          id: p.id,
          kind: "photo",
          stopId: p.stopId,
          width: p.width,
          height: p.height,
          durationSeconds: null,
          size: p.size,
          storageKey: p.storageKey,
          thumbOrPosterKey: p.thumbKey,
          visibleToProfile: visible(p.memoryId),
        });
      }
      for (const v of videos) {
        if (!wanted.has(v.id) || !v.ready || v.storageKey === null) continue;
        out.push({
          id: v.id,
          kind: "video",
          stopId: v.stopId,
          width: v.width,
          height: v.height,
          durationSeconds: v.durationSeconds,
          size: v.size,
          storageKey: v.storageKey,
          thumbOrPosterKey: v.posterKey,
          visibleToProfile: visible(v.memoryId),
        });
      }
      return out;
    },

    async photoEvidence(tripId, photoIds) {
      if (photoIds.length === 0) return [];
      const wanted = new Set(photoIds);
      return (await deps.repo.listAllInTrip(tripId))
        .filter((p) => wanted.has(p.id))
        .map((p) => ({
          id: p.id,
          takenAt: p.takenAt,
          dayNumber: p.dayNumber,
          placedBy: p.placedBy ?? null,
        }));
    },
  };
}

export function createPlanMediaStore(deps: Deps): PlanMediaStore {
  const source = createTripMediaSource(deps);
  /** Borra las claves sin que un fallo tape el error original. */
  const discard = async (keys: string[]) => {
    for (const key of keys) await deps.storage.delete(key).catch(() => undefined);
  };
  /** ¿Lo guardado en `key` son justo estos bytes? */
  const storedEquals = async (key: string, bytes: ArrayBuffer) => {
    const stored = await deps.storage.get(key);
    if (!stored) return false;
    const got = new Uint8Array(await new Response(stored.body).arrayBuffer());
    const sent = new Uint8Array(bytes);
    return got.length === sent.length && got.every((byte, i) => byte === sent[i]);
  };
  /**
   * Una foto con un id que ya existe: si es la misma (plan, versión, parada, medidas, de qué sale
   * y bytes) es un reintento y devuelve lo guardado; si no, 409 `ID_CONFLICT`.
   */
  const replayOrConflict = async (existing: PlanMedia, input: PutBlurredPhotoInput) => {
    const same =
      existing.kind === "photo" &&
      existing.planId === input.planId &&
      existing.version === input.version &&
      existing.stopId === input.stopId &&
      existing.width === input.width &&
      existing.height === input.height &&
      existing.blurredFrom === (input.blurredFrom ?? null) &&
      existing.sourceMediaId === (input.sourceMediaId ?? null) &&
      existing.size === input.files.image.byteLength &&
      (await storedEquals(existing.storageKey, input.files.image)) &&
      (await storedEquals(existing.thumbOrPosterKey, input.files.thumb));
    if (!same) throw idConflict();
    return existing;
  };

  return {
    async copyFromTrip(profileId, input) {
      const found = await source.getForPlan(
        profileId,
        input.tripId,
        input.items.map((i) => i.mediaId),
      );
      const usable = new Map(found.filter((m) => m.visibleToProfile).map((m) => [m.id, m]));
      const missing = [...new Set(input.items.map((i) => i.mediaId))].filter(
        (id) => !usable.has(id),
      );
      if (missing.length > 0) return { media: [], missing };

      const now = deps.now();
      const rows: PlanMedia[] = input.items.map((item) => {
        const from = usable.get(item.mediaId) as TripMediaForPlan;
        const id = deps.newId();
        return {
          id,
          planId: input.planId,
          version: input.version,
          stopId: item.stopId,
          kind: from.kind,
          ...planMediaKeys(input.planId, input.version, id, from.kind),
          width: from.width,
          height: from.height,
          durationSeconds: from.durationSeconds,
          size: from.size,
          position: item.position,
          sourceMediaId: from.id,
          blurredFrom: null,
          people: item.people ?? "none",
          createdAt: now,
        };
      });
      const attempted: string[] = [];
      try {
        for (const row of rows) {
          const from = usable.get(row.sourceMediaId as string) as TripMediaForPlan;
          // R2 copia por dentro: un vídeo de 50 MB no pasa por la memoria del Worker.
          attempted.push(row.storageKey);
          await deps.storage.copy(from.storageKey, row.storageKey);
          attempted.push(row.thumbOrPosterKey);
          await deps.storage.copy(from.thumbOrPosterKey, row.thumbOrPosterKey);
        }
        await deps.planMedia.insertMany(rows);
      } catch (error) {
        await discard(attempted);
        // Una fila sin su fichero en R2 cuenta como un medio que falta, no como un fallo.
        const gone: string[] = [];
        for (const item of usable.values()) {
          const names = [item.storageKey, item.thumbOrPosterKey];
          for (const key of names) {
            if (!(await deps.storage.get(key, { offset: 0, length: 1 }))) {
              gone.push(item.id);
              break;
            }
          }
        }
        if (gone.length > 0) return { media: [], missing: gone };
        throw error;
      }
      await warnIfStorageHigh(deps);
      return { media: rows, missing: [] };
    },

    async copyFromPlan(input) {
      if (input.items.length === 0) return [];
      const from = new Map(
        (await deps.planMedia.listForPlan(input.planId, input.fromVersion)).map((m) => [m.id, m]),
      );
      const now = deps.now();
      const rows = input.items.map((item) => {
        const source = from.get(item.mediaId);
        if (!source) throw new Error("El medio no es de la versión que se copia");
        const id = deps.newId();
        const row: PlanMedia = {
          ...source,
          id,
          version: input.toVersion,
          stopId: item.stopId,
          ...planMediaKeys(input.planId, input.toVersion, id, source.kind),
          position: item.position,
          people: item.people,
          createdAt: now,
        };
        return { row, source };
      });
      // Como al copiar del viaje: R2 copia por dentro y, si algo falla, se borra lo copiado (con
      // los reintentos y la lista de pendientes de `storage`).
      const attempted: string[] = [];
      try {
        for (const { row, source } of rows) {
          attempted.push(row.storageKey);
          await deps.storage.copy(source.storageKey, row.storageKey);
          attempted.push(row.thumbOrPosterKey);
          await deps.storage.copy(source.thumbOrPosterKey, row.thumbOrPosterKey);
        }
        await deps.planMedia.insertMany(rows.map(({ row }) => row));
      } catch (error) {
        await discard(attempted);
        throw error;
      }
      await warnIfStorageHigh(deps);
      return rows.map(({ row, source }) => ({ ...row, fromId: source.id }));
    },

    async putBlurredPhoto(input) {
      const { image, thumb } = input.files;
      if (image.byteLength > PHOTO_MAX_BYTES || thumb.byteLength > THUMB_MAX_BYTES) {
        throw tooLarge();
      }
      for (const bytes of [image, thumb]) {
        if (inspectJpegMetadata(new Uint8Array(bytes)) !== "none") throw hasMetadata();
      }
      // Un reintento con el mismo id: lo guardado si es lo mismo, 409 si no. Antes de escribir:
      // las claves salen del id y se pisaría lo guardado.
      const existing = input.id === undefined ? null : await deps.planMedia.find(input.id);
      if (existing) return replayOrConflict(existing, input);
      const id = input.id ?? deps.newId();
      const row: PlanMedia = {
        id,
        planId: input.planId,
        version: input.version,
        stopId: input.stopId,
        kind: "photo",
        ...planMediaKeys(input.planId, input.version, id, "photo"),
        width: input.width,
        height: input.height,
        durationSeconds: null,
        size: image.byteLength,
        position: input.position,
        sourceMediaId: input.sourceMediaId ?? null,
        blurredFrom: input.blurredFrom ?? null,
        people: input.people ?? "blurred",
        createdAt: deps.now(),
      };
      try {
        await deps.storage.put(row.storageKey, image, {
          contentType: "image/jpeg",
          size: image.byteLength,
        });
        await deps.storage.put(row.thumbOrPosterKey, thumb, {
          contentType: "image/jpeg",
          size: thumb.byteLength,
        });
        await deps.planMedia.insertMany([row]);
      } catch (error) {
        // Otra petición con el mismo id llegó antes: sus ficheros están en esas claves.
        const winner = input.id === undefined ? null : await deps.planMedia.find(input.id);
        if (winner) return replayOrConflict(winner, input);
        await discard([row.storageKey, row.thumbOrPosterKey]);
        throw error;
      }
      await warnIfStorageHigh(deps);
      return row;
    },

    listForPlan: (planId, version) => deps.planMedia.listForPlan(planId, version),

    listBySources: (sourceMediaIds) => deps.planMedia.listBySources(sourceMediaIds),

    async arrange(planId, version, keep) {
      const current = await deps.planMedia.listForPlan(planId, version);
      const wanted = new Map(keep.map((k) => [k.mediaId, k]));
      const dropped = current.filter((m) => !wanted.has(m.id));
      // Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca.
      await deps.planMedia.deleteMany(dropped.map((m) => m.id));
      for (const m of dropped) await discard([m.storageKey, m.thumbOrPosterKey]);
      const placements = current
        .filter((m) => wanted.has(m.id))
        .map((m) => {
          const k = wanted.get(m.id) as (typeof keep)[number];
          return { id: m.id, stopId: k.stopId, position: k.position, people: k.people };
        });
      await deps.planMedia.updatePlacement(placements);
      return deps.planMedia.listForPlan(planId, version);
    },

    async removeMany(planId, version, mediaIds) {
      const wanted = new Set(mediaIds);
      const rows = (await deps.planMedia.listForPlan(planId, version)).filter((m) =>
        wanted.has(m.id),
      );
      await deps.planMedia.deleteMany(rows.map((m) => m.id));
      for (const m of rows) await discard([m.storageKey, m.thumbOrPosterKey]);
    },

    async deleteVersion(planId, version) {
      // Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca.
      await deps.planMedia.deleteVersion(planId, version);
      await deps.storage.deletePrefix(planVersionPrefix(planId, version));
    },

    async deletePlan(planId) {
      await deps.planMedia.deletePlan(planId);
      await deps.storage.deletePrefix(planPrefix(planId));
    },

    async serve(planId, version, mediaId, variant, rangeHeader) {
      const item = await deps.planMedia.find(mediaId);
      if (!item || item.planId !== planId || item.version !== version) return null;
      if (variant === "preview") {
        const stored = await deps.storage.get(item.thumbOrPosterKey);
        if (!stored) return null;
        return {
          kind: "file",
          body: stored.body,
          contentType: stored.contentType,
          size: stored.size,
          range: null,
        };
      }
      const wanted =
        item.kind === "video"
          ? parseByteRange(rangeHeader, item.size)
          : ({ kind: "full" } as const);
      if (wanted.kind === "unsatisfiable") return { kind: "unsatisfiable", size: item.size };
      const stored = await deps.storage.get(
        item.storageKey,
        wanted.kind === "range" ? { offset: wanted.offset, length: wanted.length } : undefined,
      );
      if (!stored) return null;
      return {
        kind: "file",
        body: stored.body,
        contentType: stored.contentType,
        size: stored.size,
        range:
          wanted.kind === "range"
            ? (stored.range ?? { offset: wanted.offset, length: wanted.length })
            : null,
      };
    },
  };
}
