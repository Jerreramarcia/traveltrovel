import { Directory, File, Paths } from "expo-file-system";
import { sessionStore } from "../../lib/session";

// Ficheros guardados en el móvil, por cuenta: `files/<profileId>/<clave>` en la carpeta de
// documentos. Las claves de un viaje empiezan por `trips/<tripId>/` (como en R2), así se borra un
// viaje entero; las miniaturas de un plan guardado, por `plans/<planId>/`. Nada aquí lanza: si algo falla, el fichero no está guardado (`null`).

/** Baja el fichero a `target`. Lanza si no se pudo. */
export type Download = (target: File) => Promise<unknown>;

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;
const safe = (segment: string) => SAFE_SEGMENT.test(segment) && segment !== "." && segment !== "..";

const accountDir = (profileId: string) => new Directory(Paths.document, "files", profileId);
const tripsDir = (profileId: string) => new Directory(accountDir(profileId), "trips");
const plansDir = (profileId: string) => new Directory(accountDir(profileId), "plans");

function fileFor(profileId: string, key: string): File | null {
  const segments = key.split("/");
  if (!safe(profileId) || !segments.every(safe)) return null;
  return new File(accountDir(profileId), ...segments);
}

/** Cada borrado de una cuenta sube su generación: lo que acaba de bajar después no se queda. */
const generations = new Map<string, number>();
const generation = (profileId: string) => generations.get(profileId) ?? 0;
const inFlight = new Map<string, Promise<string | null>>();

async function save(profileId: string, file: File, download: Download): Promise<string | null> {
  const started = generation(profileId);
  const parent = file.parentDirectory;
  if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
  try {
    await download(file);
  } catch {
    if (file.exists) file.delete();
    return null;
  }
  if (generation(profileId) !== started) {
    if (file.exists) file.delete();
    return null;
  }
  return file.exists ? file.uri : null;
}

export const fileCache = {
  /** Dirección local del fichero si ya está guardado. */
  peek(profileId: string, key: string): string | null {
    try {
      const file = fileFor(profileId, key);
      return file?.exists === true ? file.uri : null;
    } catch {
      return null;
    }
  },

  /** El fichero guardado o, si no está, lo baja con `download` y lo guarda. `null` si no se pudo. */
  async get(profileId: string, key: string, download: Download): Promise<string | null> {
    try {
      const file = fileFor(profileId, key);
      if (file === null) return null;
      if (file.exists) return file.uri;
      const pending = inFlight.get(file.uri);
      if (pending !== undefined) return await pending;
      const run = save(profileId, file, download);
      inFlight.set(file.uri, run);
      try {
        return await run;
      } finally {
        inFlight.delete(file.uri);
      }
    } catch {
      return null;
    }
  },

  /** Cuentas con ficheros guardados en este móvil. */
  accountIds(): string[] {
    try {
      const dir = new Directory(Paths.document, "files");
      return dir.exists ? dir.list().map((entry) => entry.name) : [];
    } catch {
      return [];
    }
  },

  /** Ids de los viajes con ficheros guardados. */
  tripIds(profileId: string): string[] {
    try {
      const dir = tripsDir(profileId);
      return dir.exists ? dir.list().map((entry) => entry.name) : [];
    } catch {
      return [];
    }
  },

  clearTrip(profileId: string, tripId: string): void {
    if (!safe(tripId)) return;
    try {
      const dir = new Directory(tripsDir(profileId), tripId);
      if (dir.exists) dir.delete();
    } catch {
      // Si no se puede borrar ahora, se intenta en la próxima limpieza.
    }
  },

  /** Borra las miniaturas guardadas de un plan guardado (`plans/<planId>/`). */
  clearPlan(profileId: string, planId: string): void {
    if (!safe(planId)) return;
    try {
      const dir = new Directory(plansDir(profileId), planId);
      if (dir.exists) dir.delete();
    } catch {
      // Si no se puede borrar ahora, se intenta en la próxima limpieza.
    }
  },

  /** Ids de los planes con miniaturas guardadas. */
  planIds(profileId: string): string[] {
    try {
      const dir = plansDir(profileId);
      return dir.exists ? dir.list().map((entry) => entry.name) : [];
    } catch {
      return [];
    }
  },

  clear(profileId: string): void {
    generations.set(profileId, generation(profileId) + 1);
    if (!safe(profileId)) return;
    try {
      const dir = accountDir(profileId);
      if (dir.exists) dir.delete();
    } catch {
      // Ídem.
    }
  },
};

/**
 * Descarga de un fichero de la API con la sesión guardada, solo si es de la cuenta `profileId`
 * (si entretanto cambió la sesión, no baja nada).
 */
export function downloadWithSession(profileId: string, url: string): Download {
  return async (target) => {
    const session = await sessionStore.load();
    if (session?.user.id !== profileId) throw new Error("la sesión es de otra cuenta");
    await File.downloadFileAsync(url, target, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      idempotent: true,
    });
  };
}
