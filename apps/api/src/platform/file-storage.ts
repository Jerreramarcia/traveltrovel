/** Puerto de ficheros de la API (R2 en producción). Las claves las construye cada módulo. */
export type FileStorage = {
  put(key: string, body: ArrayBuffer, meta: { contentType: string; size: number }): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream; contentType: string; size: number } | null>;
  delete(key: string): Promise<void>;
  /** Borra todas las claves que empiezan por `prefix` (incluye subcarpetas). */
  deletePrefix(prefix: string): Promise<void>;
};
