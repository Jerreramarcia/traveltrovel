import { Directory, File, Paths } from "expo-file-system";
import { addAccountDataCleaner, kvStore } from "../../sinconexion";
import type { MemoryInput } from "../memories";
import type { PlacedBy } from "../placePhoto";

// Cola de subidas de fotos, vídeos y recuerdos, una por cuenta: `uploads.<profileId>.v1` en el
// almacén clave-valor del móvil (SQLite), con una copia de cada fichero en
// `uploads/<profileId>/` de la carpeta de documentos de la app. Sobrevive a cerrar la app y se
// envía en orden (`syncUploads`). Lo de la galería puede borrarse o moverse: la cola solo trabaja
// con su copia. Nunca se registra lo que lleva (notas, rutas, datos de las fotos).

export type UploadTarget =
  | { kind: "memory"; tripId: string; memoryId: string; input: MemoryInput }
  | {
      kind: "tripPhoto";
      tripId: string;
      photoId: string;
      dayNumber: number | null;
      stopId: string | null;
      memoryId: string | null;
      takenAt: string | null;
      /** Cómo se colocó. Falta en lo encolado antes de la 6b: se sube sin él. */
      placedBy?: PlacedBy;
      width: number;
      height: number;
      /** Añadida al publicar ese plan: cuenta también entre las subidas de su borrador. */
      planId?: string;
    }
  | {
      kind: "tripVideo";
      tripId: string;
      videoId: string;
      dayNumber: number | null;
      stopId: string | null;
      memoryId: string | null;
      durationSeconds: number;
      /** Medidas del vídeo: el paso 1 de la API las pide. */
      width: number;
      height: number;
      posterUri: string;
      planId?: string;
    };

/** Día y parada de un medio. */
export type UploadPlacement = { dayNumber: number | null; stopId: string | null };

export type UploadEntry = {
  /** = photoId | videoId | mediaId | memoryId, elegido por el móvil (UUID v7). */
  id: string;
  target: UploadTarget;
  /**
   * El sitio con el que se encoló, si su recuerdo cambió de sitio después. Se sube con él (repetir
   * una subida tiene que ser idéntico o el servidor la rechaza) y luego se mueve al de `target`.
   */
  from?: UploadPlacement;
  /** Copia en `uploads/<profileId>/`; null en "memory" (y al terminar, ya borrada). */
  fileUri: string | null;
  /** Miniatura de la foto o portada del vídeo, también copiada. */
  thumbUri: string | null;
  status: "queued" | "uploading" | "done" | "failed";
  /** De 0 a 1. */
  progress: number;
  /** Texto para la persona. */
  error?: string;
  /** Fallos pasajeros del servidor seguidos (sin red no cuenta). */
  failures: number;
  /** Cuándo fue el primero de esos fallos (ms): la subida se da por fallada pasados 75 s. */
  firstFailedAt?: number;
  queuedAt: string;
  /**
   * Hecha y añadida al publicar un plan, ya de otra sesión o de otra tanda: sigue en la cola hasta
   * que se responda o se quite, pero ya no cuenta entre las del viaje.
   */
  held?: true;
};

/** Lo que se encola: el destino y los ficheros del móvil que se copian a la carpeta de la cola. */
export type NewUpload = {
  target: UploadTarget;
  /** Fichero que se sube (foto o vídeo); null en "memory". */
  file: string | null;
  /** Miniatura de una foto. La portada de un vídeo va en `target.posterUri`. */
  thumb: string | null;
};

/** A quién mira una pantalla: un viaje o el borrador de un plan. */
export type UploadScope = { tripId: string } | { planId: string };

export type UploadsState = {
  entries: UploadEntry[];
  /** Tras un 429, la cola no envía nada hasta este instante (ms). */
  waitUntil: number | null;
};

export const uploadsKey = (profileId: string) => `uploads.${profileId}.v1`;

/** Carpeta de las copias de una cuenta. */
export const uploadsDir = (profileId: string) =>
  new Directory(Paths.document, "uploads", profileId);

const EMPTY: UploadsState = { entries: [], waitUntil: null };
const memory = new Map<string, UploadsState>();
const listeners = new Set<() => void>();
const enqueuedListeners = new Set<(profileId: string) => void>();
let chain: Promise<unknown> = Promise.resolve();

/** Una operación cada vez: leer, cambiar y guardar no se mezclan con otra. */
function locked<T>(run: () => Promise<T>): Promise<T> {
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

const STATUSES = new Set(["queued", "uploading", "done", "failed"]);

function parse(raw: string | null): UploadsState {
  if (raw === null) return EMPTY;
  try {
    const value = JSON.parse(raw) as Partial<UploadsState>;
    if (!Array.isArray(value.entries)) return EMPTY;
    const entries = value.entries
      .filter((entry) => STATUSES.has(entry.status))
      // Lo ya subido se enseñó en la sesión anterior: al volver a abrir no cuenta, y su
      // miniatura se borra. Lo de un plan se queda: aún no se ha dicho si se publica.
      .filter((entry) => {
        if (entry.status !== "done" || planOf(entry.target) !== undefined) return true;
        discardFiles(entry);
        return false;
      })
      // Lo que se subía cuando se cerró la app vuelve a la cola con su id: puede haber llegado, y
      // el servidor responde al reintento con lo guardado.
      .map((entry) =>
        entry.status === "uploading"
          ? { ...entry, status: "queued" as const, progress: 0 }
          : entry.status === "done"
            ? { ...entry, held: true as const }
            : entry,
      );
    return {
      entries,
      waitUntil: typeof value.waitUntil === "number" ? value.waitUntil : null,
    };
  } catch {
    // Contenido corrupto: se trata como una cola vacía.
    return EMPTY;
  }
}

async function load(profileId: string): Promise<UploadsState> {
  const cached = memory.get(profileId);
  if (cached !== undefined) return cached;
  const stored = parse(await kvStore.getItem(uploadsKey(profileId)));
  memory.set(profileId, stored);
  // Quien pintaba sin la cola (aún no leída) vuelve a pintar con ella.
  notify();
  return stored;
}

/** Primero el disco: si no se puede guardar, la memoria sigue igual que lo guardado. */
async function save(profileId: string, stored: UploadsState): Promise<void> {
  await kvStore.setItem(uploadsKey(profileId), JSON.stringify(stored));
  memory.set(profileId, stored);
  notify();
}

/** Cambia la cola de una cuenta (`change` devuelve lo nuevo, o null si no cambia). */
function edit(
  profileId: string,
  change: (stored: UploadsState) => UploadsState | null,
): Promise<void> {
  return locked(async () => {
    const next = change(await load(profileId));
    if (next !== null) await save(profileId, next);
  });
}

/** Borra un fichero de la cola si está. Nunca lanza. */
function discard(uri: string | null): void {
  if (uri === null) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Si no se puede borrar ahora, se va con la carpeta de la cuenta.
  }
}

/** Borra las copias de una entrada (fichero, miniatura y portada). */
export function discardFiles(entry: UploadEntry): void {
  discard(entry.fileUri);
  discard(entry.thumbUri);
  if (entry.target.kind === "tripVideo" && entry.target.posterUri !== entry.thumbUri) {
    discard(entry.target.posterUri);
  }
}

/** Id de la entrada de un destino: el que eligió el móvil. */
export function targetId(target: UploadTarget): string {
  switch (target.kind) {
    case "memory":
      return target.memoryId;
    case "tripPhoto":
      return target.photoId;
    case "tripVideo":
      return target.videoId;
  }
}

/** El recuerdo del que depende un medio, o null. */
export const memoryOf = (target: UploadTarget): string | null =>
  target.kind === "tripPhoto" || target.kind === "tripVideo" ? target.memoryId : null;

export const tripOf = (target: UploadTarget): string => target.tripId;

/** El plan al que se está añadiendo, si lo hay. */
const planOf = (target: UploadTarget): string | undefined =>
  target.kind === "memory" ? undefined : target.planId;

/**
 * Lo que se enseña de la cola: un recuerdo con fotos o vídeos en ella no cuenta aparte de ellos;
 * uno sin medios (solo la nota), sí.
 */
export function visibleUploads(entries: UploadEntry[]): UploadEntry[] {
  const withMedia = new Set(entries.map((entry) => memoryOf(entry.target)));
  return entries.filter((entry) => entry.target.kind !== "memory" || !withMedia.has(entry.id));
}

export const inScope = (entry: UploadEntry, scope: UploadScope): boolean =>
  "tripId" in scope
    ? tripOf(entry.target) === scope.tripId && !entry.held
    : planOf(entry.target) === scope.planId;

/** La extensión del fichero (`.jpg`, `.mov`…), o `.jpg` si no tiene una razonable. */
function extensionOf(uri: string): string {
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(uri.split(/[?#]/)[0] ?? "");
  return match?.[1] === undefined ? ".jpg" : `.${match[1].toLowerCase()}`;
}

/** Copia `source` a la carpeta de la cuenta como `name`. Devuelve la dirección de la copia. */
async function copyInto(dir: Directory, source: string, name: string): Promise<string> {
  const copy = new File(dir, name);
  // Un intento anterior a medias (p. ej. la app se cerró copiando) deja la copia: se rehace.
  if (copy.exists) copy.delete();
  await new File(source).copy(copy);
  return copy.uri;
}

/** Copia los ficheros de una subida y devuelve su entrada. Lanza si alguno no se pudo copiar. */
async function prepare(
  dir: Directory,
  item: NewUpload,
  made: string[],
  queuedAt: string,
): Promise<UploadEntry> {
  const id = targetId(item.target);
  let target = item.target;
  let fileUri: string | null = null;
  let thumbUri: string | null = null;
  if (item.file !== null) {
    fileUri = await copyInto(dir, item.file, `${id}${extensionOf(item.file)}`);
    made.push(fileUri);
  }
  if (target.kind === "tripVideo") {
    thumbUri = await copyInto(dir, target.posterUri, `${id}-poster.jpg`);
    made.push(thumbUri);
    target = { ...target, posterUri: thumbUri };
  } else if (item.thumb !== null) {
    thumbUri = await copyInto(dir, item.thumb, `${id}-thumb.jpg`);
    made.push(thumbUri);
  }
  return { id, target, fileUri, thumbUri, status: "queued", progress: 0, failures: 0, queuedAt };
}

/**
 * Encola subidas: copia cada fichero a la carpeta de la cuenta y después guarda las entradas, en
 * orden. Lo ya encolado con el mismo id no se duplica. Si un fichero no se puede copiar (p. ej.
 * ya no está), no se guarda nada del lote, se borra lo copiado y lanza.
 */
export async function enqueueUploads(profileId: string, items: NewUpload[]): Promise<void> {
  if (items.length === 0) return;
  const dir = uploadsDir(profileId);
  const made: string[] = [];
  const queuedAt = new Date().toISOString();
  const entries: UploadEntry[] = [];
  const known = new Set((await listUploads(profileId)).map((entry) => entry.id));
  try {
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    for (const item of items) {
      if (known.has(targetId(item.target))) continue;
      entries.push(await prepare(dir, item, made, queuedAt));
    }
  } catch (error) {
    made.forEach(discard);
    throw error;
  }
  let dropped: UploadEntry[] = [];
  await edit(profileId, (stored) => {
    const ids = new Set(stored.entries.map((entry) => entry.id));
    const added = entries.filter((entry) => !ids.has(entry.id));
    if (added.length === 0) return null;
    // Una tanda nueva en un viaje sin nada pendiente empieza su cuenta de cero: sus
    // hechas se sueltan.
    const scopes = new Set(added.map((entry) => entry.target.tripId));
    for (const entry of stored.entries) {
      if (entry.status !== "done") scopes.delete(entry.target.tripId);
    }
    const old = stored.entries.filter((entry) => scopes.has(entry.target.tripId));
    dropped = old.filter((entry) => planOf(entry.target) === undefined);
    const kept = stored.entries
      .filter((entry) => !dropped.includes(entry))
      .map((entry) => (old.includes(entry) ? { ...entry, held: true as const } : entry));
    return { ...stored, entries: [...kept, ...added] };
  });
  dropped.forEach(discardFiles);
  enqueued(profileId);
}

/** Las subidas de una cuenta, en orden de llegada. */
export async function listUploads(profileId: string): Promise<UploadEntry[]> {
  return await locked(async () => (await load(profileId)).entries);
}

/** Lo que ya se leyó de la cola de una cuenta (sin esperar al disco), o undefined. */
export function peekUploads(profileId: string): UploadsState | undefined {
  return memory.get(profileId);
}

/** Hasta cuándo espera la cola por el límite de subidas (ms), o null. */
export async function waitingUntil(profileId: string): Promise<number | null> {
  return await locked(async () => (await load(profileId)).waitUntil);
}

/** Avisa de cada cambio en cualquier cola. Devuelve la baja. */
export function subscribeUploads(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Avisa cuando hay algo nuevo que subir en una cola (se encoló o se reintentó): quien la envía
 * (`UploadsSync`) arranca sin esperar a otro aviso. Devuelve la baja.
 */
export function subscribeEnqueued(listener: (profileId: string) => void): () => void {
  enqueuedListeners.add(listener);
  return () => {
    enqueuedListeners.delete(listener);
  };
}

function enqueued(profileId: string): void {
  enqueuedListeners.forEach((listener) => {
    listener(profileId);
  });
}

/** Cambia una entrada por su id (si ya no está, no hace nada). */
export function updateUpload(
  profileId: string,
  id: string,
  patch: Partial<Omit<UploadEntry, "id" | "target">>,
): Promise<void> {
  return edit(profileId, (stored) =>
    stored.entries.some((entry) => entry.id === id)
      ? {
          ...stored,
          entries: stored.entries.map((entry) =>
            entry.id === id ? { ...entry, ...patch } : entry,
          ),
        }
      : null,
  );
}

/**
 * El avance de una subida en marcha: solo en memoria (guardarlo a cada paso sería escribir en el
 * disco sin parar); al volver a abrir la app empieza de cero.
 */
export function setUploadProgress(profileId: string, id: string, progress: number): void {
  const stored = memory.get(profileId);
  const current = stored?.entries.find((entry) => entry.id === id);
  if (stored === undefined || current === undefined || current.status !== "uploading") return;
  memory.set(profileId, {
    ...stored,
    entries: stored.entries.map((entry) => (entry.id === id ? { ...entry, progress } : entry)),
  });
  notify();
}

/**
 * Marca una entrada como hecha y borra la copia de lo subido. La miniatura (o portada) se queda
 * mientras la entrada siga en la cola.
 */
export function finishUpload(profileId: string, id: string): Promise<void> {
  let finished: UploadEntry | undefined;
  return edit(profileId, (stored) => {
    finished = stored.entries.find((entry) => entry.id === id);
    if (finished === undefined) return null;
    const done: UploadEntry = {
      ...finished,
      status: "done",
      progress: 1,
      fileUri: null,
      failures: 0,
    };
    delete done.error;
    return { ...stored, entries: stored.entries.map((entry) => (entry.id === id ? done : entry)) };
  }).then(() => {
    if (finished !== undefined) discard(finished.fileUri);
  });
}

/**
 * Da una subida por fallada con su motivo. Si es un recuerdo, sus medios sin subir fallan con él
 * (`memoryError`): sin el recuerdo no tienen dónde ir, y esperarían para siempre.
 */
export function failUpload(
  profileId: string,
  id: string,
  patch: { error: string; failures?: number },
  memoryError: string,
): Promise<void> {
  return edit(profileId, (stored) => {
    const failed = stored.entries.find((entry) => entry.id === id);
    if (failed === undefined) return null;
    const isMemory = failed.target.kind === "memory";
    return {
      ...stored,
      entries: stored.entries.map((entry) => {
        if (entry.id === id) return { ...entry, ...patch, status: "failed", progress: 0 };
        if (isMemory && memoryOf(entry.target) === id && entry.status === "queued") {
          return { ...entry, status: "failed", progress: 0, error: memoryError };
        }
        return entry;
      }),
    };
  });
}

/** Cambia la nota de un recuerdo que sigue en la cola (aún no está en el servidor). */
export function editQueuedMemory(
  profileId: string,
  id: string,
  note: string | null,
): Promise<void> {
  return edit(profileId, (stored) => {
    const found = stored.entries.find((entry) => entry.id === id);
    if (found?.target.kind !== "memory") return null;
    const target = { ...found.target, input: { ...found.target.input, note } };
    return {
      ...stored,
      entries: stored.entries.map((entry) => (entry.id === id ? { ...entry, target } : entry)),
    };
  });
}

/** Devuelve una subida fallida a la cola, sin su error ni sus fallos. */
export async function retryUpload(profileId: string, id: string): Promise<void> {
  await edit(profileId, (stored) => {
    const target = stored.entries.find((entry) => entry.id === id && entry.status === "failed");
    if (target === undefined) return null;
    // Un recuerdo y sus medios van juntos: reintentar uno de los dos, si el recuerdo falló,
    // vuelve a poner en cola el recuerdo y sus medios fallados.
    const parent = memoryOf(target.target) ?? (target.target.kind === "memory" ? id : null);
    const memoryFailed =
      parent !== null &&
      stored.entries.some((entry) => entry.id === parent && entry.status === "failed");
    const retried = (entry: UploadEntry) =>
      entry.id === id ||
      (memoryFailed &&
        entry.status === "failed" &&
        (entry.id === parent || memoryOf(entry.target) === parent));
    return {
      ...stored,
      entries: stored.entries.map((entry) => {
        if (!retried(entry)) return entry;
        const next: UploadEntry = { ...entry, status: "queued", progress: 0, failures: 0 };
        delete next.error;
        delete next.firstFailedAt;
        return next;
      }),
    };
  });
  enqueued(profileId);
}

/**
 * El recuerdo ha cambiado de sitio: lo suyo que aún no ha subido va al nuevo. Devuelve lo que ya
 * se subió, que hay que mover en el servidor.
 */
export async function moveMemoryUploads(
  profileId: string,
  memoryId: string,
  to: UploadPlacement,
): Promise<{ kind: "photo" | "video"; id: string }[]> {
  const done: { kind: "photo" | "video"; id: string }[] = [];
  await edit(profileId, (stored) => {
    const entries = stored.entries.map((entry) => {
      const { target } = entry;
      if (target.kind !== "tripPhoto" && target.kind !== "tripVideo") return entry;
      if (target.memoryId !== memoryId) return entry;
      if (entry.status === "done") {
        done.push({ kind: target.kind === "tripPhoto" ? "photo" : "video", id: entry.id });
        return entry;
      }
      return {
        ...entry,
        from: entry.from ?? { dayNumber: target.dayNumber, stopId: target.stopId },
        target: { ...target, dayNumber: to.dayNumber, stopId: to.stopId },
      };
    });
    const changed = entries.some((entry, index) => entry !== stored.entries[index]);
    return changed ? { ...stored, entries } : null;
  });
  return done;
}

/** Quita las entradas que cumplen `match` y borra sus copias. */
function removeWhere(profileId: string, match: (entry: UploadEntry) => boolean): Promise<void> {
  let removed: UploadEntry[] = [];
  return edit(profileId, (stored) => {
    removed = stored.entries.filter(match);
    if (removed.length === 0) return null;
    return { ...stored, entries: stored.entries.filter((entry) => !match(entry)) };
  }).then(() => {
    removed.forEach(discardFiles);
  });
}

/**
 * Quita una subida y borra su copia. Un recuerdo se lleva sus medios: sin él no tienen dónde ir.
 * Si se estaba enviando, lo que llegue después ya no cambia nada.
 */
export function removeUpload(profileId: string, id: string): Promise<void> {
  return removeWhere(profileId, (entry) => entry.id === id || memoryOf(entry.target) === id);
}

/** Quita todas las subidas de un viaje y borra sus copias (lo retenido para un plan, no). */
export function cancelAll(profileId: string, tripId: string): Promise<void> {
  // Lo ya subido para un plan se queda: falta decir si se publica.
  return removeWhere(
    profileId,
    (entry) =>
      inScope(entry, { tripId }) &&
      !(entry.status === "done" && planOf(entry.target) !== undefined),
  );
}

/** Tras un 429: hasta cuándo esperar (ms), o null para seguir. */
export function setWaitUntil(profileId: string, waitUntil: number | null): Promise<void> {
  return edit(profileId, (stored) =>
    stored.waitUntil === waitUntil ? null : { ...stored, waitUntil },
  );
}

/**
 * La siguiente subida que enviar, ya marcada como `uploading`: la primera en cola cuyo recuerdo (si
 * lo tiene y está en la cola) ya se subió. Null si no queda nada o si la cola espera por el límite
 * de subidas.
 */
export function claimNextUpload(profileId: string): Promise<UploadEntry | null> {
  return locked(async () => {
    let stored = await load(profileId);
    if (stored.waitUntil !== null) {
      if (stored.waitUntil > Date.now()) return null;
      stored = { ...stored, waitUntil: null };
    }
    const pendingMemories = new Set(
      stored.entries
        .filter((entry) => entry.target.kind === "memory" && entry.status !== "done")
        .map((entry) => entry.id),
    );
    const next = stored.entries.find((entry) => {
      if (entry.status !== "queued") return false;
      const memoryId = memoryOf(entry.target);
      return memoryId === null || !pendingMemories.has(memoryId);
    });
    if (next === undefined) {
      if (stored !== memory.get(profileId)) await save(profileId, stored);
      return null;
    }
    const claimed: UploadEntry = { ...next, status: "uploading", progress: 0 };
    await save(profileId, {
      ...stored,
      entries: stored.entries.map((entry) => (entry === next ? claimed : entry)),
    });
    return claimed;
  });
}

/** Borra la cola de una cuenta (del almacén, de la memoria) y la carpeta de sus copias. */
export function clearUploads(profileId: string): Promise<void> {
  return locked(async () => {
    memory.delete(profileId);
    notify();
    await kvStore.removeItem(uploadsKey(profileId));
    try {
      const dir = uploadsDir(profileId);
      if (dir.exists) dir.delete();
    } catch {
      // La carpeta se intenta borrar otra vez en el siguiente cierre de sesión.
    }
  });
}

/** Solo maqueta: una cola de ejemplo en memoria, sin ficheros ni almacén. */
export function seedUploads(profileId: string, state: UploadsState): void {
  memory.set(profileId, state);
  notify();
}

/** Solo tests: olvida lo leído, como si la app se cerrara y se volviera a abrir. */
export function forgetUploadsMemory(): void {
  memory.clear();
  notify();
}

/**
 * Al cerrar la sesión: si la cerró la persona, la cola y sus copias se borran; si caducó, se
 * quedan hasta que entre la misma cuenta (nada se pierde por volver a entrar).
 */
export async function uploadsCleaner(
  profileId: string,
  reason: "signOut" | "expired",
): Promise<void> {
  if (reason === "signOut") await clearUploads(profileId);
}

addAccountDataCleaner(uploadsCleaner);
