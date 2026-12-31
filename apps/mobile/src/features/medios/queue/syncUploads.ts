import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { File } from "expo-file-system";
import type { ApiResult } from "../../../lib/apiResult";
import { i18n } from "../../../lib/i18n";
import { sessionStore } from "../../../lib/session";
import { getNetwork } from "../../sinconexion";
import { putFile } from "../../../lib/uploadFile";
import { createVideoRecord, updatePhoto, updateVideo, uploadPhoto, videoFilePath } from "../api";
import { createMemory } from "../memories";
import { videoUploadTimeoutMs } from "../stopMedia";
import { photosKey } from "../usePhotos";
import {
  claimNextUpload,
  failUpload,
  finishUpload,
  listUploads,
  setUploadProgress,
  setWaitUntil,
  type UploadEntry,
  type UploadTarget,
  updateUpload,
  waitingUntil,
} from "./uploadQueue";

// Envío de la cola de subidas: en orden, de una en una, y un recuerdo antes que sus medios. Cada
// subida lleva el id que eligió el móvil: si se repite (la respuesta se perdió o la app se cerró a
// mitad), el servidor responde con lo que ya tiene y no se duplica nada.

/**
 * Fallos pasajeros del servidor (5xx, 408) seguidos que aguanta una subida antes de darla por
 * fallida: una subida nunca bloquea la cola para siempre. Sin red y el 429 no cuentan. Además
 * tienen que abarcar `TRANSIENT_WINDOW_MS` desde el primero: con la app abierta, reenganches
 * seguidos no los agotan en unos segundos.
 */
export const MAX_UPLOAD_FAILURES = 5;
/** Lo que suman las esperas entre los 5 intentos (5 + 10 + 20 + 40 s). */
export const TRANSIENT_WINDOW_MS = 75_000;
/** Plazo máximo para recargar las consultas: una recarga lenta no retiene la cola. */
const REFRESH_TIMEOUT_MS = 10_000;
/** Espera antes de reintentar solo tras un fallo pasajero: 5, 10, 20, 40… hasta un minuto. */
const retryWait = (failures: number) => Math.min(60, 5 * 2 ** (failures - 1));
/** Espera tras un 429 sin `Retry-After`: el periodo del límite de la API. */
export const RATE_LIMIT_WAIT_S = 60;

export type SyncUploadsOptions = {
  /** Para recargar lo que cambia al terminar cada subida (álbum, vídeos, diario, borrador). */
  queryClient?: QueryClient;
  /** Se consulta antes de cada envío: si devuelve false, la cola se para. */
  isActive?: () => boolean;
  /** La cola se paró por el límite de subidas: quien la envía la reanuda pasados `seconds`. */
  onRateLimited?: (seconds: number) => void;
  /** La cola se paró por un fallo pasajero: quien la envía vuelve a probar pasados `seconds`. */
  onTransient?: (seconds: number) => void;
};

/** Espera `work`, como mucho `ms`. */
async function atMost(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  try {
    await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

type Outcome =
  | { type: "done" }
  /** Sin red (según NetInfo) o sin sesión: espera al siguiente aviso sin contar como fallo. */
  | { type: "offline" }
  | { type: "rateLimited"; retryAfter: number | undefined }
  /** 408, 5xx o una petición que no llega con red: cuenta como fallo pasajero. */
  | { type: "transient" }
  | { type: "failed"; error: string };

const errorText = (key: string) => i18n.t(`medios.uploads.errors.${key}` as never);

/** El texto para la persona de un rechazo definitivo. */
function failureText(status: number, code: string | undefined): string {
  if (code === "ID_CONFLICT") return errorText("idConflict");
  if (status === 413 || code === "FILE_TOO_LARGE") return errorText("tooLarge");
  if (code === "VIDEO_TOO_LONG") return errorText("tooLong");
  if (code === "TOO_MANY_PHOTOS") return errorText("tooMany");
  if (code === "PHOTO_HAS_METADATA") return errorText("hasMetadata");
  if (status === 415 || code === "UNSUPPORTED_FILE_TYPE") return errorText("unsupported");
  if (status === 403) return errorText("forbidden");
  if (status === 404) return errorText("notFound");
  return errorText("failed");
}

function classify(result: ApiResult<unknown>): Outcome {
  if (result.ok) return { type: "done" };
  const { status, code } = result;
  // Sin respuesta con NetInfo diciendo que hay red (plazo, servidor que no contesta): cuenta como
  // un fallo del servidor, o una subida que nunca llega taparía la cola para siempre.
  if (status === 0) return getNetwork().online ? { type: "transient" } : { type: "offline" };
  if (status === 401) return { type: "offline" };
  if (status === 429) return { type: "rateLimited", retryAfter: result.retryAfter };
  if (status === 408 || status >= 500) return { type: "transient" };
  return { type: "failed", error: failureText(status, code) };
}

const exists = (uri: string | null) => {
  try {
    return uri !== null && new File(uri).exists;
  } catch {
    return false;
  }
};

/**
 * Manda una subida y, si su recuerdo cambió de sitio antes o mientras subía, la mueve después. Si
 * el movimiento no sale, la entrada sigue en la cola y se repite entera. `refresh` recarga las
 * consultas antes de que la entrada se dé por hecha: así lo subido no desaparece de la parada ni
 * del álbum mientras tanto.
 */
async function send(
  profileId: string,
  entry: UploadEntry,
  refresh: () => Promise<void>,
): Promise<Outcome> {
  const outcome = await upload(profileId, entry);
  const { target } = entry;
  if (target.kind !== "tripPhoto" && target.kind !== "tripVideo") {
    if (outcome.type === "done") await refresh();
    return outcome;
  }
  // Con `from`, un conflicto es que un intento anterior llegó y ya se movió: falta comprobarlo.
  const stored =
    outcome.type === "done" ||
    (entry.from !== undefined &&
      outcome.type === "failed" &&
      outcome.error === errorText("idConflict"));
  if (!stored) return outcome;
  let at = entry.from ?? { dayNumber: target.dayNumber, stopId: target.stopId };
  for (;;) {
    // Antes de mirar dónde está: un cambio de sitio hecho durante la recarga también se mueve.
    await refresh();
    const current = (await listUploads(profileId)).find((item) => item.id === entry.id)?.target;
    if (current?.kind !== "tripPhoto" && current?.kind !== "tripVideo") return { type: "done" };
    const to = { dayNumber: current.dayNumber, stopId: current.stopId };
    if (to.dayNumber === at.dayNumber && to.stopId === at.stopId) return { type: "done" };
    const update = current.kind === "tripPhoto" ? updatePhoto : updateVideo;
    const moved = await update(current.tripId, entry.id, to);
    if (!moved.ok) return classify(moved);
    at = to;
  }
}

/** Sube lo de una entrada a la API y dice qué pasó. */
async function upload(profileId: string, entry: UploadEntry): Promise<Outcome> {
  // Se sube con el sitio con el que se encoló (ver `from`).
  const target =
    entry.from === undefined ? entry.target : ({ ...entry.target, ...entry.from } as UploadTarget);
  // La cola trabaja con su copia: si falta, la subida no puede hacerse nunca.
  const files = target.kind === "memory" ? [] : [entry.fileUri, entry.thumbUri];
  if (!files.every(exists)) return { type: "failed", error: errorText("missingFile") };
  const fileUri = entry.fileUri ?? "";
  const thumbUri = entry.thumbUri ?? "";
  switch (target.kind) {
    case "memory": {
      const { tripId, memoryId, input } = target;
      return classify(await createMemory(tripId, { id: memoryId, ...input }));
    }
    case "tripPhoto": {
      const { tripId, photoId, takenAt, dayNumber, stopId, memoryId, width, height } = target;
      const { placedBy } = target;
      return classify(
        await uploadPhoto(tripId, {
          id: photoId,
          takenAt,
          dayNumber,
          stopId,
          ...(memoryId === null ? {} : { memoryId }),
          ...(placedBy === undefined ? {} : { placedBy }),
          width,
          height,
          image: fileUri,
          thumb: thumbUri,
        }),
      );
    }
    case "tripVideo": {
      const { tripId, videoId } = target;
      const created = await createVideoRecord(tripId, {
        id: videoId,
        dayNumber: target.dayNumber,
        stopId: target.stopId,
        memoryId: target.memoryId,
        durationSeconds: target.durationSeconds,
        width: target.width,
        height: target.height,
        poster: target.posterUri,
      });
      if (!created.ok) return classify(created);
      // El servidor ya lo tiene entero (un intento anterior llegó): no se vuelve a mandar.
      if (created.data.ready) return { type: "done" };
      const stored = await putFile(
        videoFilePath(tripId, videoId),
        fileUri,
        fileUri.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4",
        videoUploadTimeoutMs(new File(fileUri).size),
        (fraction) => {
          setUploadProgress(profileId, entry.id, fraction);
        },
      );
      // `ID_CONFLICT`: el fichero ya llegó en un intento anterior.
      if (!stored.ok && stored.code === "ID_CONFLICT") return { type: "done" };
      return classify(stored);
    }
  }
}

/** Lo que se recarga cuando termina una subida. */
function keysOf(entry: UploadEntry): QueryKey[] {
  const { target } = entry;
  switch (target.kind) {
    // El diario, los vídeos y lo de cada parada cuelgan de la clave del álbum.
    case "memory":
    case "tripPhoto":
    case "tripVideo":
      return [photosKey(target.tripId)];
  }
}

/** Envía una subida ya marcada como `uploading`. Devuelve si la cola sigue. */
async function deliver(
  profileId: string,
  entry: UploadEntry,
  { queryClient, onRateLimited, onTransient }: SyncUploadsOptions,
): Promise<"next" | "stop"> {
  const outcome = await send(profileId, entry, async () => {
    if (queryClient === undefined) return;
    await atMost(
      Promise.all(keysOf(entry).map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
      REFRESH_TIMEOUT_MS,
    );
  });
  switch (outcome.type) {
    case "done":
      await finishUpload(profileId, entry.id);
      return "next";
    case "offline":
      await updateUpload(profileId, entry.id, { status: "queued", progress: 0 });
      return "stop";
    case "rateLimited": {
      // El límite se aplica antes de subir nada: no cuenta como fallo.
      const seconds = outcome.retryAfter ?? RATE_LIMIT_WAIT_S;
      await updateUpload(profileId, entry.id, { status: "queued", progress: 0 });
      await setWaitUntil(profileId, Date.now() + seconds * 1000);
      onRateLimited?.(seconds);
      return "stop";
    }
    case "transient": {
      const failures = entry.failures + 1;
      const firstFailedAt = entry.firstFailedAt ?? Date.now();
      if (failures >= MAX_UPLOAD_FAILURES && Date.now() - firstFailedAt >= TRANSIENT_WINDOW_MS) {
        await failUpload(
          profileId,
          entry.id,
          { error: errorText("server"), failures },
          errorText("memoryFailed"),
        );
        return "next";
      }
      await updateUpload(profileId, entry.id, {
        status: "queued",
        progress: 0,
        failures,
        firstFailedAt,
      });
      onTransient?.(retryWait(failures));
      return "stop";
    }
    case "failed":
      await failUpload(profileId, entry.id, { error: outcome.error }, errorText("memoryFailed"));
      return "next";
  }
}

async function run(profileId: string, options: SyncUploadsOptions): Promise<void> {
  for (;;) {
    if (options.isActive?.() === false) return;
    // Nunca se envía la cola de una cuenta con la sesión de otra.
    const session = await sessionStore.load();
    if (session?.user.id !== profileId) return;
    const entry = await claimNextUpload(profileId);
    if (entry === null) break;
    let next: "next" | "stop" | undefined;
    try {
      next = await deliver(profileId, entry, options);
    } finally {
      // Algo falló a mitad (p. ej. el almacén): nunca se queda «subiendo».
      if (next === undefined) {
        await updateUpload(profileId, entry.id, { status: "queued", progress: 0 }).catch(
          () => undefined,
        );
      }
    }
    if (next === "stop") return;
  }
  // La cola espera por un 429 de antes (p. ej. guardado al cerrar la app): se reanuda a su hora.
  const until = await waitingUntil(profileId);
  if (until !== null && until > Date.now()) {
    options.onRateLimited?.(Math.ceil((until - Date.now()) / 1000));
  }
}

const runs = new Map<string, Promise<void>>();

/**
 * Envía la cola de subidas de una cuenta: en orden y de una en una, el recuerdo antes que sus
 * medios. Sin red (o sin sesión) para y deja lo que falta; un 408, un 5xx o una petición que no llega
 * con red para y lo cuenta (y avisa con `onTransient` de cuándo volver a probar), y con
 * `MAX_UPLOAD_FAILURES` seguidos la da por fallida y sigue; un 429 guarda hasta cuándo esperar y
 * avisa con `onRateLimited`; un rechazo definitivo la deja fallada con su motivo y sigue. Lo que
 * termina borra sus copias y recarga sus consultas. Dos llamadas seguidas se encadenan: nunca se
 * sube lo mismo dos veces a la vez.
 */
export function syncUploads(profileId: string, options: SyncUploadsOptions = {}): Promise<void> {
  const previous = runs.get(profileId) ?? Promise.resolve();
  const next = previous.then(async () => {
    try {
      await run(profileId, options);
    } catch {
      // El almacén falló: la cola sigue guardada y se reintenta en el siguiente aviso.
    }
  });
  runs.set(profileId, next);
  void next.then(() => {
    if (runs.get(profileId) === next) runs.delete(profileId);
  });
  return next;
}

// Un solo temporizador para toda la app: un 429 nunca deja dos reanudaciones.
let resume: ReturnType<typeof setTimeout> | undefined;

/** Quita la reanudación programada (al desmontar la raíz, al cerrar sesión o sin red). */
export function cancelUploadsResume(): void {
  clearTimeout(resume);
  resume = undefined;
}

/** Programa volver a enviar la cola pasados `seconds`. Sustituye a la anterior. */
export function scheduleUploadsResume(
  profileId: string,
  queryClient: QueryClient,
  seconds: number,
  isActive?: () => boolean,
): void {
  cancelUploadsResume();
  resume = setTimeout(() => {
    resume = undefined;
    void startUploadsSync(profileId, queryClient, isActive);
  }, seconds * 1000);
}

/** Envía la cola de la cuenta; si topa con el límite o con un fallo pasajero, programa su reanudación. */
export function startUploadsSync(
  profileId: string,
  queryClient: QueryClient,
  isActive?: () => boolean,
): Promise<void> {
  const resumeIn = (seconds: number) => {
    if (isActive?.() === false) return;
    scheduleUploadsResume(profileId, queryClient, seconds, isActive);
  };
  return syncUploads(profileId, {
    queryClient,
    ...(isActive === undefined ? {} : { isActive }),
    onRateLimited: resumeIn,
    onTransient: resumeIn,
  });
}
