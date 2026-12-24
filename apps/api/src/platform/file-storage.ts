/** Puerto de ficheros de la API (R2 en producción). Las claves las construye cada módulo. */
export type FileStorage = {
  put(key: string, body: ArrayBuffer, meta: { contentType: string; size: number }): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream; contentType: string; size: number } | null>;
  delete(key: string): Promise<void>;
  /** Borra todas las claves que empiezan por `prefix` (incluye subcarpetas). */
  deletePrefix(prefix: string): Promise<void>;
};

/**
 * Claves de ficheros cuyo borrado falló y que hay que volver a intentar (tabla
 * `medios.pending_deletions`). Las apunta y las barre `withDeleteRetry`.
 */
export type PendingDeletions = {
  /** Apunta la clave (si ya estaba, no la duplica). */
  add(key: string): Promise<void>;
  /** Hasta `limit` claves, las más antiguas primero. */
  take(limit: number): Promise<string[]>;
  /** Quita la clave de la lista (si no estaba, no hace nada). */
  remove(key: string): Promise<void>;
};
